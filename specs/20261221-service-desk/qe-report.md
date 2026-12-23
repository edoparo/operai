# QE report — specs/20261221-service-desk

## QE verdict: FAIL (scope: full, measured at 935a10d9; production rigor, risk critical)

Judged revision: 935a10d9 on feat/service-desk (feature diff c3186cb1..935a10d9, 5 round-1 commits since the first pass at 6700bfbc). I added no app code. The only files this pass adds are this report and `specs/20261221-service-desk/mutation.json`; the report commit follows the measurement.

The single red row is the pre-existing e2e journey (Defect 6): deterministic, so it stays red by rule. I attribute it to code before this feature (evidence below, not proven by an execution at base). If the caller rules it out, or someone proves it fails at c3186cb1, every other row passes and this becomes PASS.

Blocked up front: CI-only checks on the commit (no quality workflow under .github/workflows, commit not pushed, `gh run list --commit` empty). Person-only checks: both were run by the user and are recorded as verified below.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| AC coverage (26 ACs) | each AC has a passing test | 26/26; the map of the first pass holds (all tests re-run green below; the 2 new focus assertions DeskGuests.test.tsx:296,308 cover the refusal focus) | pass |
| activities-api typecheck + bun test | green | typecheck clean, 978 pass / 0 fail | pass |
| projects-api typecheck + bun test | green | typecheck clean, 1867 pass / 0 fail | pass |
| `mise run ui:check` whole (Node 24, fnm stripped) | exit 0 | 3rd run exit 0: operai-ui 445, shell 777, refund-ui 1467, meetings-ui 1750, hours-ui 3135, crm-ui 1887, projects-ui 1871 + 2 expected-fail; builds and lints green. Runs 1 and 2 were red (see Env faults: host sleeping), not reproducible | pass |
| shared:check / env:doctor / changeset:check | exit 0 | all exit 0 | pass |
| e2e service-desk.spec.ts | 12/12 | 12/12 (59.7 s) | pass |
| e2e regression (activities-projects, activities-my-tasks, activities-crm, project-hours) | green | 9 pass, 2 fail, 10 did not run (serial after a failure): activities-projects.spec.ts:165 (Defect 6) and project-hours.spec.ts:358 (env fault, meetings DB column) | FAIL (Defect 6) |
| Mutation, operai-ui changed lines | gate threshold at production | Board.tsx: 17 detected, 0 survived, 0 no coverage = 100% (covered 100%). Whole run 17.0% only because the 83 NoCoverage mutants are all in Board.stories.tsx (Storybook fixture, out of scope per orchestrator ruling, accepted in mutation.json). All 4 round-1 survivors are killed | pass if stories are out of scope; the CI gate's own file selection was not available here |
| Mutation, projects-ui / projects-api / activities-api | n/a | not run: Stryker cannot resolve the `link:` `@operai/ui` in projects-ui's sandbox; bun test has no supported tool | ADVISORY, not run |
| Secret scan (betterleaks 1.9.0, c3186cb1..935a10d9) | 0 findings | no leaks found (the five round-1 allowlist entries hold) | pass |
| SAST (semgrep 1.182.0, p/typescript + p/owasp-top-ten, 46 changed non-test files) | 0 high | 0 findings, 79 rules | local pass (not the gates' rule set) |
| CI evidence on the commit | CI run read on the commit | no workflow, commit unpushed | BLOCKED |
| Dependency audit | no new CVEs | no manifest or lockfile dependency change in the diff | not applicable |
| Design states (design.md S1-S10) | all present | all present, re-walked in a real browser (none, active, deactivated, closed, off-project, reader, stale-closed); Saved and stale-write now come from LoadState | pass |
| Component reuse (design.md inventory) | reuse existing | `DeskStatusBadge` in Badges.tsx, `assignable` in lib/people.ts shared with the task form, `Loading`/`Saved`/`StaleWriteBanner` from LoadState with their own test ids; DeskCard defines none of them | pass |
| Accessibility: server-refusal focus | field focused | Add guest on 422 domain_not_allowed: INPUT aria-invalid, focused; Activate on 422 assignee_not_on_project: SELECT focused; task form "Ticket for" refusal: SELECT focused; 409 already_listed shares `refuse('email', …)` and is asserted in DeskGuests.test.tsx:308 (not walked in the browser) | pass |
| Accessibility (axe, keyboard) | no violations | Desk card 0 violations (active light, off-project, closed); settled drawer/tasks card only label-content-name-mismatch (Defect 9, pre-existing); keyboard paths walked | pass |
| Contrast (Defect 9) | AA | measured by the devs at least 5.00:1 in both themes; my axe on a settled drawer shows no color-contrast. The 3.51 / 2.90 ratios axe reports appear only when the drawer is read mid-animation (its `h2` title, unsettled), as in round 1 | pass |
| Bounded board checks (S11 1-10, 12) | as designed | e2e 7-10, 12 green (12/12 above); manual from round 1 unchanged (list 544 px bound, wheel scroll, list not a tab stop, My tasks and CRM unbounded) | pass |
| S11 check 11: screen reader | a person | verified by: Edoardo Paronzini, 2026-12-23, VoiceOver in Safari on the project page's Tasks card (project cmwysir6j000c6gvd1w5swdim): keyboard drop Open → In progress (Space, →, Space); heard the pick-up and drop announcements, then "Task started." read in full, then the moved card's name with focus on it. Result ok (reported through the coordinator; I did not run it) | pass |
| Firefox classic scrollbars (R26, R29, R35 Firefox half) | a person | verified by: Edoardo Paronzini, 2026-12-23, Firefox with macOS "Show scroll bars: Always" on the Storybook Components/Board Bounded story: lanes bounded and scrolling inside with title, count and Show older outside; scrollbar never covers cards and no width change (gutter reserved); part of the next card visible; Tab moves from a lane's last card on with no extra stop; keyboard move Space, →, Space lands in the next lane with the focus ring drawn. Result ok (reported through the coordinator; I did not run it) | pass |
| Line coverage | no project threshold | not re-measured (informational in round 1: projects-api 96.51%, activities-api 93.53%) | informational |
| T15 production curl checks | n/a | not applicable before release; not run | n/a |

## Round 1 → round 2 (per earlier defect)

1. Component reuse: **fixed and verified** (new code at 6791fa69; reuse confirmed in the diff and in the walk, 4 reuse targets plus tests LoadState.testIds.test.tsx, people.assignable.test.ts).
2. Focus after server refusal, three placements (Add guest, Activate, Ticket for): **fixed and verified**, all three walked in a real browser (ui2/ui3 probes) and unit-asserted.
3. Secret scan: **fixed and verified** (range scan clean; the allowlist is path-scoped, so this report quotes no connection string, or its line numbers would matter).
4. projects-api `.env.example` lacks ALLOWED_SIGNUP_DOMAINS: **fixed** (the line is now in projects-api/.env.example; diff read).
5. allowedDomains.ts 66.67%: **ruled** (shared copy of auth's file, accepted by the orchestrator); I agree, no new test.
6. activities-projects.spec.ts:165: **still failing, ruled as pre-existing, not proven**. Attribution check: `git diff c3186cb1..HEAD` over Board.tsx, TaskBoard.tsx, TaskCard.tsx and taskMoves.ts changes nothing about the draggable wiring. At the base commit Board.tsx already has `useDraggable({ id, data, disabled: !draggable })` (line 243) and `{...attributes}` (264); `canMoveTask` already is `task.may.complete && taskState(task) !== 'blocked'`; the helper is unchanged since ad7a0719. dnd-kit sets `aria-disabled` from `disabled`, and Playwright refuses a click on it. I agree with the attribution. What I did not do: run the journey at c3186cb1 (the live stack serves this tree). Owner: a separate bugfix (the helper should open a non-draggable card without a plain click, or the card should not carry `aria-disabled` while still opening).
7. ui:check coverage of crm-ui and projects-ui: **fixed and verified** (mise.toml; the run above executes both).
8. Mutation survivors on Board.tsx: **fixed and verified** (0 survivors, 0 uncovered on Board.tsx; wiring test Board.wiring.test.tsx and moveSource test). Stories out of scope per ruling; I agree they are not shipped code.
9. Contrast and label-in-name: **verified as claimed**. Contrast measured by the devs; my own settled-drawer axe shows none. `label-content-name-mismatch` on `.board-card` reproduces on a plain task card with no ticket on an internal project (probe ui6, label "Plain task …"), so it predates the feature. (It did not fire in the client-project variants of the same probe, so it depends on the card text; either way it is not caused by the Ticket badge.) Open for a designer: the name's order ("subject, ticket") against the visible order (badge first).

New since the fix: none found. Missed earlier: none.

## Environment faults (not defects)

- The host (battery 9%, discharging) repeatedly entered maintenance sleep during this pass; clocks jumped by up to 17 minutes inside single tests, Docker/Postgres stalled for about an hour, a Stryker dry run timed out at 5 s, and `mise run ui:check` failed twice in projects-ui on a different untouched test each time (`ProjectsShell`, `RecordHoursAction.importFails`; the second pair timed out at 25 s to 1000 s). Re-run under `caffeinate` on a recovered host, everything above was green: ui:check exit 0, backend suites green. Not a feature defect.
- Default fnm Node 26 breaks `pnpm test` (localStorage); Node 24.22.1 used.
- project-hours.spec.ts:358: the dev meetings DB lacks the column `scheduleVersion`, so `POST /meetings` returns 500; unrelated to this feature (unchanged from round 1).
- Stryker cannot resolve the `link:` `@operai/ui` in projects-ui's sandbox.
- My own probe ui.spec.ts ends at a plain click on an aria-disabled "Add guest" (designed behaviour: the control is disabled with a described reason); ui2 covers that step with `force`.

## Blocked rows

- CI evidence for the secret scan and SAST on the commit: needs a quality workflow in .github/workflows, a push of 935a10d9 and a run to read with `gh run view`.

## Tests I added

None this pass (round 1 added ProjectDetailPage.ticketFilter.qe.test.tsx, still green). The mutation result is saved in `specs/20261221-service-desk/mutation.json` (with the accepted Board.stories.tsx entry); `operai-ui/reports/` was deleted.

## Recommendation

owasp-reviewer pass recommended (unchanged): non-employee PII (guest emails), a domain-allowlist input rule, new auth boundaries and a cross-service identity contract.

Self-critique: Defect 6 is attributed by reading the diff and the base source, not by running the journey at the base commit; I would still call it a red row. The mutation row depends on stories being out of scope, which is the orchestrator's ruling, not something I could check against the CI gate's file selection. ui:check was red twice before it was green, and I explain that by host sleep; the evidence is the timing jumps and the pass on a recovered host, not a root-caused flake. 409 already_listed focus was asserted in a unit test but not walked in the browser. Line coverage and projects-ui mutation were not re-measured. The CI-only secret/SAST rows rest on local tools with the default betterleaks config and community semgrep rules.
