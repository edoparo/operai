---
spec: 20261126
evaluated: 2026-12-16
rubric: default-v4            # central rubric; no specs/20261126-meeting-scheduling/eval.md overrides exist
score: 81.6
verdict: PASS
---
# Eval report: Meeting scheduling — plan a meeting in Google Calendar from a deal, a company, a project or a task

**Previous run:** 2026-11-26 at `c7a5ac50`, rubric `default-v2`, **70.4, FAIL**. `ac_satisfaction` was 3, under its floor of 4, because
the ACs that depend on Google had evidence only against `FakeGoogleCalendar`: T1, T60 and T63 had not run and the live e2e had not
run either. That report also asked for spec-fidelity ratifications (fix #4), which plan amendment 7 and T83 to T85 delivered.

**This run.** Evaluated at `d126cbb1`, which is `origin/main`. Inputs: spec.md (62 ACs, A1 to A10, O1 amended 2026-12-16), plan.md
(amendments 1 to 7 and the dated spike outcome under § Risks), design.md, tasks.md (85 of 86 checked; T64, the close, is open by design),
qe-report.md (round 3 PASS at `69b80e7f`), qe-manual.md (T63), owasp-report.md, the C1 to C7 ADRs (now `Accepted (2026-12-16)`), the
run trace and `git log` since the previous eval.

**Rubric.** `gates/configs/eval-rubric.yml` of the WellForge repository, `version: default-v4`, byte-identical to the plugin's bundled
`wellforge-plugin/config/eval-rubric.yml`. Neither this repo nor `.wellforge-gates/` has a copy, and no plugin is installed. Under v4,
`design_fidelity` applies (design.md exists) and `ui_craft` applies (the diff touches `.tsx`). The weight pool is therefore
35+20+20+15+15+10+10 = 125.

**Verification I ran myself.** QE round 3 predates T60, the release and the four production fixes, so I re-ran:
- **meetings-api:** typecheck exit 0. `bun test` gave 3655 pass, 30 skip, 0 fail across 127 files. It ran on a fresh database
  `eval4_meetings_test` on `operai-sched-pg` :5446, migrated with `db:deploy` (all migrations incl. `20261126150000_calendar_event_detached`)
  and dropped afterwards. `DATABASE_URL` was asserted to be :5446; :5435 was not touched.
- **meetings-ui:** `vitest run` 1764 pass (78 files), `tsc -b` 0, `eslint .` 0.
- **crm-ui:** 1931 pass.
- **projects-ui:** 1148 pass and 2 expected-fail.
- **Repo checks:** `check-shared-copies` 37 groups in sync. `env-doctor` all checks passed.
- **Not run:** the shell unit suite and the live Playwright run.

## Claims checked

| Claim | Result |
|---|---|
| T1 spike run 2026-12-08, recordings committed | True. `283145f2`; 24 scrubbed recordings + `recorded/matrix.md` (`.owned` → `events.patch` 412 failedPrecondition; all else pass). Addresses in recordings are `person-N@example.test` only |
| Outcome note in plan § Risks | True. plan.md "Spike outcome, 2026-12-08" (R1/R2/R12) |
| T60 adopted recordings, default scopes, runbook/ADR | True. `3943a100`. The contract test replays recordings and pins the hand-built list (`googleCalendar.contract.test.ts:165`). The real 412 sits behind `changed` (`:275`, `:960`). `DEFAULT_CALENDAR_SCOPES` = `calendar.events` + `calendar.events.freebusy` (`lib/env.ts:51`). The C1 ADR has a dated amendment explaining that confinement is now enforced by code rather than by the scope |
| Shipped 0.17.0; T63 recorded, M1–M10 pass, ~30 s push, owner's go | True. `9a641abe`; qe-manual.md M1–M10 pass, M4 "about 30 seconds", § Go dated 2026-12-16 |
| D-M1 meeting-page crash fixed with tests | True. `99e1f723`: the `Meeting` type omits the row-only fields, the fake answers the server shape, and `fakeApi.test.ts:114-116` pins it |
| Webhook per-source key fixed | True after two attempts. `1a101c03` (0.6.3) was based on a wrong idea of how Railway forwards the client address and did not fix the limit. `75ff5d23` (0.6.4) keys on `X-Real-IP` and has a test (`webhook.test.ts` "X-Real-IP … is the source first"). Production re-check recorded: 120 × 204 then 10 × 429 |
| Recording notice reworded (O1 amendment) | True. `a8f457f2`. spec.md O1 dated amendment; `recordingNotice.test.ts` byte-for-byte. No stale copy remains in code |
| T64 owner decisions, ADRs Accepted | True. plan.md 7c "confirmed by the owner on 2026-12-16". Six ADR files are `Accepted (2026-12-16, by the owner at T64)`. **Partly false for C2:** its amendment of `docs/adr/20261104-meeting-host-contract-resolve-and-notices.md` still reads "the amendment is Proposed until the owner accepts it" (line 4). `d126cbb1` did not touch it, although qe-manual § Go records the acceptance of C1 to C7 |
| Run trace tracked in git | True, with a caveat. `.forge/runs/2026-11-26T21-19-18Z-orchestrate-20261126-meeting-scheduling.json` is tracked (`ebd289e1`). It was written after eval round 1 and did not exist when that eval ran. Its schema is `wellforge-run/v1`, its `started` value is a round placeholder (`09:00:00Z`), and `result` is `partial`. Nothing after 2026-11-26 is traced |

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | Every AC has an executed passing test (QE 62/62; re-run green today). The Google-dependent ACs now have observed real-Workspace behaviour: AC-1.4/1.9 scopes granted, AC-1.7 Meet link M1, AC-3.1 notice M1, AC-4.3/4.4 M7, AC-5.1–5.4 M4–M6 with ~30 s push, AC-8.2/8.4 M3/M8, AC-10.1 M9. Not 5: the live Playwright journeys (`shell/e2e/meetings-scheduling.spec.ts`, `calendar-page.spec.ts`) were never run, so AC-1.3 (form refusal), AC-6.2, AC-6.7, AC-8.6 and AC-8.7 rest on component tests only. D-M1 showed that a component test can pass against a fake whose shape differs from the server's |
| Spec fidelity / no drift | 20 | 4 | 3 | 16.0 | All four drifts from the previous eval are now owned by the plan: amendment 7a (erase rows), 7b (PATCH budget order), 7c (`refused` → left to Google, owner-confirmed) and 7d (permanent detach, built by T83: `merge.ts:136`, `scheduleChange.ts:62`, `sync.test.ts:527-541`). The scope change is documented in plan R1, ADR C1 and `env.ts:39-41`. O1 is amended in spec.md by the owner. Residuals are documentation only: the 7a wording for the spec's `## Amends` list is still unwritten (spec.md:372+); the "ghost event after a detached series is deleted in Google" decision exists only in qe-manual.md:50, not in plan 7d; the C2 ADR amendment is still marked Proposed (`20261104-meeting-host-contract-resolve-and-notices.md:4`) |
| Test quality | 20 | 4 | 3 | 16.0 | The adapter contract now replays real Google answers (`googleCalendar.contract.test.ts:275` recorded 412; README list pinned at `:165`). Each production fix came with a test: the X-Real-IP bucket test in `webhook.test.ts`, the fake-shape pin at `fakeApi.test.ts:114`, and the detach tests at `schedule.change.test.ts:574`. Gaps: no `mutation.json`, so the meetings-ui (Vitest) score has no mutation evidence; D-M1 escaped because the UI fake disagreed with the server, and the fix pins two fields, not the shape; the comment at `webhook.test.ts:348` ("As observed on production: the edge appends the client…") describes the behaviour that 75ff5d23 disproved; e2e unexecuted |
| Code quality & conventions | 15 | 4 | 3 | 12.0 | The earlier nits are fixed by T84 `5f4f14b5`: `db.ts` comment deduped, accounting-api/hours-api changesets added. No new dependency. Every fix commit is Conventional, names the spec, and ships a changeset. New nits: `webhook.routes.ts:98` and `:110` still say "Railway's edge appends the client … found on production, 2026-12-16", which 75ff5d23's own comment (`:125-127`) contradicts; the `X-Forwarded-For` fallback is client-controlled when `X-Real-IP` is absent. OWASP I2 is still open (`env.ts:255-258` checks only the key's shape, with no guard that the calendar SA differs from the AI SA). `SchedulePage.tsx` (889 lines) and `scheduleService.ts` (906) remain large |
| Design fidelity (UI) | 15 | 4 | 3 | 12.0 | design.md is complete: F1–F12, S1–S8 with loading, empty and error states, § Accessibility, an inventory and copy keys. F4 has been refreshed to the ratified D3 (design.md:106-107, T85 `0703ee1c`). The Calendar keyboard paging was observed live (M8). Thin: F2 and S5 still describe `ProjectTaskItem` / `MyTasksPageRow` rows (design.md:81, 312-313, 643), while T86 built the line on `TaskBoard`/`TaskCard`/`TaskDrawer`; only the sources line (:12) was updated. The live axe walk has not been done |
| UI craft | 10 | 5 | 2 | 10.0 | `slop-check.py --diff-base baca508f^` scanned 45 UI files and found one sign, `tracked-uppercase` at `projects-ui/src/components/TaskDrawer.tsx:46`, from unrelated `ad7a0719`, not this feature. The inline `style={{…}}` in the added lines are computed grid and percentage placements for the calendar and availability strip, not one-off design values |
| Trajectory | 10 | 4 | 2 | 8.0 | The trace shows product-owner → designer → architect → backend/frontend/devops/adr-writer → QE (T31/T61) → OWASP (T62) → QE rounds 1 FAIL and 2 PASS → evaluator FAIL. Git continues it: T83–T86 → rebase + QE round 3 `b5321709` → T1 `283145f2` → T60 `3943a100` → release `9a641abe` → T63 → fixes → T64 `d126cbb1`. Gaps: the trace is a retroactive v1 summary, and nothing after 2026-11-26 is traced. The production fixes (0.18.1–0.18.4) went out with their tests but without a QE round or an OWASP re-look at the webhook key change, and 0.6.3 shipped a hypothesis that was disproved four minutes later. T61 is `[x]` although its "done when" includes the owner run |
| **Total** | 125 | | | **102.0 / 125 = 81.6/100** | |

**Verdict: PASS**. The total of 81.6 is above `pass_score` 80, and every applicable dimension meets its floor. `ac_satisfaction` sits
exactly on its floor of 4, so the margin is small. A drop of one anchor on any 15- or 20-weight dimension would take the total below 80.

## Findings

- **AC satisfaction (4).** What was missing last time is now present: the Workspace scopes are proven, the Meet link was observed, push
  arrives in about 30 seconds (well inside 5 minutes), and deactivation and invitee answers were seen live. Two items keep it from 5:
  - the e2e layer the plan designed for the UI journeys has never run;
  - the production crash (D-M1) proved that layer matters. `meetings-scheduling.spec.ts:116-147` opens the meeting page and checks
    "Planned time", so a live run would have caught the crash before production.

  What raises it to 5: run both Playwright specs on the fake provider (T61 owner step) and the axe walk, and record the outcome.
- **Spec fidelity (4).** Two items keep it from 5, both documentation:
  1. Write plan 7a's proposed sentence into spec.md `## Amends` (and the base spec 20261104 AC-4.7) or record that the owner declined.
  2. Add the "ghost event deleted in Google" decision to plan 7d, which currently says only that "cancel and delete keep their rules".
  3. Set the C2 amendment in `docs/adr/20261104-meeting-host-contract-resolve-and-notices.md:4` to Accepted (2026-12-16), as the
     other six were.
- **Test quality (4).** No mutation evidence exists. The structural lesson from D-M1 is only partly applied:
  - the UI fakes are still hand-shaped, and only the planned-range fields are pinned;
  - a fake-vs-server shape check (for example the fake's `Meeting` validated against the API's view schema or OpenAPI) would close
    this class of bug;
  - the `webhook.test.ts:348` comment should no longer present the disproved theory as an observation.
- **Code quality (4).** Correct the stale Railway comments (`webhook.routes.ts:97-99, 106-112`) so that the next reader is not misled
  about which header is trusted. Decide whether the `X-Forwarded-For` fallback should exist at all behind Railway. OWASP I2 (the
  equal-SA guard) is still open. It is optional, but cheap.
- **Design fidelity (4).** Refresh design.md F2 and S5 to the T86 task board (card hint, drawer lines), which closes QE round 3
  observation 1. Then run the live axe walk.
- **Trajectory (4).** The process gaps are after release:
  - the owasp-report disposition table still shows I3 and I5 as OPEN and I9 as OPEN (doc), although T64 accepted the ADRs, 0.6.4
    fixed I5 and plan 7e covers I9;
  - no QE re-verification round followed the four production fixes. Today's evaluator re-run is green, but it is not a QE record;
  - no run trace covers T1 to T64.

## Recommended next step

- **PASS:** the spec may move to `done` through T64 once its own gates are met. T64's "done when" still lists **e2e** among the gates
  that must be green. Either the owner runs `shell/e2e/meetings-scheduling.spec.ts` and `calendar-page.spec.ts` first (recommended:
  it is the layer that would have caught D-M1), or the owner records at T64 that e2e is waived. Do not close the gate silently.
- Non-blocking follow-ups:
  - fix the stale webhook comments and the `webhook.test.ts:348` comment (dev);
  - refresh design.md F2/S5 (designer);
  - write the Amends sentence and the ghost-event line into the spec and plan, and set the C2 ADR amendment to Accepted
    (architect/PO);
  - update the owasp-report disposition table for I3, I5 and I9 (owasp-reviewer);
  - optionally add the I2 guard (dev).
