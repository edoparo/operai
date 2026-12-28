# QE report: the service desk portal (specs/20261221-service-desk-portal)

## QE verdict: PASS (scope: full, measured at dab869b8)

Revision judged: `dab869b824b576688479ee2ed11c7203438ff27a`, feature diff `a7182369..dab869b8` (340 files). Tier production,
risk critical. Re-verification after fix round 1, measured up to 2026-12-28 on macOS. This PASS holds for that revision only.

**No CI run exists for it** (the repository has no quality workflow). The evidence for the CI row is a run by hand on a developer
machine, on this change only. Before relying on a CI workflow, read these three limits:

1. **A CI secret scan as the gates define it would fail today.** It reads the whole history: 41 findings, all in commits older
   than this feature and already on `origin/main`. They were not reviewed, so they are not called harmless.
2. **SAST over the whole repository was not run** (a guard refused the command). Every file this feature changed was scanned.
3. **Line and branch coverage were not measured** by any pass. The project configures no threshold; the gates' CI workflow would
   demand 80% and 70%.

This revision of the report re-decides one row, the one the full pass left BLOCKED, and adds four rows below it for what that
evidence leaves out. Every other row is carried from the full pass
at dab869b8, because nothing it covers has changed: `git diff dab869b8..HEAD` holds only this report and the mutation records.

Previous pass (a9d645ef): FAIL on one defect, the focus lost when a ticket form was sent from the title field or with the
mouse. **That defect is fixed.** No new defect fails a row.

## Gates

| Check | Threshold | Actual | Result |
|---|---|---|---|
| Install | frozen lockfile | backends, 14 frontends and root: exit 0 | pass |
| Typecheck (auth, notify-api, activities-api, projects-api) | 0 errors | exit 0 each | pass |
| Lint and build (operai-ui with Storybook, desk-portal, shell, projects-ui, crm-ui, hours-ui, meetings-ui, refund-ui, admin-ui, inventory-ui, accounting-ui, letterheads-ui, notify-ui, estimai-ui) | 0 errors | exit 0 each | pass |
| auth suite | 0 fail | 1788 pass, 36 skip, 0 fail, 101 files | pass |
| notify-api suite | 0 fail | 898 pass, 0 fail, 46 files | pass |
| activities-api suite | 0 fail | 1158 pass, 0 fail, 46 files | pass |
| projects-api suite | 0 fail | 2577 pass, 0 fail, 71 files (two halves on two databases, `teams.pageLimit.test.ts` alone) | pass |
| Frontend suites | 0 fail | operai-ui 467, desk-portal 821, shell 777, projects-ui 2045 (+2 expected fail, older `it.fails`), crm-ui 1902, hours-ui 3135, meetings-ui 1750, refund-ui 1467, admin-ui 1184, inventory-ui 1099; accounting-ui, letterheads-ui, notify-ui, estimai-ui exit 0 | pass |
| Script tests, shared copies, single replica, react skew | pass | 56 pass; 41 groups in sync; 5 services each 1; 14 frontends OK | pass |
| env:doctor (production templates), changeset:check | ok | ok | pass |
| Secret scan (betterleaks 1.9.0, `a7182369..dab869b8`, default and the gates' config) | 0 findings | no leaks | pass |
| SAST (semgrep 1.182.0, gates' `wellforge.yml` + p/typescript + p/owasp-top-ten, 213 changed non-test files) | 0 high | 0 errors; 2 warnings (`github-actions-mutable-action-tag`, changeset-check.yml:90,97) on lines this feature did not change | pass |
| Dependency audit | no new CVE in production dependencies | production audit clean; the full audit reports development-only advisories (parse5 through jsdom, minimatch through typescript-eslint). No dependency file changed since a9d645ef | pass |
| Secret scan, SAST and gates in CI on dab869b8 | a run to read, or the same checks run by a person | **No CI run.** `verified by: Edoardo Paronzini, 2026-12-28, ran both scans by hand on a developer machine at 10:41 (script written by the orchestrator): betterleaks 1.9.0 with the gates' betterleaks.toml over a7182369..dab869b8, no leaks; semgrep 1.182.0 with the gates' wellforge.yml + p/typescript + p/owasp-top-ten over 213 changed non-test files, 0 high, 0 scan errors, 2 warnings`. The other gates are the rows of this table | pass (by hand) |
| SAST on the feature's 108 test and test-support files, left out of the run by hand | 0 high | same versions and rules: 0 findings; 3 files raised parse warnings (`LegalEntitiesPage.a11y.test.tsx`, `boundaries.test.ts`, `TicketPage.test.tsx`), so they were not fully read | pass |
| Secret scan over the whole history of dab869b8 (1597 commits), as CI would | 0 findings | 41 findings (`generic-credential-uri` 22, `generic-password` 12, `generic-api-key` 7), all in commits before a7182369 and on `origin/main`; none from this feature | not this feature |
| SAST over the whole repository, as CI would | 0 high | not run: the WellForge `pre-bash-guard` hook refused the command | not run |
| Line and branch coverage | no project threshold | not measured | informational |
| Mutation, changed lines | 60 (central default; the repository configures none) | desk-portal `src/lib` changed files 93.0%, components and pages 77.0%; see Mutation | pass (production packages measured); projects-ui and shell ADVISORY, not run |
| e2e `desk-portal.spec.ts`, `service-desk.spec.ts` | all pass | 29 passed | pass |
| e2e real emailed code (uncommitted journey) | pass | 1 passed: both emails read from a local sink, the code signs in, no CSP violation | pass |
| e2e older journeys (CRM activities, My tasks, activity notifications, shell frame contract, project tasks, teams) | pass | pass, except the cases in the two rows below | pass |
| e2e `activities-projects.spec.ts` :165, :215, :273 | pass | fail: the card has `aria-disabled="true"` and the click waits. Spec, helper and `Board.tsx` unchanged by this feature | not this feature |
| e2e `projects-teams.spec.ts` :215, :285, :346 | pass | need hours-api, which is not in the stack. :285 passes every assertion on the team read limit and then stops on a name set by :261 when run without it | environment |
| Design states (S1 to S8, W1 to W5) | every designed state present | walked in a browser at a9d645ef; since then no markup, string or style changed (focus and save logic only); the 429 states were walked again | pass |
| Accessibility, automatic | no WCAG A/AA violation introduced | carried from a9d645ef on the same ground | pass |
| Accessibility, keyboard and focus | as design.md's table says | every path of the previous defect walked in a real browser, both forms | pass |
| Component reuse | only the four NEW pieces are new | no component added since a9d645ef | pass |

### The run by hand (2026-12-28)

- What was run does what the blocked row asked for on this change: the range is the feature's 99 commits (no merge among them),
  the selection is every changed file outside tests, `specs/`, `docs/` and `.forge/`, both gate configurations are the ones in
  the installed plugin (2.83.0), a finding or a scan error stops the script, and it stops if a selected file differs from
  dab869b8. It is **not** CI's scope, although the script's header says so: see the three limits at the top.
- The run and its output reached this pass through the orchestrator; this pass did not watch it. The semgrep result file it
  left (written 10:41:14, 213 files, 0 errors, the same 2 warnings) agrees. The secret scan leaves no file.
- The 2 warnings (`changeset-check.yml:90` and `:97`, `actions/checkout@v4` and `jdx/mise-action@v2`) date from 2026-08-03;
  this feature changed only lines 51 and 80 of that file.
- The feature added 4 entries to `.betterleaksignore`. Scanned in a copy without that file, its commits give 3 findings, the
  made-up credentials of tests of refused addresses (`testDatabase.test.ts:11` twice, `buildConfig.test.ts:38`).
- CI pins semgrep 1.173.0 and would use the gates at the ref of its workflow; the run by hand used 1.182.0 and the local copy.

## The previous defect, path by path (real browser, new ticket and edit: 48 rows, all on the submit button)

| Path | Enter in title | Mouse click from title | Enter on button | Space on button |
|---|---|---|---|---|
| Send refused (during and after) | pass | pass | pass | pass |
| "Your session has ended" closed with Escape, or with Close | pass | pass | pass | pass |
| Signed in again in that dialog | pass | pass | pass | pass |
| Dialog closed, opened again from the warning, signed in | pass | pass | pass | pass |

The two paths not measured last time (mouse then Escape, Enter in the title then signing in) are among them. The committed
journey "sending a new ticket / an edit never loses the focus" passes too, with the server-refused fields.

## T35 attacked: at most 3 writes of one guest

| Attack | Result |
|---|---|
| Three writes waiting on a locked ticket row, a fourth on another ticket | 429, `Retry-After: 1` |
| The three clients disconnect | the places stay taken while the writes are under way (a fourth is 429), and are free 9.6 s later although the rows are still locked: no place is kept for ever |
| 40 edits of one guest at once | 4 answered 200 (each after a place was given back), 36 answered 429; the next one 200 |
| Ordinary use: 6 tickets with 9 files each sent one after another (60 writes) | no 429 |
| Hand mutants on the limit (9) | all killed |

Two desks and two sessions of one guest share the places (`portal.limits.test.ts`, mutant T35-5). See observation O1 for what
the guest reads when refused.

## T38 attacked: nothing written after an edit is left

| Left by | Held step | Writes sent after **Discard** |
|---|---|---|
| Back to tickets | read, removal, declare, bucket, confirm | none |
| Cancel | removal answered 503, 500, 409, 429; bucket answered 401, 429, 503 | none |
| Browser Back | removal | none |
| Sign out, with the sign-out request still unanswered | removal / bucket / confirm | **declare, bucket, confirm, `PATCH` / confirm, `PATCH` / `PATCH`** (observation O2) |

A refused upload link (401, 429) signs nobody out and claims no limit.

## Defects

None that fails a row.

## Observations (not failing)

- **O1, low (owner: product owner, then desk-portal).** The limit of writes at once is worded as the hourly limit. A new ticket
  says "You have sent many tickets or files in the last hour, so nothing was sent. Try again in 1 minute." A file says "You
  have reached the limit of files for this hour. Try again in 1 minute." Neither is true; an edit says "Too many requests, so
  your text was not saved", which is. decisions.md (T35) records the choice. It needs four writes of one guest at the same
  moment, which ordinary use here did not produce, and Try again delivers. Reproduce: lock three of the guest's ticket rows,
  `PATCH` them, then send a ticket.
- **O2, low (owner: desk-portal).** Sign out, then **Discard**: the form stays until the sign-out is answered, and a save under
  way keeps writing in that interval, the title included. Measured only with the sign-out request held for 2 s; on a normal
  connection the interval is one round trip. T38's criterion ("after the form is left") is met; design.md's "What you have not
  sent or saved is lost" is not, in that interval. Reproduce: hold `POST /sign-out`, hold the bucket upload of an edit's new
  file, press Sign out and Discard, release the upload.
- When `/me` answers 500 the page shows the designed warning and has no `h1` (best practice, not WCAG). Unchanged.
- The guest-ticket assignment notification (AC-5.4) is proven at activities-api against a stub; no journey sees it arrive.
- `gate.ts`'s `erasedAt !== null` is an equivalent mutant (the database check already nulls an erased guest's address).
- Older, not this feature: the three `activities-projects.spec.ts` cases above (owner: developer, test code).

## Mutation

| Package | Scope | Mutants | Score | Survived | No coverage |
|---|---|---|---|---|---|
| desk-portal | `src/lib`: the five files changed or newly tested since a9d645ef | 898 | 93.0% | 60 | 3 |
| desk-portal | `src/components`, `src/pages` (not measured before) | 2188 | 77.0% | 467 | 36 |
| desk-portal | `src/lib`, the rest | unchanged | covered by the run at a9d645ef (all of `src/lib`: 91.2%) | - | - |
| operai-ui | changed lines, at a9d645ef (only a test file changed since) | 128 | 60.9% | 7 | 43 |
| projects-ui, shell | changed lines | - | not run, as before | - | - |

The portal ran in place with 8 test files that scan sources set aside. The survivors are not accepted as equivalent and were
not triaged one by one. The clusters that are behaviour, for the developer: `NewTicketForm.tsx` 34 to 51 (which refusal is
told how, and which means nothing was written), `EditTicketForm.tsx` 82 to 118 and 137 to 140 (what counts as unsaved work,
whether Cancel reads the ticket again, the 20-file check), and `UploadsProvider.tsx` (12.5%: neither keeping the page while
files are on their way nor forgetting them on sign-out was held). The full pass wrote 3 tests for the last one, and each of its
two lines, broken by hand, fails them; **they are not on this branch** (see Tests added), so here both lines are still unheld.
The figures above were measured without them. Backend (Bun has no mutation tool): 25 hand mutants in all, 9 of them new for T35, 24
killed, 1 equivalent.

## Acceptance criteria (51): all proven

Carried from the table below, which was read at a9d645ef. `git diff a9d645ef..dab869b8` changes product code only in
`gate.ts`, `writes.routes.ts`, `rateLimiter.ts` (T35), `TicketFields.tsx`, `SignInAgain.tsx`, the two ticket forms (T36),
`saveTicket.ts` and `ticketWrites.ts` (T38). The test files named below only gained cases, except two hourly-limit cases in
`portal.limits.test.ts` rewritten to send at most 3 writes together, and a few lines in `download.test.ts` and
`NewTicketPage.test.tsx`. Every suite that holds a proof was run again at this revision, and the journeys named were run again.

| AC | Result | Proof |
|---|---|---|
| AC-1.7 | proven | projects-api desk/portal/portal.gate.test.ts, portal.tickets.test.ts; hand mutant M3 (inactive desk listed) killed |
| AC-2.4 | proven | projects-api desk.guests.test.ts; notify-api emails.desk.test.ts; e2e emailed-code journey (access email read from the local mail sink) |
| AC-2.5 | proven | portal.gate.test.ts, portal.tickets.test.ts |
| AC-2.6 | proven | portal.gate.test.ts; desk-portal DeskPage.test.tsx |
| AC-2.8 | proven | portal.gate.test.ts, desk.guests.test.ts |
| AC-2.10 | proven | desk.contacts.test.ts; DeskGuests.test.tsx; shell e2e service-desk.spec.ts; M9 killed |
| AC-2.11 | proven | desk.guests.test.ts, desk.contacts.test.ts, DeskGuests.test.tsx |
| AC-2.12 | proven | desk.contacts.test.ts (503, then the typed add); DeskGuests.test.tsx |
| AC-2.13 | proven | desk.contacts.test.ts (one identical 404, refusals with no CRM call) |
| AC-2.14 | proven | desk.contacts.test.ts (contact changed, archived, erased) |
| AC-6.7 | proven | activities-api deskTickets.routes.test.ts; desk-portal TicketList/TicketPage.test.tsx; e2e desk-portal.spec.ts |
| AC-6.8 | proven | deskTickets.routes.test.ts, portal.tickets.test.ts, TicketPage.test.tsx |
| AC-3.1 | proven | portal.signIn.test.ts; emails.desk.test.ts; e2e real emailed code |
| AC-3.2 | proven | portal.signIn.test.ts |
| AC-3.3 | proven | portal.signIn.test.ts; M7 killed |
| AC-3.4 | proven | portal.signIn.test.ts |
| AC-3.5 | proven | portal.signIn.test.ts; M6 killed |
| AC-3.6 | proven | portal.session.test.ts; M2 killed |
| AC-3.7 | proven | portal.session.test.ts; e2e desk-portal.spec.ts; M8 killed |
| AC-3.8 | proven | portal.session.test.ts; DeskMenu/DeskPage.test.tsx; e2e desk-portal.spec.ts |
| AC-3.9 | proven | portal.gate.test.ts; NoAccessPage tests |
| AC-3.10 | proven | portal.signIn.test.ts; desk-portal router.test.tsx; e2e desk-portal.spec.ts |
| AC-3.11 | proven | desk-portal buildConfig.test.ts, router.test.tsx; e2e; browser walk (privacy link on every state walked); the header has no title until /me has answered: recorded and accepted in design.md |
| AC-4.1 | proven | portal.tickets.test.ts; e2e desk-portal.spec.ts |
| AC-4.2 | proven | portal.tickets.test.ts; TicketList.test.tsx; M15 killed |
| AC-4.3 | proven | portal.tickets.test.ts; TicketPage.test.tsx |
| AC-4.4 | proven | portal.tickets.test.ts, deskTickets.routes.test.ts; M11 killed |
| AC-4.5 | proven | portal.tickets.test.ts; TicketPage.test.tsx |
| AC-5.1 | proven | portal.tickets.test.ts, deskTickets.routes.test.ts; e2e desk-portal.spec.ts |
| AC-5.2 | proven | portal.tickets.test.ts; browser walk (field error, focus on the field) |
| AC-5.3 | proven | portal.tickets.test.ts |
| AC-5.4 | proven | deskTickets.routes.test.ts (assignee and notification); M14 killed; the guest-ticket notification is proven at activities-api against a stub of notify-api, not observed in a browser |
| AC-5.5 | proven | portal.tickets.test.ts; desk-portal editTicket.test.tsx |
| AC-5.6 | proven | deskTickets.routes.test.ts, portal.tickets.test.ts; M13 killed |
| AC-5.7 | proven | deskTickets.routes.test.ts, portal.tickets.test.ts; M4, M12 killed |
| AC-5.8 | proven | portal.routes.test.ts, portal.tickets.test.ts |
| AC-5.9 | proven | portal.tickets.test.ts, portal.signIn.test.ts |
| AC-5.10 | proven | portal.tickets.test.ts; editTicket.test.tsx; M5, M10 killed |
| AC-10.1 | proven | desk/deskTitle.test.ts, lib/env.test.ts, portal.title.test.ts |
| AC-10.2 | proven | desk.title.test.ts; DeskCard.title.test.tsx; browser walk W5 |
| AC-10.3 | proven | deskTitle.test.ts, desk.title.test.ts, DeskCard.title.test.tsx |
| AC-10.4 | proven | deskTitle.test.ts, desk.title.test.ts, emails.desk.test.ts; browser walk (61 characters refused) |
| AC-10.5 | proven | desk.title.test.ts; DeskCard.title.test.tsx |
| AC-10.6 | proven | desk.title.test.ts; DeskCard.title.test.tsx; browser walk W3 |
| AC-10.7 | proven | portal.title.test.ts; desk-portal router.test.tsx; e2e desk-portal.spec.ts |
| AC-10.8 | proven | emails.desk.test.ts, email.channel.resend.test.ts, desk.guests.test.ts |
| AC-10.9 | proven | emails.desk.test.ts, portal.title.test.ts, router.test.tsx; e2e real emailed code (default title as sender) |
| AC-10.10 | proven | DeskPage/TicketPage/editTicket.test.tsx; e2e desk-portal.spec.ts |
| AC-10.11 | proven | portal.title.test.ts; router.test.tsx |
| AC-8.1 | proven | desk-portal strings.test.ts and noHardcodedStrings.test.ts; projects-ui strings tests; browser walk in EN and IT |
| AC-8.2 | proven | emails.desk.test.ts; e2e emailed-code journey (bilingual subject) |

## For a person (listed, not failed)

| Check | Who | How |
|---|---|---|
| Screen reader | a developer or the designer | VoiceOver on macOS and iOS, NVDA on Windows: sign-in both steps, a failed code, the ticket list and a row's name, New ticket with a refusal (the assertive banner is heard), S8, W1's result count and "filled from contact" |
| Safari, desktop and iOS | a developer | sign in (the `__Host-desk_session` cookie is kept), Back after sign-out shows nothing, no zoom on focus of the editor and inputs, attach a picture from the phone |
| Two real emails | the owner of the go-live checklist (plan.md) | with Resend: add a guest and ask for a code; read sender name, subject, IT and EN text and the link in Gmail and Outlook, check spam placement and DKIM/SPF |

## Environment notes

- The earlier launcher, its notes and the mail journey were no longer in the scratchpad; this pass wrote its own (made-up
  secrets, loopback only, its own `*_e2e` databases and bucket, removed afterwards). No env file was read.
- The role-grant fixture of the journeys falls back to `direnv exec`, which is blocked in a worktree; it was given placeholder
  settings instead. `direnv allow` was not run.
- A command of this pass was refused by the WellForge `pre-bash-guard` hook (its pattern matched a search for
  `process.env`), and one git command outside the worktree by the isolation guard. Neither was done another way.
- The stack has no hours-api, hours-ui or meetings.

## Tests added

- `operai-ui/src/components/Menu.test.tsx`, 3 cases (previous pass).

Written but **not on this branch**: `desk-portal/src/components/UploadsProvider.test.tsx`, 3 cases (files on their way keep the
page through the end of a session, and are forgotten on sign-out and on `no_desk`). It is in commit 5f168e98 on
`worktree-agent-a1c02307a0b5850f0`, held there until the feature closes: adding it here would make the security verdict taken at
dab869b8 stale. The desk-portal suite on this branch is 821 tests.
