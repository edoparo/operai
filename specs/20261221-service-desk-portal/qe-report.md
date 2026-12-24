# QE report: the service desk portal (specs/20261221-service-desk-portal)

## QE verdict: FAIL (scope: full, measured at a9d645ef)

Revision judged: `a9d645ef8384b40d3cff274fe4d44d04e59e8053`, feature diff `a7182369..a9d645ef` (334 files). Tier production,
risk critical. Measured 2026-12-23 to 2026-12-25 on one macOS machine. The commits this pass adds hold tests, this report and
the mutation record only: no product code. The feature branch has moved since (`31e6c9bf`, T35, a limit of three writes of one
guest at a time, with its tests): **those commits are not covered by this verdict**.

One defect, small in code and against a row of design.md: a keyboard or mouse user loses their place after sending a ticket form
(Defect 1). Everything else that could be executed passed. One row could not be executed (no CI quality workflow).

## Gates

| Check | Threshold | Actual | Result |
|---|---|---|---|
| Install | frozen lockfile | backends, frontends and root: exit 0 | pass |
| Typecheck (auth, notify-api, activities-api, projects-api) | 0 errors | exit 0 each (backends have no lint script) | pass |
| Typecheck, lint, build (operai-ui, desk-portal, shell, projects-ui, crm-ui, hours-ui, meetings-ui, refund-ui, admin-ui, inventory-ui) | 0 errors | exit 0, 0 lint warnings; operai-ui Storybook builds | pass |
| auth suite (`auth_test`) | 0 fail | 1788 pass, 36 skip, 0 fail, 101 files | pass |
| notify-api suite | 0 fail | 898 pass, 0 fail, 46 files | pass |
| activities-api suite | 0 fail | 1158 pass, 0 fail, 46 files | pass |
| projects-api suite | 0 fail | 2562 pass, 0 fail, 71 files (two halves on two databases, `teams.pageLimit.test.ts` alone) | pass |
| Frontend suites | 0 fail | operai-ui 464, desk-portal 660, shell 777, projects-ui 2045 (+2 expected fail, older `it.fails`), crm-ui 1902, hours-ui 3135, meetings-ui 1750, refund-ui 1467, admin-ui 1184, inventory-ui 1099 | pass |
| operai-ui after this pass's 3 tests | 0 fail | whole suite 467 pass, 0 fail (39 files); eslint, prettier, typecheck clean | pass |
| shared:check | in sync | 41 groups | pass |
| single replica | 1 each | 5 services | pass |
| env:doctor (production templates) | all pass | all checks passed (`op:` references not resolved) | pass |
| changeset:check | ok | ok against `a7182369` and against the merge base with main | pass |
| Secret scan (betterleaks 1.9.0, `a7182369..a9d645ef`) | 0 findings | no leaks, about 1.85 MB | pass |
| SAST (semgrep 1.182.0, p/typescript + p/owasp-top-ten, 177 changed non-test files) | 0 high | 0 high; 2 warnings (`github-actions-mutable-action-tag`, changeset-check.yml:90,97) on lines this feature did not change | pass |
| Dependency audit (what the feature added) | no new CVE in production dependencies | `pnpm audit --prod` in desk-portal: none. Dev only: 4 moderate, 1 high (parse5 8.0.1 through jsdom, also in projects-ui) | pass |
| Secret scan, SAST and gates in CI on a9d645ef | a run to read | the repository has no quality workflow and `gh run list --commit` returns nothing | BLOCKED |
| Mutation, changed lines | 60 (central default; the repository configures none) | see Mutation | operai-ui 60.9% and desk-portal `src/lib` 91.2%; desk-portal components, projects-ui and shell not measured | pass where measured, ADVISORY for the rest |
| e2e `desk-portal.spec.ts`, `service-desk.spec.ts` | all pass | 27 passed | pass |
| e2e real emailed code (uncommitted `t23-mail.spec.ts`) | pass | 1 passed: both emails read from the local sink, the code signs in, no CSP violation | pass |
| e2e older journeys (CRM activities, My tasks, activity notifications, shell frame contract) | pass | passed on an awake machine | pass |
| e2e `activities-projects.spec.ts` :165, :215, :273 | pass | 3 fail; test code older than this feature (below) | not this feature |
| e2e `projects-teams.spec.ts` | pass | the cases that need hours-api could not run (it is not in the stack) | environment |
| Design states (S1 to S8, W1 to W5) | every designed state present | walked in a real browser, EN and IT, light and dark, 320 and 1280 px; intercepted loading and failure states show the designed copy | pass |
| Accessibility, automatic | no WCAG A/AA violation introduced | portal: none in the whole matrix. Operai: one `label-content-name-mismatch` on the drawer's "Schedule a meeting" button, older than this feature | pass |
| Accessibility, keyboard and focus (design.md table) | as the table says | order, skip link, visible ring, desk menu, W1, W3, W5 as designed; S8 and the ticket forms lose the focus | **FAIL** (Defect 1) |
| Component reuse (design.md inventory) | only the four NEW pieces are new | matches; `TicketForm` is split into New, Edit and `TicketFields` over the library's fields | pass |

## Defects

1. **The focus is lost when a ticket form is sent from the title field or with the mouse.** Seriousness: moderate
   (WCAG 2.4.3, design.md Accessibility rows "S8, confirms" and S6/S7). Owner: developer (desk-portal). Not caught by
   `SignInAgain.test.tsx` "closes after the code and gives the focus back to the button that sent": jsdom does not move the
   focus away from an `inert` subtree, a browser does.
   Cause: `TicketFields` sets `inert` while sending, so a focused title field loses the focus to `document.body`. A mouse press
   on Send keeps the focus in the field (`Button`'s `keepFieldFocus`), so it goes the same way. `SignInAgain` then reads
   `document.activeElement` as the sender and finds the body, and gives nothing back.
   Reproduce: open a new ticket, type a title, press Enter in the title (or click **Send ticket**) with the send answering 503:
   `document.activeElement` is the body, during and after. With the session ended instead, close "Your session has ended" with
   Escape, or sign in again in it: the focus is on the body; the design says the submit button.
   Places checked:

   | Path | Enter in title | Mouse click | Enter or Space on the button |
   |---|---|---|---|
   | New ticket, send refused | fail | fail | pass |
   | Edit ticket, save refused | fail | fail | pass |
   | S8 closed with Escape | fail | not measured | pass |
   | S8 signed in again | not measured | fail | pass |
   | Sign-in steps, Operai W1, W3, W5 | pass | pass | pass |

   A fix is to move the focus to the submit button (or keep the sender) before the fields become `inert`, and to prove it in a
   browser journey rather than in jsdom.

## Observations (not failing)

- When `/me` answers 500 the page shows the designed warning with Try again and has no `h1` (axe `page-has-heading-one`,
  best practice, not WCAG).
- The guest-ticket assignment notification (AC-5.4) is proven at activities-api against a stub; no journey sees it arrive.
- `gate.ts`'s `erasedAt !== null` cannot change any result: the database check `desk_guest_erased_shape` already makes an
  erased guest's address null. The mutant that removes it survives for that reason (equivalent).
- Older, not this feature: `activities-projects.spec.ts` clicks a card with `aria-disabled="true"`, which Playwright treats as
  not enabled. Neither `Board.tsx`, `helpers/taskBoard.ts` nor the spec changed in this diff; the previous feature's QE saw :165
  fail the same way at its base. Owner: developer (test code).

## Mutation

| Package | Scope | Mutants | Score | Survived | No coverage |
|---|---|---|---|---|---|
| operai-ui | changed lines | 128 | 60.9% (91.8% without the story files) | 7 | 43 (all in Storybook stories) |
| desk-portal | `src/lib` (all new in this feature) | 1666 | 91.2% | 111 | 36 |
| desk-portal | components and the rest | - | not measured: the full run (4745 mutants) did not end within its time limit on a computer that kept sleeping | - | - |
| projects-ui, shell | changed lines | - | not run in this pass (in the previous feature the sandbox could not resolve the linked library; an in-place run here takes hours) | - | - |

operai-ui: the first run scored 57.0%; 3 tests added for the menu's placement (each of the 5 mutants they target checked by
hand) brought it to 60.9%. The 7 survivors are accepted as equivalent, with the reasons in `mutation-operai-ui.json`.

desk-portal: run in place, with 8 test files that scan the source or read outside the package set aside, so a mutant only
they would kill counts as survived. The survivors are **not** accepted as equivalent and were not triaged one by one. They
cluster, and these are test gaps for the developer:

- `uploads.ts:62-63`: which refusals stop the whole upload queue (session ended, no desk, desk or ticket not found) is
  not held by a test.
- `editTicket.ts:53-68`: the normalisation that decides whether the description was changed (so whether an edit sends it).
- `saveTicket.ts`: the storage-unavailable message (93), the `already_stored` retry (246), which answers count as a
  refusal (279), and the "no longer wanted" exits (155 to 262, mostly never reached by a test).
- `download.ts:21-22`: `openDownload` is never executed by a test.

Backend (Bun has no mutation tool): 16 hand mutations, one at a time, each file restored. 15 killed, 1 equivalent
(list in `.forge/qe/20261221-service-desk-portal/backend-mutations.json`).

## Acceptance criteria (51)

"proven" means: the named tests assert the behaviour (read, not only listed), and they pass at this revision. `M` numbers are
the hand mutants that were killed.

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

- The machine slept with the lid closed during one older-journeys run (36 minutes, 5 failures); that run was discarded.
- A command of this pass that listed env files by name was refused by the WellForge `pre-bash-guard` hook. It was not done
  another way; no env file was read.
- The e2e stack has no hours-api, hours-ui or meetings; the WellForge Playwright MCP server did not connect, the repository's
  Playwright was used.
- The e2e launcher (the journeys' author wrote it) was read first: made-up secrets in memory, no env file, loopback only,
  its own `*_e2e` databases and bucket.

## Tests added

`operai-ui/src/components/Menu.test.tsx`, 3 cases on the list's placement at its exact limits; each of the five mutants of
`placeMenu` that survived before was applied by hand and now fails one of them.
