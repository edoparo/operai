---
spec: 20261221
evaluated: 2026-12-28
rubric: default-v4
score: 78.4
verdict: FAIL
revision: "baa201d57e69b1b755ea6c63e4670936bbbe425f"
environment: "2.83.0/default-v4"
policy: evidence-v1
---
# Eval report: Service desk portal
<!-- revision/environment/policy bind this verdict to what it judged (WF-024): the done gate
     reuses it only while no input changed since `revision`; without them the legacy
     "newer than the last code change" rule applies. -->

Rubric: `~/.claude/plugins/cache/wellforge/wellforge/2.83.0/config/eval-rubric.yml` (the plugin's bundled copy; neither
`gates/configs/eval-rubric.yml` nor `.wellforge-gates/…` exists in this repo), `version: default-v4`. No `eval.md` override.
Feature diff judged: `a7182369..baa201d5` (344 files). Between the QE/security revision `dab869b8` and HEAD only
`qe-report.md` (own output) and files under `.forge/` changed. Both are non-inputs under evidence-v1, so the QE PASS and the
security PASS at `dab869b8` apply to the tree judged here.

Conditional dimensions: `design_fidelity` applies (`design.md` present). `ui_craft` applies (the diff touches `.tsx` and `.css`).

| Dimension | Weight | Score (/5) | Floor | Weighted | Evidence |
|---|---|---|---|---|---|
| AC satisfaction | 35 | 4 | 4 | 28.0 | No unmet AC among the 51. QE maps each to passing tests; e2e 29/29 (QE). Thin: AC-5.4's notification (stub only), AC-2.4 and 10.8 (no email through the real provider) |
| Spec fidelity | 20 | 4 | 3 | 16.0 | US-10, D45 and D52 went back through the user; design.md lists its small additions beyond the criteria |
| Test quality | 20 | 3 | 3 | 12.0 | Two regressions on AC-named behaviour pass the suite (AC-3.5, AC-3.6), both proven below; 503 surviving or uncovered mutants in portal components and pages, none triaged |
| Code quality | 15 | 4 | 3 | 12.0 | Idiomatic guards, compare-and-set writes and row locks; one ambiguous 429 code, a duplicated title rule, open LOW security notes |
| Design fidelity (UI) | 15 | 4 | 3 | 12.0 | S1 to S8 and W1 to W5 designed and built; O1 (untrue wording) and O2 (writes after Discard while signing out) |
| UI craft | 10 | 5 | 2 | 10.0 | slop-check: 28 findings, none introduced by this feature |
| Trajectory | 10 | 4 | 2 | 8.0 | Right order, independent review, QE and security twice; T37 was merged with 7 red tests |
| **Total** | 125 (applicable) | | | **98.0 / 125 = 78.4/100** | |

**Verdict: FAIL**: 78.4 < 80. No dimension is under its floor. The product code is not what fails: no unmet AC and no defect
in the two behaviours named under Test quality was found. What is missing is tests that would notice if they broke.

## Evidence by dimension

### AC satisfaction: 4
- Run by me on a scratch copy of HEAD: desk-portal 821/821; projects-api `src/desk`, matrix, env and related files 1527/1527;
  activities-api `src/system`, `src/files` and related files 626/626; projects-ui desk tests 233/233.
- Taken from qe-report.md, not repeated: the other full suites, `desk-portal.spec.ts` and `service-desk.spec.ts` (29 passed),
  the real emailed-code journey against a local sink, and the browser walk of the design states.
- Why not 5: AC-5.4's notification to the assignee is proven at activities-api against a stub and was never seen to arrive. The
  sender name of AC-10.8 was never seen in an email sent by the real provider. Screen readers and Safari were not tried.

### Spec fidelity: 4
- The spec grew twice during the run (AC-3.11; US-10 with D50 to D52), each time with gate 1 re-opened and a drift event.
- design.md § Traceability lists what goes beyond the criteria (owner on list rows, "I already have a code", the two confirms,
  `translate="no"`); § Gaps lists where the spec is not met to the letter (AC-3.11 while `/me` is pending, AC-10.2's dialog).
- The changes outside the feature's packages (admin-ui and inventory-ui tests) only follow the split of `tokens.css`.

### Test quality: 3
The rubric's note decides this score: a survivor on behaviour an AC names, not accepted by QE, means 3 or below. Its anchor text
("shallow") does not describe this suite, which is strong on the server. Two such gaps exist. For each I wrote a temporary test
that passes on the real code and fails on the mutant; both tests were deleted.
- **AC-3.5, the attempt limit under concurrency.** `projects-api/src/desk/portal/signIn.ts:112`: with `failedAttempts < 5`
  removed from the claim, the whole `src/desk/portal` suite stays green. A right code already in flight when the 5th wrong entry
  commits then signs in. `portal.signIn.test.ts:435` says "no more than 5 are ever compared" but sends the right code only
  after the wrong ones have finished.
- **AC-3.6, the session's end on the no-access page.** `desk-portal/src/components/SessionProvider.tsx:59-60` is NoCoverage in
  QE's own record. With the branch emptied, a restored no-access page whose session is over never goes to sign-in.
- QE's record for components and pages has 467 survivors and 36 uncovered mutants, "not accepted as equivalent and not triaged one
  by one". The rubric asks for that triage before a 4.
- My 67 hand mutants: 52 killed, 15 survived.

| Package | Mutants | Killed | Survived |
|---|---|---|---|
| projects-api | 20 | 18 | the AC-3.5 one, and one masked by the same guard |
| activities-api | 12 | 12 | none |
| projects-ui | 8 | 7 | the "no address" announcement (`GuestContactField.tsx`) |
| desk-portal | 27 | 15 | 12, below |

- The 12 in desk-portal: the AC-3.6 one; one masked by the re-read of `/me` (`NewTicketForm.tsx:41`); and ten on design or
  convenience behaviour, no AC broken:
  - `UploadsProvider.tsx:12`: uploads are not cleared at sign-out.
  - `EditTicketForm.tsx:83-84`: chosen or removed files do not count as unsaved work.
  - `EditTicketForm.tsx:105`, `:118`, `:158`: the re-read after Cancel, the 20-file check, the download.
  - `NewTicketForm.tsx:157`, `:176`: the 10-file check, the memory of a refused first send.
  - `PortalFrame.tsx:45`: the deployment's default title in the tab while the header has none.
  - `DeskMenu.tsx:31`, `:34`: the mark on the current desk.
  - `SignInSteps.tsx:144`: a code refused by the server's validation.

### Code quality: 4
- `enterCode` compares in constant time and claims by compare-and-set; file writes hold the ticket's row with bounded waits
  (`activities-api/src/system/deskTickets.files.ts`); the sender name cannot carry a second address
  (`notify-api/src/channels/senderName.ts`); migrations add constraints `NOT VALID`, then validate.
- Nits:
  - `gate.ts:72` answers the writes-at-once limit with the same `too_many_requests` as the hourly limit, so the portal cannot
    word it truthfully (O1).
  - The title rule is written twice (`projects-api/src/desk/deskTitle.ts`, `projects-ui/src/lib/desk.ts`) outside
    `scripts/check-shared-copies.ts`; only a shared case list holds the two together.
  - LOW security notes L1 to L3, F2, F3 and F5 are open (F4 is accepted). L3, orphan objects at
    `deskTickets.files.ts:197-214`, must be fixed before the guest-erasure spec.

### Design fidelity: 4
- design.md covers flows, every state, copy in both languages, an accessibility table, reuse and traceability. The states I
  compared with the source are there.
- O1: `desk-portal/src/strings/newTicket.ts:27` and `:35` (Italian `:89`) say "in the last hour" for a limit on simultaneous
  writes. O2: after Sign out and **Discard**, a save under way keeps writing until the sign-out is answered. Both measured by QE.

### UI craft: 5
- `slop-check.py --diff-base a7182369`: 28 findings. 25 are in `tokens.core.css`, rules moved unchanged from `tokens.css`; 2 are
  `@font-face` declarations of the suite's existing Syne 800 (`fonts.css:144,155`); 1 is on an older line of `TaskDrawer.tsx`.

### Trajectory: 4
- `.forge/runs/2026-12-23T10-48-00Z-orchestrate-20261221-service-desk-portal.json`: plan review, design and ADRs, then devs, then
  security FAIL and QE FAIL, one fix round (T35 to T38), security PASS, QE BLOCKED, then PASS after the user's own scans.
- Why not 5: T37 was merged while 7 tests were red, because the command printed the exit code instead of stopping. The trace
  says so, and the integrated code was later green. T26 and T27 started from a wrong base. No CI run covers the scans, and SAST
  over the whole repository was refused by a guard.
- `secret-scan-history.md` holds. I ran betterleaks 1.9.0 with values redacted: 0 findings on the feature's range, 41 over the
  history, every one in a commit on `origin/main` and before `a7182369`. The lines I opened are local defaults, UUIDs or
  made-up values; I did not open all 41.

## Findings
| # | Severity | Finding | Where | Owner |
|---|---|---|---|---|
| E1 | medium, blocks the score | No test holds the attempt limit against a right code in flight (AC-3.5) | `projects-api/src/desk/portal/signIn.ts:112`; `portal.signIn.test.ts:435` | backend-dev |
| E2 | medium, blocks the score | No test covers a session that ends on the no-access page (AC-3.6) | `desk-portal/src/components/SessionProvider.tsx:59-60` | frontend-dev |
| E3 | medium, blocks the score | Survivors not triaged; ten hand-proven ones listed above | `.forge/qe/20261221-service-desk-portal/mutation-desk-portal-components.json` | quality-engineer, then frontend-dev |
| E4 | low | O1, untrue wording of the writes-at-once limit | `newTicket.ts:27,35,89`; `gate.ts:72` | product owner, then desk-portal and projects-api |
| E5 | low | O2, a save goes on after Discard while signing out | `desk-portal/src/components/PortalFrame.tsx:58`; `src/lib/saveTicket.ts` | frontend-dev |
| E6 | low | Title rule duplicated outside the shared-copy check | `deskTitle.ts`; `projects-ui/src/lib/desk.ts` | backend-dev |
| E7 | low | Orphan bucket objects (L3), before the guest-erasure spec | `deskTickets.files.ts:197-214` | backend-dev |
| E8 | low | The three UploadsProvider tests are only on commit `5f168e98` | `desk-portal/src/components/UploadsProvider.tsx` | orchestrator |

## Recommended next step
- FAIL: route E1 to E3 back through `/wellforge:implement`. They need tests and a triage, no product change:
  1. a test that holds the code's row, sends the right code, commits the 5th failure, and expects 401;
  2. a test that restores the no-access page with `/me` answering 401, and expects sign-in with "Your session has ended";
  3. a triage of the survivors, each killed or accepted with a reason, bringing in `5f168e98`.
- With those done and nothing else changed, test quality can reach 4 and the total 81.6.
- Tests are inputs under evidence-v1, so the QE and security verdicts need a new pass on the new revision.
- E4 to E7 can go to the follow-up hardening spec the run trace already names.

Self-critique: the verdict turns on one point. Test quality at 4 gives 81.6 and trajectory at 5 gives exactly 80.0, both a PASS; I
took the lower score in each because the rubric's note and a recorded merge on red tests say so.
