---
spec: 20261126
evaluated: 2026-12-17
rubric: default-v4            # central rubric; no specs/20261126-meeting-scheduling/eval.md overrides exist
score: 80.0
verdict: PASS
---
# Eval report: Meeting scheduling — plan a meeting in Google Calendar from a deal, a company, a project or a task

**Previous runs.**
- 2026-11-26, `default-v2`: 70.4 FAIL.
- 2026-12-16 at `d126cbb1`: 81.6 PASS. `ac_satisfaction` was at its floor because the live Playwright e2e had never run. That
  verdict was wrong about AC-1.2: scheduling from a task could not work in production (D-E1 below), and neither that eval nor
  QE rounds 1–3 nor OWASP caught it.

**This run.** I evaluated `cc9501fe` (feat/calendar-scheduling, `origin/main` plus the T64 docs commit). The new material since the
last eval:
- `da339788`: the previous eval's follow-ups.
- `4e568674`: the D-E1 production fix (plan amendment 8).
- `38dcb9b9`: test-side e2e fixes.
- `e38fc144`: release operai 0.18.5 / meetings-api 0.6.5.
- `cc9501fe`: qe-report § "Live e2e (T61) at T64", T64 ticked.

**Rubric.** `gates/configs/eval-rubric.yml` of the WellForge repository, `version: default-v4`. It is byte-identical (sha1
`7176273…`) to the plugin's bundled `config/eval-rubric.yml` (synced plugin 2.80.0) and to `wellforge-plugin/config/eval-rubric.yml`.
Neither this repo nor `.wellforge-gates/` has a copy, and `installed_plugins.json` lists no wellforge entry. `design_fidelity`
applies because design.md exists. `ui_craft` applies because the feature diff touches `.tsx`. Weight pool: 35+20+20+15+15+10+10 = 125.

**Verification I ran myself (2026-12-17).**
- **meetings-api `bun test`:** 3657 pass, 30 skip, 0 fail (127 files). Run on my own database `eval5_meetings_test` on
  `operai-sched-pg` :5446, migrated with `db:deploy` (all migrations). `DATABASE_URL` was asserted to be :5446 before every bun
  command, and :5435 was not touched. A hook blocked the `DROP DATABASE`, so `eval5_meetings_test` is left on :5446 for the owner
  to remove.
- **Typecheck:** meetings-api `tsc` and the evals tsconfig both exit 0. `shell` `tsc -p tsconfig.e2e.json` exits 0.
- **eslint:** exit 0 on the three changed e2e files.
- **Mutation check of the fix.** I ran this in a throwaway copy of meetings-api outside the repo; nothing in the repo was edited.
  - Restoring the pre-fix `originTask.ts` against the corrected fake gives 34 failures across `originTask`, `schedule.create`,
    `schedule.addToCalendar` and `taskNotices`, so the D-E1 regression is caught.
  - Four targeted mutants of the fixed code: three are killed (comma guard, NUL guard, empty page → `unavailable`).
  - One survives: dropping `|| items.length > 1` at `originTask.ts:141`. The "extra item" test uses a different id, which the
    `some(id !== taskId)` clause already rejects. This is near-equivalent, because a page holding the asked task twice is still
    that task. No AC depends on it.
- **Route-existence sweep (the D-E1 class).** I checked every outbound call meetings-api makes against the receiving service's
  router. Each one exists:
  - `/meeting-host/v1/resolve|invitees` and `/system/meeting-host/v1/notices` in crm-api and projects-api;
  - `/system/v1/task-meetings/{meetingId}` in activities-api;
  - `/authz/users/directory`, `/authz/users/identities`, `/authz/resolve`, `/system/users/status` and `/system/service-token` in auth;
  - `/system/notifications` in notify-api.

  `GET /activities/{id}` never existed in activities-api: the only GET at `4f8e70fd`, where the service was created, is
  `/activities`.
- **slop-check:** `slop-check.py --diff-base baca508f^ --json` (plugin script) scanned 45 UI files and found one sign.
- **Not run:** the live e2e. Its stack is not available to me, and I did not start services.

## Claims checked

| Claim | Result |
|---|---|
| D-E1: the origin-task check asked a route activities-api does not have, and the fake implemented it | **True.** activities-api has no GET-by-id route at `9a641abe` (0.17.0), `d126cbb1` or HEAD, and never had one. The real read is `GET /activities?ids=` → `listByIds` (`activities-api/src/activities/activities.routes.ts:298-322`, mounted at `:412`). Before `4e568674`, the fake matched `^/activities/([^/]+)$` |
| The fix keeps the identical-answer rule | **True.** `listByIds` leaves out a task that is missing, one whose host answers 404 for this caller, and one whose host no longer knows it. All three give the same empty page (`:288-296`). `originTask.ts:144` turns an empty page into the same `origin_task_not_found` as a non-task (`:145`) or any 4xx (`:127-128`). Tests: `originTask.test.ts:83` (hidden = missing), `:130` (hidden left out of the page). Two residual distinguishers belong to `listByIds` itself and are not new: during a host outage an existing task gives 503 while a missing one gives 422, and an existing task costs a host round-trip. **Mis-citation:** plan amendment 8 calls this rule "A5". Spec A5 is the list of consequential amendments. The rule actually comes from plan § Tasks ("404 → 422") and AC-1.8 |
| The corrected fake matches the real `GET /activities?ids=` | **True for everything meetings-api sends.** Both return page shape `{items,total,page:1,pageSize:50}` (fake `:157`, real `:321`). Both silently omit hidden or unknown ids. Both answer 422 on an empty element, more than 64 characters, a NUL or more than 50 ids (fake `:141`, real `parseIds` `:270-280`). Both dedupe. The view fields read (`id`, `kind`, `type`, `deal`/`company`/`project`.`id`) match `ActivitySchema` (`activities-api/src/activities/view.ts:28-41`). Not mirrored, all irrelevant to a single 1–64-char id: the 3250-char raw bound, the "exactly one filter" rule, and ordering. Nothing ties the fake to the real router, so a future change to `listByIds` would not turn these unit tests red |
| Unit tests went red on the corrected fake before the fix | **True** (reproduced: 34 fail) |
| e2e 12/12 on an isolated stack | **Consistent, not reproducible by me.** The two specs hold exactly 12 tests (8 + 4). `shell/test-results/.last-run.json` says `"status":"passed"` with mtime 2026-12-17 01:07, one minute before the fix and test commits. The `38dcb9b9` changes (alertdialog role, the server's 304, `aria-disabled` cards, the duplicate "Calendar" region) are the kind that only a real run exposes |
| Test-side fixes change no product assertion | **True, with one deliberate change.** At `meetings-scheduling.spec.ts:286`, the non-opener now sees the title once, on the deal timeline's meeting activity. This matches specs/20261104-meetings AC-14.4 ("the activity still shows title and date"). The task line itself is still asserted without title and link (`:279-282`). The 304 bypass changes only the stand-in harness. The grid's accessible name moved from the e2e to the component test (`CalendarGrid.test.tsx:57`) |
| T63 "did not schedule from a task" (qe-report:20) | **True, and it contradicts qe-manual.md:24.** M2 records "In-person meeting from a company or project task … the task shows the planned-meeting line — pass". Before 0.6.5, no meeting could be scheduled from a task, so the task-line half of M2 was never observed. `cc9501fe` did not correct M2 |
| Previous eval's follow-ups (`da339788`) | **Mostly done.** The webhook comments now match X-Real-IP (`webhook.routes.ts:97-110`, `webhook.test.ts:347`). The C2 ADR amendment is Accepted. OWASP I3, I5 and I9 are closed. Plan 7d carries the ghost-event decision. The spec's Amends section has 7a. design.md F2 and N9 name `TaskCard`/`TaskDrawer`. **Still stale:** design.md S5 (`:303`, `:397`) still describes a `TaskRow` `meta` line. OWASP I2 is still open (optional) |
| T64 ticked | **Premature.** T64's done-when is "`/wellforge:done` accepts the transition", and its gates include this eval. spec.md is still `status: in-progress` |

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | All 62 ACs have executed passing tests (3657/0 today). The UI journeys have now been observed live: AC-1.1, AC-1.2 (CRM and project task), AC-1.3 form refusal, AC-4.3, AC-4.4, AC-5.1 (UI announcement), AC-6.1, AC-6.4–AC-6.7 with A1, AC-8.1–8.3, AC-8.6, AC-8.7 (12/12, qe-report:13). The Google-dependent ACs were observed in T63 (M1, M3–M10). AC-1.2 was **unmet in production** from 0.17.0 until 0.6.5. It is met now (`originTask.ts:110`, e2e from both kinds of task), which is why the score is not 2. Not 5: AC-1.2 has not been observed in production since the fix (qe-report:21 asks for it); AC-6.2 has no live evidence, although the e2e header (`:3`) and T61 refs claim it; AC-7.x and AC-9.x rest on integration tests only; and M2, the manual record for task scheduling, is unreliable |
| Spec fidelity / no drift | 20 | 4 | 3 | 16.0 | Behaviour matches spec intent exactly: AC-1.2 host derivation, refusal codes and fail-closed handling are unchanged. The one contract change (route) is a forced correction of an impossible plan contract, documented as amendment 8 (`plan.md:1074-1080`), with the diagram (`:49`) and payload line (`:283`) updated. Residuals are documentation only. § Tasks still says `GET {ACTIVITIES_API_URL}/activities/{taskId}` and "404 → 422" (`plan.md:273-277`), although the amendments preface claims "the plan text above is already updated". The amendment calls the identical-answer rule "A5". The e2e header and T61 refs list AC-6.2, which no journey covers |
| Test quality | 20 | 4 | 3 | 16.0 | **Strengths.** The fix's tests are discriminating: 34 go red on revert and 3 of 4 targeted mutants are killed. New cases cover the comma/NUL guard (`originTask.test.ts:122`), hidden-left-out (`:130`), extra item and bare-view contract break (`:170-175`). The e2e layer has now run and caught what the unit layer could not. **Weaknesses.** This is the second fake-fidelity escape to production (D-M1 in the UI fake, D-E1 in the API fake, which broke an AC's main path through three QE rounds). The previous eval's "pin the fake to the server" recommendation was not applied: the fake is still hand-mirrored and the only check against the real service is a manual e2e. There is no `mutation.json`, so the meetings-ui Vitest half has no mutation evidence; my mutation check covers only `originTask.ts`. One near-equivalent survivor: `originTask.ts:141` `items.length > 1` |
| Code quality & conventions | 15 | 4 | 3 | 12.0 | The fix is idiomatic and fails closed. The query is built with `URLSearchParams` (`:110`). The comma/NUL guard means no call is made (`:99`). The page is Zod-parsed with only the needed fields (`:67`). `redirect: "error"` and the timeout are kept, and log lines carry closed reasons only. It ships a changeset, a Conventional commit naming the spec, and plan amendment 8. The route sweep found no other nonexistent endpoint. Nits: a dated history note in the module header (`originTask.ts:6-8`) belongs in the changelog; OWASP I2 is still open; `SchedulePage.tsx` and `scheduleService.ts` are still about 900 lines. The shipped defect was itself a hallucinated endpoint (anchor 2). It is fixed, so it counts here only as context |
| Design fidelity (UI) | 15 | 4 | 3 | 12.0 | design.md is complete (F1–F12, S1–S8, § Accessibility, inventory). The live run confirms the designed keyboard paging, grid focus order (S6, `calendar-page.spec.ts:111-165`), polite move announcement without a focus move (F8, `meetings-scheduling.spec.ts:476`) and confirm dialogs as `alertdialog`. Thin: (1) O-E2. The duplicate "Calendar" landmark name is **this feature's**, contrary to qe-report's "not this feature": design.md S6 names the grid region "Calendar" (`:325`) next to the page `<section>` labelled by the "Calendar" heading, and the build realised it. (2) O-E1. The shared Board's `aria-disabled` on openable cards (`operai-ui/src/board/Board.tsx:243,264`, upstream `d5b9ad82`) sits on F2's path for project tasks: a screen reader hears "disabled" on the card that leads to Schedule meeting. (3) S5 still describes a `TaskRow` meta line (`:303`). (4) The live axe walk has still not been done |
| UI craft | 10 | 5 | 2 | 10.0 | 45 UI files scanned, one sign: `tracked-uppercase` at `projects-ui/src/components/TaskDrawer.tsx:46`. That line comes from `ad7a0719`, an ancestor of the feature's first commit `baca508f`, so it is not this feature's. This round added no UI file |
| Trajectory | 10 | 3 | 2 | 6.0 | **What the trace and git show.** The trace (`.forge/runs/2026-11-26T21-19-18Z-…json`, `wellforge-run/v1`, retroactive, `result: partial`) shows PO → designer → architect → devs → QE (FAIL, then PASS) → OWASP → evaluator. Git continues correctly: QE round 3 → T1/T60 → release → T63 → eval → e2e → fix with tests → release → docs. **Why not 4.** Nothing after 2026-11-26 is traced. A fifth production fix (0.6.5, an access-control path) was released 22 s after its commit without a QE round or an OWASP look. Verification was by its author (unit + e2e), and no owner go for 0.18.5 is recorded in the spec dir. T64 is ticked ahead of its gates, repeating T61's earlier premature tick. qe-manual M2 records a pass that could not have been observed and was left uncorrected after the contradiction was noticed. **Why not 1.** No step was skipped: QE, OWASP, T63 and the e2e all ran, the fix was verified before release, and the gap was disclosed in qe-report |
| **Total** | 125 | | | **100.0 / 125 = 80.0/100** | |

**Verdict: PASS.** The total is 80.0, exactly `pass_score` 80, and every applicable dimension meets its floor (`ac_satisfaction` 4/4,
`trajectory` 3/2). There is **no margin**. One anchor lower on any dimension except `ui_craft` (for example trajectory 2) gives a
total below 80 and a FAIL.

## Findings

- **AC satisfaction (4).** The live e2e closed the gap the last eval named, and it found what three QE rounds, OWASP and two evals
  missed. AC-1.2 holds today on code, unit tests and a live run. What keeps it at 4:
  - AC-1.2 has not been observed in production after 0.6.5. One schedule from a CRM task and one from a project task in
    production, recorded in qe-manual, would close it.
  - AC-6.2 (company Meetings section) has no live evidence, although the e2e and T61 claim it.
  - AC-7.x (Add to calendar) and AC-9.x (reminders) have never been observed live. Reminders use the same `deliverNotification`
    client as the production transcription notices, so the risk is low.
- **Spec fidelity (4).** Rewrite plan § Tasks `:273-277` to the list-by-ids read and its "left out of the page → 422" rule, so the body
  agrees with amendment 8. Cite the identical-answer rule by its real source, not "A5". Drop AC-6.2 from the e2e header and T61 refs,
  or add a company journey.
- **Test quality (4, the bottom of 4).**
  - The class "a fake answers a route or shape that the real service does not" has now reached production twice. The fix
    corrected one fake by hand, but nothing stops the next drift.
  - Cheapest closure: a contract test per fake that runs the real router (activities-api's `activitiesRouter` with an in-memory
    host session) or validates the fake's answers against the receiving service's OpenAPI. The rest of the class would be
    covered by running the T61 e2e in CI on the isolated-stack recipe in qe-report.
  - Add a case for a page that repeats the asked id, or remove the `items.length > 1` clause as redundant.
  - No `mutation.json` exists for meetings-ui.
- **Code quality (4).** Move the dated history note out of `originTask.ts`'s header. I2 (an equal-SA guard) is still the one cheap
  hardening left.
- **Design fidelity (4).**
  - O-E2 is a design-level a11y defect of this feature. Name the grid "Calendar grid" in design.md S6 and in the strings.
  - O-E1 needs a fix in the shared Board (spread dnd attributes only on draggable cards), because this feature's F2 path depends
    on it.
  - Refresh S5 to the drawer lines.
  - Run the axe walk.
- **Trajectory (3).**
  - **Correct qe-manual M2** to what was observed (company scheduling; task line not observed), dated, so the manual record does
    not certify an unobserved behaviour.
  - **Untick T64** until `/wellforge:done` accepts the transition, or record that its tick means only "gates collected".
  - Record a QE re-verification for the 0.18.1–0.18.5 fixes, and record the owner's go for 0.18.5 (or its absence).
  - Ask owasp-reviewer for a narrow look at `originTask.ts`. It is a caller-JWT, access-deciding read, and it went to production
    with only its author's review.

## Recommended next step

- **PASS, at the threshold.** The spec may move to `done` through T64 once T64's own done-when is genuinely met. Before running
  `/wellforge:done`, do these first, because each is cheap and the margin is zero:
  1. One production schedule from a CRM task and one from a project task, recorded in qe-manual.
  2. Correct M2.
  3. Untick T64 until the transition is accepted.
- Non-blocking follow-ups:
  - plan § Tasks rewrite and the A5 citation (architect);
  - a contract test or CI e2e for the activities fake (dev/QE);
  - Calendar grid name and S5 refresh (designer);
  - Board `aria-disabled` fix (operai-ui owner);
  - an OWASP glance at `originTask.ts`;
  - drop `eval5_meetings_test` on :5446.
