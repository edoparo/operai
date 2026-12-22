# QE report — specs/20261221-service-desk

## QE verdict: FAIL (scope: full, measured at 6700bfbc; production rigor, risk critical)

Judged revision: 6700bfbcbba5cff6a910be84f43076ca9103a698 on feat/service-desk (feature diff c3186cb1..6700bfbc). The only code I added is one test file (below); the report commit that follows adds nothing else under app code.

Blocked up front (could not execute here): CI-only checks on the commit (no quality workflow exists in .github/workflows, the commit is not pushed, `gh run list --commit` is empty); screen reader pass (design check 11, R34); Firefox classic-scrollbar pass (R26, R29); T15 production curl checks (not applicable before release). Everything else ran.

| Check | Threshold | Actual | Result |
|---|---|---|---|
| AC coverage (26 ACs) | each AC has a passing test | 26/26 mapped to a passing test (table below) | pass |
| activities-api typecheck + bun test | green | typecheck clean, 978 pass / 0 fail | pass |
| projects-api typecheck + bun test | green | typecheck clean, 1867 pass / 0 fail | pass |
| projects-ui lint + build + test (Node 24) | green | 76 files, 1861 pass + 2 expected-fail (pre-existing, not in diff) | pass |
| crm-ui lint + build + test | green | 102 files, 1887 pass | pass |
| operai-ui (typecheck, lint, tests, storybook build) | green | 36 files, 441 pass | pass |
| shell unit (Node 24) | green | 48 files, 777 pass | pass |
| mise run ui:check as written | green | red under default Node 26 (env fault); and it does not cover crm-ui or projects-ui | see Defect 7 |
| shared:check / env:doctor / changeset:check | exit 0 | 41 groups in sync / all checks passed / matched .changeset/service-desk-*.md | pass |
| Line coverage (bun --coverage) | no project threshold found | projects-api 96.51% lines, activities-api 93.53%; desk/*.ts 93.75-100%, desk/allowedDomains.ts 66.67% | informational |
| e2e service-desk.spec.ts | 12/12 | 12/12 | pass |
| e2e regression (activities-projects, activities-my-tasks, activities-crm, project-hours) | green | 9 pass, 2 fail (see Defect 6 and Env faults) | FAIL |
| Mutation, operai-ui changed lines | production gate threshold | 13.0% (covered 76.5%): 13 detected, 4 survived, 83 no coverage of 100. 83 of the no-coverage are in Board.stories.tsx (not unit-testable); in Board.tsx 4 survivors, below | FAIL (advisory only if the caller rules stories out; see Defect 8) |
| Mutation, projects-ui | production gate threshold | not run: Stryker dry run fails ("Failed to resolve import @operai/ui from HoursSection.tsx"; the link: devDependency does not resolve inside Stryker's sandbox) | ADVISORY, not run |
| Mutation, projects-api / activities-api | n/a | not run: bun test, no supported tool | ADVISORY, not run |
| Secret scan (betterleaks 1.9.0, c3186cb1..6700bfbc) | 0 findings | 4 low-confidence generic-credential-uri findings, not allowlisted | FAIL (Defect 3) |
| SAST (semgrep 1.182.0, p/typescript + p/owasp-top-ten, 45 changed non-test files) | 0 high | 0 findings (not the gates' rule set) | local pass |
| CI evidence on the commit (secret scan, SAST per gates) | CI run read on the commit | no workflow, commit unpushed | BLOCKED |
| Dependency audit | no new CVEs | no lockfile or manifest dependency change in the diff | not applicable |
| Design states (design.md S1-S10) | all present | all present and walked in a real browser, both themes; two focus deviations (Defect 2) | FAIL |
| Component reuse (design.md inventory) | reuse existing | DeskCard re-implements 5 listed components/helpers | FAIL (Defect 1) |
| Accessibility (axe, keyboard) | no violations | Desk card: 0 violations (none, active, off-project, closed, light); drawer/tasks card: only label-content-name-mismatch on a pre-existing card/button (not the Ticket badge); keyboard paths walked | pass, with Defect 2 |
| Bounded board checks (S11 1-10, 12) | as designed | e2e covers 7-10, 12; manual: list 544px max, arrow-down scrolled lane 40px, wheel scrolls, list not a tab stop, My tasks and CRM pipeline unbounded ("none") | pass |
| S11 check 11 screen reader, Firefox classic scrollbars | a person | not run | BLOCKED |
| Flakiness | none | green 4/4 full projects-ui runs and 5/5 shell router.inventory runs; under 4 concurrent suites 7 crm-ui, 2+2 projects-ui, 3 shell tests failed on timeouts, all in files the diff does not touch | not a feature defect; see Env faults |
| T15 production curl checks | n/a | not applicable before release; not run, not a pass | n/a |

## AC to test map (all executed, all passing)

- 1.1 desk.routes.test.ts, matrix.test.ts, migration.serviceDesk.test.ts, DeskCard.test.tsx, e2e service-desk
- 1.2 matrix.test.ts, DeskCard.test.tsx
- 1.3 desk.guests.test.ts, desk.routes.test.ts, matrix.test.ts, DeskCard.test.tsx
- 1.4 desk.routes.test.ts, DeskCard.test.tsx, ProjectDetailPage.desk.test.tsx
- 1.5 desk.routes.test.ts, DeskCard.test.tsx
- 1.6 desk.routes.test.ts, DeskCard.test.tsx, check.test.ts
- 1.8 view.ticket.test.ts, desk.routes.test.ts, ownerLabel.test.ts, DeskCard.test.tsx, TaskDrawer.ticket.test.tsx
- 1.9 activity-host.test.ts, desk.routes.test.ts, matrix.test.ts, DeskCard.test.tsx
- 1.10 desk.guests.test.ts, desk.routes.test.ts, DeskCard.test.tsx, DeskGuests.test.tsx, ProjectDetailPage.desk.test.tsx
- 1.11 desk.routes.test.ts, DeskCard.test.tsx, ProjectDetailPage.desk.test.tsx
- 2.1 desk.guests.test.ts, DeskGuests.test.tsx, e2e
- 2.2 desk.guests.test.ts, domain.test.ts, DeskGuests.test.tsx
- 2.3 activity-host.test.ts, desk.guests.test.ts, migration.serviceDesk.test.ts, DeskGuests.test.tsx
- 2.7 view.ticket.test.ts, activity-host.test.ts, desk.guests.test.ts, ownerLabel.test.ts, DeskGuests.test.tsx, TaskDrawer.ticket.test.tsx
- 2.9 activity-host.test.ts, ownerLabel.test.ts, DeskGuests.test.tsx, TaskDrawer.ticket.test.tsx
- 6.1 view.ticket.test.ts, migration.deskTickets.test.ts, tasks.routes.test.ts, TaskBoard/TaskCard/MyTasksPage ticket tests, e2e, check.test.ts
- 6.2 tasks.routes.test.ts, TaskBoard.ticket.test.tsx, MyTasksPage.ticket.test.tsx, ProjectDetailPage.ticketFilter.qe.test.tsx (mine)
- 6.3 access.test.ts, view.ticket.test.ts, client.test.ts, activity-host.test.ts, ownerLabel.test.ts, TaskDrawer.ticket.test.tsx, MyTasksPage.ticket.test.tsx
- 6.4 rules.ticket.test.ts
- 6.5 activities.ticketOwner.test.ts, TaskFormDialog.ticket.test.tsx, e2e
- 6.6 activities.ticketOwner.test.ts, migration.deskTickets.test.ts, TaskFormDialog.ticket.test.tsx
- 6.9 Board.test.tsx, TasksCard.test.tsx, MyTasksPage.test.tsx, e2e
- 6.10 e2e service-desk.spec.ts
- 6.11 Board.test.tsx, e2e
- 6.12, 6.13 TasksCard.reveal.test.tsx, revealCard.test.ts, MyTasksPage.reveal.test.tsx, e2e

AC-6.4 and AC-6.10 each have a single covering file; both pass.

## Test I added (inside the feature's test files)

projects-ui/src/pages/ProjectDetailPage.ticketFilter.qe.test.tsx, 4 tests: "Tickets only" is hidden on a 404 desk_not_found, hidden on an internal project, offered for an active and a deactivated desk, and stays offered while the desk read fails (503). This clears open finding 2. Mutation-verified: forcing `showTicketFilter={true}` in ProjectDetailPage.tsx makes 2 of the 4 fail; reverted (tree clean apart from the new file).

## Defects

1. Component reuse (design.md inventory, owner frontend-dev; decisions.md T10 records it as a scope choice, designer must accept or reject). projects-ui/src/components/DeskCard.tsx defines its own `DeskStatusBadge` (design says one map in Badges.tsx), its own `assignable` (exact copy of TaskFormDialog.tsx:76; design says extract to lib/people.ts), and its own stale-write banner (`project-desk-stale-write`), Saved banner (`project-desk-saved`) and loading block (`project-desk-loading`) instead of `StaleWriteBanner`, `Saved` and `Loading` from LoadState.tsx. Missed earlier, not a regression.
2. Focus after a server-side refusal (design F5/S5/S10, owner frontend-dev, design ruling needed on scope). After a refusal that comes from the server, `document.activeElement` is BODY and the invalid field is not focused: Add guest dialog on 422 domain_not_allowed and 409 already_listed (DeskGuests.tsx failure handler sets the error but never focuses; client-side validation does focus); Activate dialog on 422 assignee_not_on_project; task form "Ticket for" on 422 guest_not_on_desk (the TaskFormDialog server path calls neither focusFirstInvalid). design S5 says "On a refused submit focus moves to the first invalid field" and S4 says "A refusal under the select takes focus". Repro: scratchpad qe/ui2.spec.ts and qe/ui3.spec.ts probes "activate refusal focus BODY null", "ticket refusal focus BODY". Same class, three placements; all three fail.
3. Secret scan (security floor, owner devops/dev). betterleaks finds 4 low-confidence generic-credential-uri hits, all the local compose default `postgresql://postgres:postgres@localhost:5435/<x>_test` in docs, not in .betterleaksignore: specs/20261221-service-desk/tasks.md:24 (a56a3215…), specs/20261221-service-desk-guest-erasure/plan.md:133 and specs/20261221-service-desk-portal/plan.md:501,502 (8ab2bb54…). Fix by allowlisting the fingerprints (repo process). The base range is clean.
4. projects-api/.env.example lacks ALLOWED_SIGNUP_DOMAINS (0 occurrences) while src/lib/env.ts exits 1 without it (owner devops/dev). projects-api/README.md:110 and infra/README.md:4047 acknowledge it.
5. desk/allowedDomains.ts only 66.67% line covered (lines 32,34-35,39-40: the reserved-test-TLD helpers); behavior beyond the AC but no test. Low severity, owner backend-dev, or accept.
6. Existing e2e journey fails with this tree: shell/e2e activities-projects.spec.ts:165 ("open tasks are ordered earliest due first… a reader sees them all"). helpers/taskBoard.ts:26 `openTaskCard` click waits 30 s on "element is not enabled": the reader's card is `aria-disabled="true"` (dnd-kit disables the draggable when canMoveTask is false). The code path (taskMoves.ts, `useDraggable({disabled})`) is not in the diff, so presumably pre-existing, but NOT proven at base (I could not run base without touching the live stack). Deterministic, so the row stays red until someone proves it fails at c3186cb1 or fixes the helper. Owner unclear (specs/20261110-activities e2e).
7. Plan gap (owner architect/devops). plan R-D35 claims `mise run ui:check` covers "every consumer, crm-ui included"; mise.toml `ui:check` runs operai-ui, shell, refund-ui, meetings-ui, hours-ui only. crm-ui and projects-ui, the only Board consumers (PipelineBoard.tsx, TaskBoard.tsx), are not in it. I ran both by hand: green. Either add them or amend the plan. Not a code defect.
8. Mutation (owner frontend-dev/QE decision). Board.tsx survivors on changed lines: 151:7 OptionalChaining (`onMove` call), 166:19 ObjectLiteral, 218:10 ConditionalExpression and 218:35 StringLiteral (the `board-bounded` class), all behaviors AC-6.9/6.11/6.12 names. I did not write killing tests this pass; the 83 NoCoverage mutants are in Board.stories.tsx. Triage required before the row can be called pass; if the gate excludes stories the score on Board.tsx alone is 13/17 detected+survived = 76.5% covered, 13 of 17 killed.
9. Drawer contrast (informational, owner designer/frontend-dev to confirm). In an unsettled drawer axe reported color-contrast on the new Ticket badge and owner row; on a settled drawer (2 s wait, both themes) only `label-content-name-mismatch` remains, on `.board-card` (aria-label "… ticket …" vs visible text) and on a pre-existing `.btn-secondary` ("Start a meeting"/"Schedule" aria-label). The board-card mismatch is new with this feature's card label ("ticket" in `taskCardLabel`) and was present with and without a ticket on the board? Not: plain-only board and ticket board both showed 0 under the label-mismatch rule when scoped to the board, so the card finding comes from the open drawer's card and is judged not feature-new. Needs a designer look, low severity.

New since the fix vs missed earlier: nothing here is a regression of a fix; all were present at 6700bfbc (first full pass).

## Environment faults (not defects)

- Default fnm Node 26: `mise run ui:check` shell step and `pnpm test` fail with 296 `localStorage is not available` errors; green under Node 24.22.1 (777/777). Because set -e stops the task, ui:check's refund-ui, meetings-ui, hours-ui steps did not run; they do not consume Board.
- Dev meetings DB lacks column `scheduleVersion`: `POST /meetings` 500, so project-hours.spec.ts:358 setup and its dependants fail/skip. Unrelated to this feature.
- Stryker cannot resolve the `link:` `@operai/ui` in projects-ui's sandbox (dry run), so no projects-ui mutation score.
- Under 4 concurrent test suites a few timeouts appeared in untouched files (ProjectFormDialog, MyTasksPage.recordHours, shell router.*, crm-ui offer wizard); each suite is green when run alone, 4 of 4 and 5 of 5. Not reproduced in isolation.

## Blocked rows (what each needs)

- CI evidence for secret scan and SAST on the commit: a quality workflow (none exists under .github/workflows), a push of 6700bfbc, and a run to read with `gh run view`.
- Screen reader pass (design check 11, plan R34) and the Firefox classic-scrollbar pass (R26, R29): a person with VoiceOver/NVDA and Firefox. No `verified by:` line exists.
- T15 production curl checks: record as not applicable before release.

## Exploratory evidence

Scripts and screenshots in /private/tmp/claude-331608204/s/320296545366/scratchpad/qe/ (api.spec.ts, ui.spec.ts, ui2-ui5.spec.ts, shots/*.png). API contract probes (about 35) all matched the plan: 403/422/409/428 shapes, the domain rule, ticket immutability, `GET /activities?ids=` owner id+state only, closed-project rules. UI: internal project shows no Desk card; none/active/deactivated/closed/off-project states all present with the designed copy; reader sees no buttons; disabled controls are aria-disabled with described reasons; Tickets-only announces "Showing tickets only."; removed owner shows "Second Guest" with owner row; edit of a ticket shows the owner read-only with no Ticket-for select.

## Recommendation

owasp-reviewer pass recommended: the feature stores non-employee PII (guest emails), adds an input-validation rule (domain allowlist), new auth boundaries and a cross-service identity contract.

Self-critique: I did not run base-commit comparisons (Defect 6 attribution unproven); I did not write the Board.tsx mutation-killing tests or any projects-api desk/allowedDomains test; the contrast findings were judged from axe runs on a settled drawer only and the Ticket badge ratio itself was not re-measured; the 4-way stress run mixes load faults with real flakes so it only shows non-reproduction in isolation; semgrep ran with community rules, not the gates' rules.
