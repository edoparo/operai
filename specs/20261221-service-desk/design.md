---
spec: 20261221
status: draft
---

# Design: Service desk (base): the Desk card, the ticket mark and the ticket owner

Spec: `specs/20261221-service-desk/spec.md` (approved, 24 ACs: AC-1.10 and AC-1.11, and AC-6.9 to AC-6.11 added by the 2026-12-22 amendment). Plan: `plan.md` § UI surface and § API contracts (approved; the architect is amending it for D32 and D33, so this design reads the two as a `409 project_not_open` on the refused writes and a `version` in the guest write answers).
Ledger decisions applied: D32 (a desk on a closed or cancelled project is read-only except Deactivate), D33 (guest writes answer the desk's new version) and **D35** (the project page's task board has a bounded height and each lane scrolls its own cards; amended in on 2026-12-22, see F10, S11 and D-10; everything else in this file is untouched by it).
Scope: the base's surfaces in **projects-ui** only. The guest's portal, access emails, the webhook key panel and the guests
erasure page are other specs' designs and are not drawn here. Where this design leaves a seam for them it says so (§ Seams).

Read first, as `AGENTS.md` requires: `operai-ui/docs/building-pages.md`, `operai-ui/docs/design-system.md`,
`operai-ui/src/index.ts`. Existing screens read: `ProjectDetailPage`, `TeamCard` / `AttachedTeams`, `TasksCard`, `TaskBoard`,
`TaskCard`, `TaskDrawer`, `TaskFormDialog`, `StateActions`, `LoadState`, `Badges`, `TaskModel`.

> **Live audit not done (original revision).** The only dev server answering on `:5173` was another application's login page (redirected
> to `/login`), not Operai's shell, so no screen of projects-ui could be inspected first-hand. The design is derived
> from the source. No service was started.
>
> **D35 revision, rendered: yes.** The 2026-12-22 amendment was designed against the running Operai stack (shell `:5173`, a seeded
> session, a demo project with two task cards, reading only; no project data was created, changed or deleted). Card and lane sizes
> below are measured there; the scrolled states were checked by cloning cards into the page's DOM and injecting the proposed rules
> in the browser, never by writing data.

---

## Decisions this design takes (each is strikeable)

| # | Decision | Why |
|---|---|---|
| D-1 | A **list entry** in the Desk card shows its label (name, else email) and, when it has a name, the email under it in `text-soft`. Ticket surfaces (drawer, form's read-only owner) show the label only. | AC-2.9 fixes the label rule. A manager who manages a list must still see which address a name stands for (AC-2.3 compares addresses; two guests may carry the same name). The email is already readable by every `projects:access` holder through the ticket view (plan § Security). **Strike it** and the list shows the label only. |
| D-2 | **No Desk card on an internal project** (no request, no placeholder). | AC-1.4: nothing can be activated, so a card would be an empty explanation on every internal project. The page's other cards already vary by project (PO card vs Terms card). |
| D-3 | The desk is **loaded once by the page** (`useDesk`, a `useResource` over `GET /projects/{id}/desk`) and handed to the Desk card, the Tasks card (filter visibility) and the task dialog (owner picker). | Three surfaces need the same facts (exists, active, entries). Three loads would disagree after a write. |
| D-4 | **"Tickets only" is in memory** (page state), not a URL parameter. It resets on leaving the page. | Least invasive (user preference on record). A `?tickets=only` parameter can be added later without changing anything else. |
| D-5 | **The ticket owner is chosen with a native `<select>`** in the task form, like the assignee select next to it. | A short, known list the page already holds, same dialog, same pattern. If desks routinely hold hundreds of guests, swap in `Combobox` (library, no NEW component). |
| D-6 | **Deactivate is a `danger` confirmation, Reactivate a `primary` one.** | Meaning first: Deactivate stops the desk for people other than the person clicking; it is reversible, but not a positive act. |
| D-7 | **Remove (a guest) is a `danger` confirmation.** | The guest loses their place on the list; it is reversible by adding the address again, but the confirmation names what stays (their tickets). |
| D-8 | **Success feedback is local to the Desk card** (`Saved`, compact, auto-dismiss), not the page-level banner `TeamCard` uses. | INC-19: feedback where the person acted. The page banner is far above a card at the page's middle. |
| D-9 | **On a closed or cancelled project the desk's refused controls are `aria-disabled` when they are card-level (Reactivate, Change, Add guest) and absent when they repeat per row (Remove, the banner's Choose another person).** One shared reason, the closed note, describes the disabled ones. Deactivate stays an ordinary button. | design-system § Buttons rule 5: `aria-disabled` when the person must reach the control to learn why. The tabs rule ("left out, never disabled") is about *permission*; here the manager has the permission and the *project's state* removes the action, and the reason is the one thing worth reading. The readers' no-button rule stays (permission, absent). Per-row Remove would add N dead tab stops all saying the same sentence, so it is absent, and the note above the list says why. Nothing in this card can ever enable them (a cancelled project never reopens), so there is no "fix it and retry" path to design. **Strike it** and all four are absent. |
| D-10 | **(D35) The project page's task board is bounded on each lane's card list, to `min(34rem, 60vh)`; the board, the lanes' headers and footers and every other page are untouched.** One new optional `Board` property switches it on; only `TaskBoard` in project mode passes it. | AC-6.9 to AC-6.11 and the two non-goals (My tasks and the CRM pipeline unchanged; nothing about what a lane shows or loads changes). The value and the choice of the list (not the lane) as the bounded box are argued in S11. **Strike it** and the project page keeps today's unbounded lanes. |
---

## Flows

Each flow names its user story and ACs. "Manager" = holder of `project:manage` for the project's entity (the page's
`canManageEntity(project.entity)` for what to show; the server decides every write, AC-1.3).

### F1. Activate a desk (US-1: AC-1.1, AC-1.2, AC-1.3, AC-1.4)

1. Entry: a client project page, the **Service desk** card, state *no desk*. A manager sees **Activate service desk**.
   A reader sees the explanation without a button. An internal project has no card (D-2). A closed or cancelled project shows
   the card with the closed note and no button.
2. The dialog **Activate the service desk** opens. **Default assignee** (required) is a select over the people on the project,
   the project manager preselected when there is one (AC-1.2). A project awaiting its manager has none: the select starts at
   "Choose…".
3. Submit. Success: the dialog closes, the card shows the active desk, **Service desk activated.** (local `Saved`), focus on
   the **Guests** heading (the next thing to do is add guests).
4. Error exits (dialog stays open, typed value kept):
   - `422 assignee_not_on_project` → under the select (the person left meanwhile).
   - `503 teams_unavailable` → dialog alert: the people on the project could not be checked; nothing was activated.
   - `409 project_not_open` → dialog alert, no retry offered; when the dialog is closed the page reads the project and the desk
     again (F9 step 4), so the card catches up.
   - `409 desk_exists` → dialog closes, the desk is read again and shown, info line "The service desk was already activated."
   - `403 forbidden | out_of_scope` → dialog alert: "You can no longer manage this project."
   - `422 internal_project` cannot happen from this UI (no card); if it does, the generic alert.

### F2. Deactivate and reactivate (AC-1.3, AC-1.8, AC-1.9)

1. Entry: the **Status** section of an active desk shows **Deactivate**; of a deactivated one, **Reactivate**. One button
   element whose label follows the state, so focus survives the swap.
2. A confirmation dialog states what stays: tickets unchanged (AC-1.8), the list kept (AC-1.9).
3. `PATCH {active}` with `If-Match` = the desk's `version`. Success: status badge and sentence change, `Saved`
   "Service desk deactivated." / "reactivated.", focus back on the button.
4. Errors: `409 version_conflict | 428` → the confirmation closes, the card shows `StaleWriteBanner` (Reload re-reads the desk in
   place); `403` → dialog alert; `503` → dialog alert.
5. On a closed or cancelled project (D32): **Deactivate** of an active desk stays a normal button and works (AC-1.11); its
   confirmation adds one sentence saying the desk cannot be reactivated while the project is closed or cancelled (S3). **Reactivate**
   of a deactivated desk is `aria-disabled`, described by the closed note (AC-1.10). A stale page whose Reactivate still
   fires gets `409 project_not_open` → dialog alert (F9 step 4), nothing changed.

### F3. Change the default assignee (AC-1.5, AC-1.6)

1. Entry: **Change** beside the default assignee, or **Choose another person** in the off-project warning (AC-1.6).
2. **Change default assignee** dialog: select over the people on the project. The current assignee is preselected when still
   on the project (Save stays disabled until the choice differs); when they are off the project or unknown nobody is
   preselected (Save disabled until a person is chosen).
3. `PATCH {defaultAssigneeId}` with `If-Match`. Success: name updates, the warning (if any) disappears, `Saved`
   "Default assignee changed.", focus on **Change**.
4. Errors: `422 assignee_not_on_project` → under the select; `503 teams_unavailable` → alert; stale → as F2;
   `409 project_not_open` → alert, F9 step 4.
   On a closed or cancelled project **Change** is `aria-disabled` and the F4 banner has no action (AC-1.10, F9).
5. Tickets already open keep their assignee (AC-1.5): the dialog hint says so. That tickets opened *afterwards* go to the new
   one is not observable in the base (spec annotation); the card records and shows the assignee, nothing more.

### F4. The default assignee is no longer on the project (AC-1.6)

The desk view reports `defaultAssignee.onProject`. `false` → a warning banner in the card (persistent, polite, not an alert)
naming them and saying the desk keeps them until another person is picked; the name stays shown. On a closed or cancelled
project nobody can pick another (AC-1.6 note, AC-1.10): the banner's body says the assignee cannot be changed there and its
action is absent for everyone. `null` (could not be read)
→ a *different*, neutral warning with Retry: it never says "no longer on the project", because unknown is not nobody
(ADR 20261126-teams). `true` → nothing.

### F5. Add a guest (US-2: AC-2.1, AC-2.2, AC-2.3, AC-2.9)

1. Entry: **Add guest** in the Guests section (manager, active desk, project open). On a deactivated desk the button is
   `aria-disabled`, described by "Reactivate the service desk to add guests." (reachable, so the person learns why). On a
   closed or cancelled project it is `aria-disabled` and described by the closed note instead (the closed reason wins: reactivating
   would not help).
2. **Add a guest** dialog: **Email address** (required), **Name** (optional, at most 120). Enter submits.
3. Success: dialog closes; the card adds the returned entry to its list and takes the answer's `version` as the desk's new
   one (D33, see § Data flow: the desk's version), `Saved` "Guest added.", focus on the new entry's label. No second read.
4. Refusals, all inline on the field they concern, dialog open, values kept:
   - invalid address (client check, then `400 validation_failed`) → email field;
   - `422 domain_not_allowed` (AC-2.2) → email field;
   - `409 already_listed` (AC-2.3, case-insensitive) → email field;
   - name over 120 → name field;
   - `409 desk_inactive` → dialog alert "The service desk is deactivated…"; the desk is read again so the card catches up;
   - `409 project_not_open` (AC-1.10, the project was closed since the page loaded) → dialog alert, no retry, F9 step 4.
5. A removed entry re-added "opens in place" on the server; the UI sees an ordinary success.

### F6. Remove a guest (AC-2.7)

**Remove** on an entry → confirmation "Remove {label}?" stating their tickets stay and the address can be added again.
Success: row disappears, the answer's `version` becomes the desk's (D33), `Saved` "Guest removed.", focus on the **Guests**
heading. `404 guest_not_listed` (a colleague removed them first) is the wanted outcome: the dialog closes, the desk is read
again (this answer carries no version), same confirmation. `409 project_not_open` → dialog alert, F9 step 4. Allowed on a
deactivated desk of an open project; on a closed or cancelled one **Remove** is absent (AC-1.10, D-9).

### F7. See and narrow tickets (US-6: AC-6.1, AC-6.2, AC-6.3)

1. A ticket is a card on the project's board and in My tasks, marked **Ticket** (badge, plus "ticket" in the card's accessible
   name).
2. On the project page, **Tickets only** (a checkbox above the board, present once the project has a desk) narrows the
   board to tickets (`ticket=only`); unchecking restores it. The board shows its loading state while the lists are read again.
3. Opening a ticket's drawer shows **Ticket owner**: the entry's name, else its email (AC-2.9); **Former guest** for an erased
   guest; "Owner could not be read" when the host could not answer. Every action in the drawer is the task's (AC-6.4: the
   server's `may` flags, no new rule).

### F8. A colleague opens a ticket for a guest (AC-6.5, AC-6.6)

1. Entry: **Add task** (existing, shown to who may create tasks on a project that is not closed or cancelled). When the project
   has an **active** desk the form shows **Ticket for** under the assignee.
2. Choose a guest, or leave "None (internal task)". The hint says the mark cannot be changed after saving (AC-6.6).
3. Success: "Ticket added." (an internal task keeps "Task added."). The guest shows as the owner in the drawer.
4. Errors: `422 guest_not_on_desk` (removed or desk deactivated meanwhile) → field error on **Ticket for**; the chosen guest
   stays selected, marked "(no longer on the list)", and Save is blocked until the person changes it, so a ticket is never
   silently saved as an internal task; `503 host_unavailable` → the dialog's existing alert.
5. Editing a **ticket** shows its owner read-only; editing an **internal task** shows no owner field and offers no way to make
   it a ticket (AC-6.6: the absence of a control is the UI half of the rule; the trigger is the server's).

### F9. A desk on a closed or cancelled project (AC-1.10, AC-1.11, AC-1.6 note)

1. Entry: a manager (or a reader) opens a project whose `state` is `closed` or `cancelled` and which has a desk. The card
   shows a closed note in the Status section (S1) and is read-only except one action.
2. **Active desk:** the one thing offered is **Deactivate** (AC-1.11), the F2 flow plus the confirmation's extra sentence.
   Change, Add guest are `aria-disabled` (described by the note); Remove and the banner's Choose another person are absent.
3. **Deactivated desk:** nothing is offered: Reactivate, Change and Add guest are `aria-disabled`, Remove is absent. The card
   still reads fully (status, assignee, list, tickets by the board).
4. **Stale page** (the project was closed after the page loaded, so the card still offers a control): the write answers
   `409 project_not_open`. The dialog (`FormDialog` or `ConfirmDialog`) stays open with a `role="alert"` message
   (`desk.errors.projectClosedChange`), its submit is disabled (nothing the person can retry), Cancel/Escape closes it. On close the
   page re-reads the **project** and the **desk** in place; the card re-renders read-only, a polite `VisuallyHidden` line says so
   (`desk.closed.announce`), and focus goes to the **Status** heading (the trigger may have just disappeared, F9 a11y row).
5. Nothing on this surface can reopen a project; reopening is the project's own transition (outside this design), after which
   the same re-read restores the controls.
6. Activation on a closed or cancelled project stays as F1 and S1 (no desk row, no button).

### F10. A long board stays short (US-6: AC-6.9, AC-6.10, AC-6.11; D35)

Entry: the project page, Tasks card, any person who can read the project (the bound is not a permission). My tasks and the CRM
pipeline are not entry points; they do not change.

1. The board loads as today. Each lane that holds more cards than fit in the bound has a scrollbar on its card list and a part of
   the next card showing under the last full one; a lane that fits looks exactly as before.
2. **Load more** (Open, Done) appends the next page below the cards already there. The lane's scroll position does not move, the
   board's height does not change, the button stays where it was, and the existing polite line says how many arrived (`loadedMore`).
   The new cards are reached by scrolling the lane. No focus moves.
3. **Show older** (Done): the Done lane's cards are replaced by its loading line while the all-time list is read (existing
   behaviour: a new list starts empty), the board keeps its height (the lanes stretch to the tallest), then the Done cards appear,
   the list starting at its top, and scroll inside the lane if they exceed the bound.
4. To get to the Meetings card, or the Purchase order or Terms card, below the Tasks card, the person scrolls the page: the wheel or
   a drag outside a lane scrolls the page; the wheel inside a lane scrolls the lane and, at the end of the lane, the page (the
   browser's default chaining, deliberately not stopped). The page is therefore never longer than one bounded board, however many
   cards are loaded.
5. Dragging a card onto a lane, with the pointer or the keyboard (Space, then ← / →, then Space), is unchanged: the lane's whole
   box is the drop target, and the move is the same write. Every move that needs no dragging (the drawer's buttons) is untouched
   (AC-6.11).
6. Opening a card (click, Enter) opens the drawer over the page; the lanes keep their scroll positions underneath; closing it returns
   focus to the card (the board's own rule), which the browser scrolls into view inside its lane if the card had moved.

### Data flow: the desk's version (D33, replaces gap G2)

The page's `useDesk` holds the `DeskView` and its `version`. Every desk write sends `If-Match: "<version>"` and takes the new
version from its answer: `PATCH` answers the view; `POST …/guests` answers `{entry, version}` and `DELETE …/guests/{id}`
answers `{version}` (D33). The card applies the answer **locally** (append the entry, drop the entry, replace the view) and stores
the version, so a second write from the same page (for example Add guest, then Change default assignee) carries a current
`If-Match` without an extra `GET`. A `409 version_conflict | 428` still means someone else wrote in between: `StaleWriteBanner`,
Reload re-reads in place. Only two answers still force a read: `404 guest_not_listed` (no version in it) and
`409 desk_inactive`. If the hosting plan ships without the version in the guest answers, the fallback is one `GET` after
each guest write; no screen changes.

### AC with no UI surface, and UI no AC asks for

- **No UI surface in the base:** AC-1.5's "tickets opened afterwards go to the new one" and AC-1.9's "guests can sign in again"
  (portal criteria, spec annotations); AC-6.4 (no new UI: the existing `may` flags); AC-2.2 / AC-2.3 / AC-1.3 / AC-1.4 are
  server refusals whose only UI is the message (and, for AC-1.3/1.4, the controls being absent). AC-1.10's refusal likewise has
  UI only on a stale page (F9 step 4); the surface a fresh page shows is the read-only card.
- **UI added that no AC literally asks for** (reported, kept because each is needed to make an AC usable): the local `Saved`
  confirmations (INC-19); the closed note and the extra Deactivate sentence on a closed project (AC-1.10 and AC-1.11 are
  unusable if a manager cannot see why the controls are off or that deactivation is one-way there); the email shown under a named list entry (D-1); the "no longer on the list" marker in the form
  (protects AC-6.5 from a silent downgrade); the "Task added. It is not shown while Tickets only is on." sentence; the
  `onProject === null` warning (ADR 20261126-teams rule, the contract carries `null`).
- **D35 (AC-6.9 to AC-6.11):** all three have a surface (F10, S11). No new copy, string, icon or ARIA name is added: the bound is
  a box, not a control. **AC-6.9's wording does not match the page's order** (gap G8): on the page the Hours, Team and Desk cards sit
  *above* the Tasks card, and only the Meetings card and the Purchase order or Terms card sit below it. The design bounds the board,
  which serves the criterion's purpose either way.
- **Not designed, by scope:** the access email's outcome in the add dialog, the key panel, anything a guest sees.

---

## Screens & states

Common to every one: sentence case, strings `en` + `it: typeof en` in the app's strings module, dates through `formatDate`,
icons through `Icon`, one primary per view (the dialogs' submit), Cancel `ghost` left of submit.

### S1. The Service desk card (`DeskCard`, on `ProjectDetailPage`)

Placement: after **Team**, before **Tasks** (people, then guests, then work). A `Card` with heading h3 "Service desk"; sections
use h4, as `TeamCard` does. Dialogs are mounted as **siblings of the card**, never inside a form (ADR 20261118). The page owns
the desk resource (D-3); the card gets `desk`, `project`, `canManage`.

| State | What shows |
|---|---|
| **Loading** | `Loading` (skeleton rows) with the polite line "Loading the service desk…"; the other cards do not wait. |
| **Load failed** | `403` → `StatePanel role="alert"` (permission denied, as the board's); `503` → warning `Banner` "Authorization service unavailable" + Retry; other → warning `Banner` "Could not load" with the Problem detail + Retry. The same shape as `TaskListFailure`. The Tasks card and its filter stay usable (the filter is offered while the desk state is unknown). |
| **No desk, manager, project open** | `StatePanel` "No service desk yet" + body + action **Activate service desk** (`secondary`, `aria-haspopup="dialog"`). |
| **No desk, reader** | Same panel, body names who can ("Ask someone who manages this project to activate one."), no action. The page's "You can read this project but not change it." banner already appears; the card does not repeat it. |
| **No desk, project closed or cancelled** | Panel with the closed body ("This project is closed or cancelled, so a service desk cannot be activated."), no action, even for a manager (server `409 project_not_open`). |
| **Active** | Sections below. |
| **Deactivated** (project open) | Same sections; status badge "Deactivated"; the sentence says tickets stay and the list is kept; **Add guest** `aria-disabled` with its reason; **Remove** still offered; the assignee can still be changed. |
| **Closed or cancelled project, desk active** (D32, AC-1.10, AC-1.11) | Closed note in Status (`info` `Banner`, static, not live). **Deactivate** is the only enabled action. **Change**, **Add guest** `aria-disabled`, described by the note; **Remove** and the off-project banner's action absent. List, assignee and tickets stay readable. |
| **Closed or cancelled project, desk deactivated** | Same note (inactive wording). **No enabled action**: Reactivate, Change, Add guest `aria-disabled`, Remove absent. |
| **Closed meanwhile** (stale page, `409 project_not_open` on a write) | The write's dialog shows the refusal and stays open without a retry; after it closes the card is re-read into one of the two rows above and announces it (F9 step 4). |
| **Stale write** | `StaleWriteBanner` (danger, Reload) above the sections; Reload reads the desk **in place** (cards stay on screen, as `AttachedTeams`). |
| **Saved** | compact `Saved` banner at the top of the card, 3 s, `role="status"`. |

**Sections of an active or deactivated desk** (each an h4 with its own action at the right, `size="sm"`):

1. **Status**: `StatusBadge` "Active" (`active`) or "Deactivated" (`voided`), one sentence (since when; what a deactivated desk
   does and does not do), the **Deactivate / Reactivate** button (manager only).
2. **Default assignee**: the person's name (plain text; a missing name reads "Unknown user", the existing wording), a
   one-line hint ("Every ticket a guest or an application opens is assigned to this person."), **Change** (manager). Below it,
   when needed, the F4 banner. The banner's action **Choose another person** opens the same dialog as Change (manager only;
   a reader sees the banner without a button).
3. **Guests**: heading with a soft count ("3 guests"), **Add guest** (manager). The list (`<ul>`): each entry label in
   `font-medium` (name, else email), the email under it in `text-xs text-soft` when named (D-1), **Remove** (`ghost`, `sm`,
   `aria-label` "Remove {label}", manager). More than 10 entries: the first 10 and **Show all (n)** / **Show fewer**
   (`aria-expanded`, `aria-controls`), the `AttachedTeams` pattern. Empty: "No guests yet. Add the email addresses of the
   client's people."

**Closed or cancelled project, existing desk (D32).** The card is read-only except Deactivate. The server refuses Reactivate,
Change default assignee, Add entry and Remove entry there (AC-1.10) and accepts Deactivate (AC-1.11), so the controls follow
it. Why **`aria-disabled`** for Reactivate, Change and Add guest and **absent** for Remove and the banner action (D-9):
a manager has the permission and should learn why a card-level control is off, from one note, rather than see it vanish; a
button repeated on every list row would add dead tab stops with the same reason, and nothing in the card can ever enable it
(a cancelled project never reopens). The closed note replaces the earlier "takes no new tickets" line (no AC says that). Its
wording depends on the desk: active ("can only be deactivated: its guests and default assignee cannot be changed") or
deactivated ("cannot be changed or reactivated"). It is the `aria-describedby` target of the disabled controls. The guest list
gets no extra caption; an empty list reads "No guests on the list." instead of inviting the reader to add some.

**Reader (no `project:manage` for the entity).** Same content, **no buttons at all** (Activate, Deactivate, Change, Add, Remove,
Choose another person all absent, never disabled): the page's read-only banner says why (AC-1.3). A reader still sees the closed
note on a closed project (a fact about the project, not about them) and no disabled controls.

### S2. Activate dialog (`FormDialog`, `size` default)

Title "Activate the service desk". One intro line (soft). **Default assignee** `Field required`, select over `peopleOnProject`
minus deactivated people, the project manager preselected (AC-1.2). Hint: "The person every ticket a guest or an application
opens is assigned to." Submit **Activate** (busy "Activating…"). Same people rule as the task form's assignee list
(`assignable`): extract it, do not copy it.

| State | |
|---|---|
| Nobody on the project (awaiting manager, empty team) | Select empty; hint "Nobody is on this project yet. Add the project manager or team members first."; submit disabled (this one *is* "nothing to choose", not an error explanation). |
| Members incomplete (`onProjectComplete === false`) | The existing hint "Some team members could not be loaded, so this list may be missing people." |
| Busy | dialog not dismissible, submit shows the busy label. |
| Refused | per F1 step 4. |

### S3. Deactivate / Reactivate confirmations (`ConfirmDialog`)

Deactivate: `tone="danger"`, title "Deactivate the service desk?", body: tickets stay unchanged, list kept, reactivate any time; on a
closed or cancelled project the "reactivate any time" sentence is replaced by "While the project is closed or cancelled you cannot
reactivate it." (`desk.deactivateDialog.closedBody`), so the person knows what they are choosing;
buttons **Deactivate** / **Keep it active**. Reactivate: `tone="primary"`, "Reactivate the service desk?", "The same list of
guests applies again."; **Reactivate** / **Keep it deactivated**. Initial focus on the cancel button (library default). Errors
inline (`role="alert"`), stale closes the dialog and shows the banner. A `409 project_not_open` on Reactivate (stale page) is an inline
alert, `desk.errors.projectClosedChange`; the confirm button is then disabled and Cancel closes (F9 step 4). Deactivate cannot
receive it (AC-1.11).

### S4. Change default assignee (`FormDialog`)

Title "Change default assignee". One `Field` (select) as S2, hint "Tickets already open keep their assignee." Submit **Save**.
States as S2 (nobody on the project, incomplete, busy, refused). Current assignee off the project is not an option and is
named in the hint line "Currently {name}, who is no longer on the project." so the person sees what they are replacing. A `409 project_not_open` is a dialog
alert (`desk.errors.projectClosedChange`), Save disabled, F9 step 4.

### S5. Add a guest (`FormDialog`)

Fields in order: **Email address** (`required`, `type="email"`, `autoComplete="off"`, `inputMode="email"`, `spellCheck` off,
hint "The address of someone at the client, outside wellD."), **Name** (hint "Optional. Shown to your colleagues instead of
the address."). Validation on submit and blur; first invalid field focused; server refusals map to the field (F5). A `409 project_not_open` is a dialog alert (`desk.errors.projectClosedChange`) with the values kept and
submit disabled. The dialog
makes no promise about emails (the portal spec adds the access email's outcome here, § Seams).

### S6. Remove a guest (`ConfirmDialog`, `danger`)

Title "Remove {label}?" (label = name, else email). Body: "Their tickets stay on the project, unchanged. You can add the address
again." Buttons **Remove guest** / **Keep on the list**. The row is identified by `guestId`, never by position. A `409 project_not_open` is an inline alert in the dialog, the confirm button
disabled, Cancel closes (F9 step 4).

### S7. Ticket mark on a card (`TaskCard`, board, project page and My tasks)

A `Badge tone="accent"` "Ticket" (metadata, not a status; the `TenderBadge` precedent: emphasis without a state meaning),
first in the card's top row. The top row today exists only on My tasks for pre-sales; it now also exists for a ticket on a
project board. The card's accessible name (`taskCardLabel`) gains "ticket" right after the subject. The card does **not** show
the owner (design-system § Board: a card holds only what tells cards apart; the owner is the drawer's). Loading, empty and error
states are the board's, unchanged.

### S8. Ticket drawer (`TaskDrawer`)

Badge row: **Ticket**, then the state badge. Facts list: for a ticket, **Ticket owner** is the first row (it is what makes it a
ticket), then the existing rows. Values:

| `ticket.owner.state` | Shown |
|---|---|
| `listed`, `removed` | the entry's name, else its email (AC-2.9). `removed` also covers "the desk is deactivated", so it never adds a marker (the tickets stay unchanged, AC-1.8, AC-2.7). |
| `erased` | "Former guest" |
| `unknown` | "Owner could not be read" in `text-soft` (never an empty value). |

No new buttons; Edit/Delete and the rest follow the task's `may` flags (AC-6.4). On My tasks the same drawer, same row.

### S9. "Tickets only" (`TasksCard`)

A checkbox with its `<label>` "Tickets only", in a bar directly above the board, left aligned, inside the Tasks card. Shown on
the project page only, for a non-internal project whose desk exists (active or deactivated: a deactivated desk's tickets stay,
AC-1.8) or whose desk state is not known yet; hidden when the desk is known to be absent. Not on My tasks (AC-6.2 is the
project's board).

| State | |
|---|---|
| Off (default) | the board as today |
| On | lists read again with `ticket=only`: loading state ("Loading tasks…") → the three lanes with ticket wording for empties; the lane counts are the filtered ones; the checkbox keeps focus |
| Filter result announced | polite line after the read: "Showing tickets only." / "Showing all tasks." |
| Empty with the filter on | lane empties: "No open tickets.", "No tickets in progress.", "No tickets done in the last 30 days.", and "No tickets done yet." after Show older |
| Read fails | the board's existing failure (warning banner + Retry); the checkbox stays |
| A task is added while On | confirmation "Task added. It is not shown while Tickets only is on." (an internal task) / "Ticket added." (a ticket) |

### S10. Task form: ticket owner (`TaskFormDialog`)

**Create**, project with an active desk, **Ticket for** `Field` (select), after the assignee:

- Options: "None (internal task)" (default), then the desk's current entries, `Name · email` or the email alone (list-entry
  surface, D-1). Hint: "Choose a guest to open this as their ticket, or leave empty for an internal task. This cannot be
  changed once the task is saved."
- Desk deactivated: select `disabled`, hint "The service desk is deactivated. Reactivate it to open tickets."
- Desk active, list empty: select `disabled`, hint "The desk's list is empty. Add a guest on the Service desk card first."
- Desk read failed: the `blockedByFailed` pattern (a sentence + **Retry** `sm`): "The service desk could not be read, so a
  ticket cannot be opened now."
- Desk loading: select `disabled`, hint "Loading the desk's list…".
- No desk, or internal project: the field is absent.
- Refused `422 guest_not_on_desk`: see F8 step 4.

**Edit**: a ticket shows **Ticket owner** read-only (`FactList` of one row, then hint "Fixed when the ticket was opened.");
an internal task shows nothing about tickets. No select exists in either edit case, so no request can name an owner (the server
also refuses it, 422, and the trigger is the second wall).

The dialog is one `FormDialog` (its own form) mounted by the board beside the drawer, as today; the picker is a plain control
inside it, so no form is nested.

### S11. The bounded task board (project page only; AC-6.9, AC-6.10, AC-6.11; D35)

Surface: the Tasks card's `TaskBoard` in `mode="project"`. `Board` stays the one component; My tasks (`mode="my"`) and the CRM's
`PipelineBoard` do not ask for the bound and are byte-for-byte as today.

**What is bounded, and why the list and not the lane.** The bound is on each lane's **card list** (the `ul.board-cards`), never on
the lane. The lane's title, count and header note (Done's "Done in the last 30 days") sit above the list and the footer ("Load
more", "Show older") below it, **outside the scrolling box**, so "stay in view without scrolling the lane" (AC-6.10) holds by
construction, with no sticky positioning and no fade. A bound on the whole lane would have to give the list whatever height is
left after a footer of 0, 1 or 2 buttons and an optional error line, so the same board would show a different number of cards per
lane and per state; bounding the list makes the number of cards in view the same in every lane and the board's height a constant.
The lanes still stretch to the tallest (the grid, unchanged), so an under-bound lane is as tall as its scrolling neighbour and the
whole lane stays one drop target (below).

**The value: `max-height: min(34rem, 60vh)`** (one definition, in `operai-ui/src/styles/tokens.css`, with the other `.board*` rules).

| Fact | Measured / reasoned |
|---|---|
| A plain card on the project page | 90 px (12 px padding, 1 px border, title 20, due line 16, assignee line 16, two 4 px gaps) |
| A ticket card | 113 px (adds the badge row); with a scheduled-meeting line or a state badge, about 133 px |
| Gap between cards | 8 px (`.board-cards`) |
| `34rem` | 544 px = 136 x 4 px, on the 4 px grid |
| What 544 px shows | 5 plain cards in full plus 62 px of the sixth; 4 ticket cards in full plus 68 px of the fifth |
| `32rem` (the offered value) | 512 px: 5 plain cards plus a 22 px sliver, which looks like clipped markup rather than "more below" |
| Board height at the bound | Open lane (no footer): 588 px. Done lane: about 645 px (header note +20 px, footer button 25 px, +12 px gap). Measured with 16 cards, plain and ticket mixed, in the Open lane |
| Why `60vh` | on a viewport under 907 px high the board must still leave the page reachable: with 60vh the lane is never more than 60 % of the screen, so there is always page to grab (a touch screen has no "outside the lane" otherwise). At 640 px high the list is 384 px (3 plain cards, a peek of the fourth) |

The user was offered 32rem for about 6 to 7 cards; the measured cards are 90 to 133 px, not about 72 px, so 7 cards do not fit in
any bound that is also short. 34rem keeps the board under one laptop screen and shows a visible next card. The number is one line
in `tokens.css`; changing it moves nothing else (open question Q1).

**The box.** Properties of `.board-bounded .board-cards` (a new modifier on `.board`, set by the new `Board` property, see Component
inventory):

| Property | Value | Reason |
|---|---|---|
| `max-height` | `min(34rem, 60vh)` | the bound |
| `overflow-y` / `overflow-x` | `auto` / `hidden` | vertical scroll only; horizontal is the board's |
| `padding` | `4px` all sides | the card's focus ring is a 2 px outline with a 2 px offset, so it reaches 4 px outside the card; the scroll box clips at its padding edge, so without this the ring is cut on three sides. Measured with the rule injected: the first card's ring is complete, 4 px from the box edge |
| `margin` | `-4px` all sides | cancels the padding, so cards keep today's x, width and spacing to the header and footer (measured: card x identical with and without) |
| `scrollbar-gutter` | `stable` | a classic scrollbar appearing after "Load more" would narrow every card and rewrap its text; the gutter is reserved once. No effect with overlay scrollbars |
| `scroll-padding-block` | `8px` | a card brought into view by focus is scrolled to 8 px from the edge, so its 4 px ring is whole and a hint of the neighbour shows |
| not set | `overscroll-behavior`, `scroll-behavior` | scroll chaining to the page stays (F10 step 4); no smooth scrolling exists to switch off under reduced motion (checked: computed value `auto`) |

**States** (every one stated; all except the first two exist today and only get a height limit):

| State | What the person sees |
|---|---|
| Lane at or under the bound | No scrollbar, no padding visible, no change from today. The lane is still as tall as the tallest lane in the board, as today. |
| Lane over the bound | The list scrolls inside the lane; native scrollbar; the next card shows partly under the last full one; title, count, header note and footer unmoved. |
| Empty lane | The lane draws its `board-empty` line instead of the list; there is no list to bound or scroll. Unchanged. |
| First load, failed load, 403 | The board is not rendered (`Loading`, `TaskListFailure`); nothing here applies. Unchanged. |
| "Show older" in flight | The Done lane has no cards while its new list reads (existing), so it shows its loading line, the board keeps its height through the other lanes' stretch and the lane's own minimum (`16rem`), then the cards arrive at the list's top. |
| "Load more" in flight or failed | The button's busy label and the existing warning line sit in the footer, which does not scroll. New cards append below the viewport of the list; the scroll position is kept. |
| Re-read after a write (`refreshing`) | Cards stay mounted, so each lane's scroll position is kept. |
| A card being dragged | The overlay is the library's `DragOverlay`, drawn over the page, never inside a list, so no overflow clips it. The picked-up card stays in its list, dimmed. The drop highlight (`data-drop`) is on the whole lane (`section`), which the bound does not touch: the border and `--acc-lo` fill cover header, list and footer. A refused lane is dimmed as a whole. Dragging near a list's edge auto-scrolls it (the drag library scrolls the card's scrollable ancestor). |
| The drawer open | The page's scroll is locked and the drawer is over the board; lane scroll positions are kept; on close the card takes focus and is scrolled into view if it moved. |
| 360 px | The board keeps scrolling sideways (3 lanes of at least `14rem`); the bound is vertical and applies to each lane as before. `60vh` limits a lane to under two thirds of the screen, so a vertical swipe outside a lane still scrolls the page. |

**Scroll affordance.** Nothing new. A native scrollbar where the platform draws one, and, on every platform, the partly visible
next card, which is why the value is 34rem and not a multiple of the card height (a bound that cuts between two cards hides the
fact that there is more). No fade, shadow, shadow-on-scroll or "more" label, no new token. The count in the lane's header still
says how many cards the lane holds.

**Visible check (QE, AC-6.9 and AC-6.10).** In a real browser, 1280 x 800 or larger, on a project with at least 12 tasks in one
lane (or 12 done tasks and "Show older"):

1. Note the Tasks card's board height (`[data-testid="project-tasks-board"]`) with the lane at 6 cards and again at 30 (Load more,
   or Show older): the two heights are equal to 1 px, and the lane's `ul.board-cards` has `clientHeight` of `544` (`34rem`; at a
   viewport under 907 px high, `0.6 x innerHeight`) with `scrollHeight` greater.
2. The page scrolls from the Tasks card's top to the Meetings card's top by a distance of about one board plus the card chrome, not
   one that grows with the cards.
3. Scroll the lane with the wheel: the cards move, the lane's title, count, header note and footer buttons do not.
4. Tab into a card below the fold: it scrolls into view with its whole 2 px ring visible on every side. Press the down arrow on a
   focused card: the lane scrolls about 40 px (checked).
5. Drag a card from the scrolled lane onto another lane, with the pointer and then with Space, then the arrow keys, then Space:
   it lands, with the board's existing announcement.
6. My tasks and the CRM pipeline with many cards: unchanged, no inner scrollbar.

The seeded demo projects hold 0 to 2 tasks, so QE seeds a project for this (the check needs 12 tasks of one status; a done lane
with "Show older" needs 12 done tasks).

---

## Component inventory

Library in use: **`@operai/ui`** (`operai-ui/`, consumed as a Module Federation singleton from the shell; `AGENTS.md`,
`projects-ui/package.json` `link:../operai-ui`) with Tailwind token utilities. Nothing from Mantine or any other library.

| Element | Reuse |
|---|---|
| Desk card frame, headings | `Card` (h3), h4 sections as `TeamCard` |
| Status of the desk | `StatusBadge` (`active`, `voided`) via one map in `Badges.tsx` |
| Ticket mark | `Badge tone="accent"` via a new `TicketBadge` in `projects-ui/src/components/Badges.tsx` (the app's one place for domain badges; `TenderBadge` is the precedent) |
| Card actions, row actions | `Button` (`secondary` / `ghost`, `sm`) |
| Activate, change assignee, add guest | `FormDialog` + `Field` + native `select` / `input` |
| Deactivate, reactivate, remove | `ConfirmDialog` (`danger`, `primary`) |
| No desk / denied | `StatePanel` |
| Closed-project note | `Banner tone="info"` (static, no `live`), inside the Status section |
| Refused card-level controls on a closed project | `Button` with `aria-disabled="true"` and `aria-describedby` on the note (design-system § Buttons rule 5), handler ignores the click |
| Off-project, unknown, load failed, stale | `Banner` (`warning`, `live="polite"`); `StaleWriteBanner` (`components/LoadState.tsx`, gains an optional test-id base so two banners can coexist) |
| Loading | `Loading` (`components/LoadState.tsx`: `SkeletonRows` + polite line) |
| Local confirmations | `Saved` (`components/LoadState.tsx`, `Banner success compact autoDismiss`) |
| Desk's people select, same rule as the task form | `peopleOnProject` (`lib/recordHours.ts`) + the task form's `assignable` (extract to `lib/people.ts`, used by both) + `personName` |
| Guest count, show all | `Button ghost sm` with `aria-expanded` (as `AttachedTeams`) |
| Read-only owner in the form | `FactList` |
| Ticket owner in the drawer | the drawer's existing facts `<dl>` (one more row) |
| Filter | native `<input type="checkbox">` + `<label>` (design-system: "a single yes/no is a checkbox") |
| Filter and desk announcements | `VisuallyHidden live` |
| Board, card, drawer | `Board` (`@operai/ui/board`), `TaskCard`, `TaskDrawer`, unchanged except the rows above |
| Bounded lane (D35) | **Extension of `Board`, not a new component:** one optional boolean property (name left to the plan, here `boundedHeight`) that adds a `board-bounded` modifier to the `.board` element, and the `.board-bounded .board-cards` rules of S11 in `operai-ui/src/styles/tokens.css`. Justification: no existing component can limit a lane's list (the lane markup is the library's), and a style written in projects-ui would restyle a library component, which the design system forbids. `TaskBoard` passes it for `mode === 'project'` only; `PipelineBoard` and My tasks do not. A story with 20 cards and a test (the modifier and the property) go in the same change, as the library's rule asks. |
| Desk data | new `lib/deskApi.ts` (typed calls through `requestJson`, like `projectsApi`) and a `useDesk` hook over `useResource` |

**Reuse vs NEW:** 0 NEW library components (D35 adds one property and one CSS modifier to `Board`, above); 0 NEW icons (the "Ticket" badge carries its meaning in text, the other glyphs are
existing). In-repo files that are new because the feature is new, not because a component was missing: `DeskCard.tsx` (and its
dialogs, which may live in the same file as `TeamCard`'s `TeamDialog` does), `lib/deskApi.ts`, `hooks/useDesk.ts`. Reused
or extended in place: about 20 library components and in-repo modules (table above).

---

## Copy (strings module: `projects-ui/src/strings/`, `en` and `it: typeof en`)

Italian uses the suite's own words (task = attività, guest = ospite, ticket stays "ticket"). `{x}` is a function argument.

| Key | en | it |
|---|---|---|
| `desk.title` | Service desk | Service desk |
| `desk.loading` | Loading the service desk… | Caricamento del service desk… |
| `desk.none.title` | No service desk yet | Nessun service desk |
| `desk.none.body` | A service desk lets the client's people send requests to this project as tickets. | Un service desk permette alle persone del cliente di inviare richieste a questo progetto come ticket. |
| `desk.none.reader` | Ask someone who manages this project to activate one. | Chiedi a chi gestisce questo progetto di attivarne uno. |
| `desk.none.closed` | This project is closed or cancelled, so a service desk cannot be activated. | Questo progetto è chiuso o annullato: non si può attivare un service desk. |
| `desk.activate` | Activate service desk | Attiva service desk |
| `desk.status.title` | Status | Stato |
| `desk.status.active` / `inactive` | Active / Deactivated | Attivo / Disattivato |
| `desk.status.activeNote(date)` | Active since {date}. | Attivo dal {date}. |
| `desk.status.inactiveNote(date)` | Deactivated on {date}. Its tickets stay on the project and its list is kept. Guests cannot be added until it is reactivated. | Disattivato il {date}. I suoi ticket restano sul progetto e la sua lista è conservata. Non si possono aggiungere ospiti finché non viene riattivato. |
| `desk.status.closedActiveNote` | This project is closed or cancelled. The desk can only be deactivated: its guests and default assignee cannot be changed. | Questo progetto è chiuso o annullato. Il desk può solo essere disattivato: gli ospiti e l’assegnatario predefinito non si possono modificare. |
| `desk.status.closedInactiveNote` | This project is closed or cancelled. The desk cannot be changed or reactivated. | Questo progetto è chiuso o annullato. Il desk non si può modificare né riattivare. |
| `desk.closed.announce` | This project is closed or cancelled. The desk is now read-only, except for deactivating it. | Questo progetto è chiuso o annullato. Il desk ora è in sola lettura, tranne la disattivazione. |
| `desk.deactivate` / `reactivate` | Deactivate / Reactivate | Disattiva / Riattiva |
| `desk.deactivateDialog.*` | Deactivate the service desk? · Its tickets stay on the project, unchanged, and its list of guests is kept. You can reactivate it at any time. · Deactivate · Keep it active · Deactivating… | Disattivare il service desk? · I suoi ticket restano sul progetto, invariati, e la lista degli ospiti è conservata. Puoi riattivarlo in qualsiasi momento. · Disattiva · Lascia attivo · Disattivazione… |
| `desk.deactivateDialog.closedBody` | Its tickets stay on the project, unchanged, and its list of guests is kept. While the project is closed or cancelled you cannot reactivate it. | I suoi ticket restano sul progetto, invariati, e la lista degli ospiti è conservata. Finché il progetto è chiuso o annullato non potrai riattivarlo. |
| `desk.reactivateDialog.*` | Reactivate the service desk? · The same list of guests applies again. · Reactivate · Keep it deactivated · Reactivating… | Riattivare il service desk? · Si applica di nuovo la stessa lista di ospiti. · Riattiva · Lascia disattivato · Riattivazione… |
| `desk.assignee.title` | Default assignee | Assegnatario predefinito |
| `desk.assignee.hint` | Every ticket a guest or an application opens is assigned to this person. | Ogni ticket aperto da un ospite o da un'applicazione è assegnato a questa persona. |
| `desk.assignee.change` | Change | Cambia |
| `desk.assignee.changeFor` (aria) | Change default assignee | Cambia l’assegnatario predefinito |
| `desk.assignee.off.title(name)` | {name} is no longer on the project | {name} non è più sul progetto |
| `desk.assignee.off.body` / `bodyReader` | The desk keeps them as its default assignee until you choose another person. / …until someone who manages the project chooses another person. | Il desk li mantiene come assegnatario predefinito finché non scegli un’altra persona. / …finché chi gestisce il progetto non sceglie un’altra persona. |
| `desk.assignee.off.bodyClosed` | The desk keeps them as its default assignee. It cannot be changed while the project is closed or cancelled. | Il desk li mantiene come assegnatario predefinito. Non si può cambiare finché il progetto è chiuso o annullato. |
| `desk.assignee.off.action` | Choose another person | Scegli un’altra persona |
| `desk.assignee.unknown.title(name)` | Could not check whether {name} is on the project | Impossibile verificare se {name} è sul progetto |
| `desk.assignee.unknown.body` | The people on the project could not be read just now. Nothing was changed. | Le persone del progetto non si sono potute leggere in questo momento. Non è stato modificato nulla. |
| `desk.changeDialog.title / submit / busy` | Change default assignee / Save / Saving… | Cambia l’assegnatario predefinito / Salva / Salvataggio… |
| `desk.changeDialog.hint` | Tickets already open keep their assignee. | I ticket già aperti mantengono il loro assegnatario. |
| `desk.changeDialog.current(name)` | Currently {name}, who is no longer on the project. | Attualmente {name}, che non è più sul progetto. |
| `desk.activateDialog.title / intro / submit / busy` | Activate the service desk / Choose who receives the desk's tickets. You add the guests next. / Activate / Activating… | Attiva il service desk / Scegli chi riceve i ticket del desk. Poi aggiungi gli ospiti. / Attiva / Attivazione… |
| `desk.picker.label / hint` | Default assignee / The person every ticket a guest or an application opens is assigned to. | Assegnatario predefinito / La persona a cui è assegnato ogni ticket aperto da un ospite o da un'applicazione. |
| `desk.picker.nobody` | Nobody is on this project yet. Add the project manager or team members first. | Nessuno è ancora sul progetto. Aggiungi prima il project manager o i membri del team. |
| `desk.guests.title / count(n)` | Guests / 1 guest · {n} guests | Ospiti / 1 ospite · {n} ospiti |
| `desk.guests.empty` | No guests yet. Add the email addresses of the client's people. | Ancora nessun ospite. Aggiungi gli indirizzi email delle persone del cliente. |
| `desk.guests.emptyClosed` | No guests on the list. | Nessun ospite nella lista. |
| `desk.guests.add` / `addInactive` | Add guest / Reactivate the service desk to add guests. | Aggiungi ospite / Riattiva il service desk per aggiungere ospiti. |
| `desk.guests.remove(label)` | Remove {label} | Rimuovi {label} |
| `desk.guests.showAll(n)` / `showFewer` | Show all ({n}) / Show fewer | Mostra tutti ({n}) / Mostra meno |
| `desk.guests.listLabel(n)` | Guests on the list, {n} | Ospiti nella lista, {n} |
| `desk.addDialog.title / submit / busy` | Add a guest / Add guest / Adding… | Aggiungi un ospite / Aggiungi ospite / Aggiunta… |
| `desk.addDialog.email / emailHint` | Email address / The address of someone at the client, outside wellD. | Indirizzo email / L’indirizzo di una persona del cliente, esterna a wellD. |
| `desk.addDialog.name / nameHint` | Name / Optional. Shown to your colleagues instead of the address. | Nome / Facoltativo. Mostrato ai colleghi al posto dell’indirizzo. |
| `desk.addDialog.errors.invalid` | Enter a valid email address. | Inserisci un indirizzo email valido. |
| `desk.addDialog.errors.domain` | This address belongs to a domain whose people sign in to Operai. A guest must be someone outside wellD. | Questo indirizzo appartiene a un dominio le cui persone accedono a Operai. Un ospite deve essere una persona esterna a wellD. |
| `desk.addDialog.errors.listed` | This address is already on the list. | Questo indirizzo è già nella lista. |
| `desk.addDialog.errors.inactive` | The service desk is deactivated. Reactivate it to add guests. | Il service desk è disattivato. Riattivalo per aggiungere ospiti. |
| `desk.removeDialog.*` | Remove {label}? · Their tickets stay on the project, unchanged. You can add the address again. · Remove guest · Keep on the list · Removing… | Rimuovere {label}? · I loro ticket restano sul progetto, invariati. Puoi aggiungere di nuovo l’indirizzo. · Rimuovi ospite · Lascia nella lista · Rimozione… |
| `desk.errors.teamsUnavailable` | The people on the project could not be checked right now. Nothing was changed. Try again in a moment. | Le persone del progetto non si possono verificare in questo momento. Non è stato modificato nulla. Riprova tra poco. |
| `desk.errors.notOnProject` | This person is not on the project. | Questa persona non è sul progetto. |
| `desk.errors.projectClosed` (activation only) | This project is closed or cancelled, so a service desk cannot be activated. | Questo progetto è chiuso o annullato: non si può attivare un service desk. |
| `desk.errors.projectClosedChange` | This project was closed or cancelled, so this change was not made. The desk can now only be deactivated. | Questo progetto è stato chiuso o annullato, quindi la modifica non è stata fatta. Il desk ora può solo essere disattivato. |
| `desk.errors.forbidden` | You can no longer manage this project. Reload to see what you may do. | Non puoi più gestire questo progetto. Ricarica per vedere cosa puoi fare. |
| `desk.errors.exists` | The service desk was already activated. It is shown now. | Il service desk era già stato attivato. Ora è mostrato. |
| `desk.saved.activated / deactivated / reactivated / assignee / guestAdded / guestRemoved` | Service desk activated. / …deactivated. / …reactivated. / Default assignee changed. / Guest added. / Guest removed. | Service desk attivato. / …disattivato. / …riattivato. / Assegnatario predefinito cambiato. / Ospite aggiunto. / Ospite rimosso. |
| `tasks.ticket.badge` | Ticket | Ticket |
| `tasks.ticket.owner` | Ticket owner | Titolare del ticket |
| `tasks.ticket.former` | Former guest | Ex ospite |
| `tasks.ticket.ownerUnknown` | Owner could not be read | Titolare non leggibile |
| `tasks.ticket.filter / on / off` | Tickets only / Showing tickets only. / Showing all tasks. | Solo ticket / Mostrati solo i ticket. / Mostrate tutte le attività. |
| `tasks.ticket.board.*` | Project tickets · No open tickets. · No tickets in progress. · No tickets done in the last 30 days. · No tickets done yet. | Ticket del progetto · Nessun ticket aperto. · Nessun ticket in corso. · Nessun ticket completato negli ultimi 30 giorni. · Nessun ticket completato. |
| `tasks.ticket.form.for / none` | Ticket for / None (internal task) | Ticket per / Nessuno (attività interna) |
| `tasks.ticket.form.hint` | Choose a guest to open this as their ticket, or leave empty for an internal task. This cannot be changed once the task is saved. | Scegli un ospite per aprirlo come suo ticket, oppure lascia vuoto per un’attività interna. Non si può cambiare dopo il salvataggio. |
| `tasks.ticket.form.inactive / empty / loading / failed / retry` | The service desk is deactivated. Reactivate it to open tickets. · The desk's list is empty. Add a guest on the Service desk card first. · Loading the desk's list… · The service desk could not be read, so a ticket cannot be opened now. · Retry | Il service desk è disattivato. Riattivalo per aprire ticket. · La lista del desk è vuota. Aggiungi prima un ospite nella scheda Service desk. · Caricamento della lista del desk… · Non è stato possibile leggere il service desk: ora non si può aprire un ticket. · Riprova |
| `tasks.ticket.form.gone(label)` / `goneError` | {label} (no longer on the list) / This guest is no longer on the desk's list. Choose another guest or leave the field empty. | {label} (non più nella lista) / Questo ospite non è più nella lista del desk. Scegli un altro ospite o lascia il campo vuoto. |
| `tasks.ticket.form.fixed` | Fixed when the ticket was opened. | Fissato all’apertura del ticket. |
| `tasks.saved.ticketAdded / addedHidden` | Ticket added. / Task added. It is not shown while Tickets only is on. | Ticket aggiunto. / Attività aggiunta. Non è mostrata finché Solo ticket è attivo. |

`catalogGaps(en, it)` stays `[]`; every `.tsx` stays free of hardcoded copy (repo tests).

---

## Accessibility

Landmarks: no new h2 (the page's); the Desk card is h3 and its sections h4; headings never skip a level. Every dialog is the
library's (`useDialogBehavior`: modal, labelled by title, Tab trapped, Escape and ×, focus back to the trigger, not dismissible
while busy, backdrop ignored while a form holds input).

| Screen | Keyboard path and focus | ARIA and announcements |
|---|---|---|
| **Desk card** | Tab order = visual order: Deactivate/Reactivate, Change, Add guest, then each entry's Remove, then Show all. Buttons that open a dialog carry `aria-haspopup="dialog"`, never a toggle. After a write whose trigger disappears (a removed entry, the Activate button after activation) focus goes to a named target: **Guests** heading (`tabIndex={-1}`) after Remove and after Activate; the new entry's label (`tabIndex={-1}`) after Add. After Deactivate/Reactivate/Change the same button keeps focus. | The card is a `section` labelled by its h3 (library). `Saved` is `role="status"`. The off-project banner and the unknown banner are `live="polite"` (persistent notices, not alerts). The guest list is a `ul` with an `aria-label` carrying the count. A deactivated desk's Add guest is `aria-disabled="true"` with `aria-describedby` on its reason (reachable, ignores the click). The status badge carries a glyph and text, not colour alone. |
| **Desk card, closed or cancelled project** (AC-1.10, AC-1.11) | Tab order: only what is enabled and reachable. Active desk: Deactivate, then the disabled Change and Add guest (still tab stops, so the reason is reachable), then Show all. Deactivated desk: the three disabled controls only. Remove is absent: no dead stops per row. A click or Enter on a disabled one does nothing and moves no focus. After a stale `409 project_not_open` the dialog closes with focus returning to its trigger when it is still rendered, else to the **Status** heading (`tabIndex={-1}`); the Reactivate/Change/Add trigger exists in the new state (disabled) so focus normally returns to it, and only Remove's trigger needs the heading fallback. | The closed note has an `id` that each disabled control names in `aria-describedby`, so a screen reader reads "Change, dimmed, This project is closed or cancelled…". The note is a static `info` banner, **not** `live` (present on load, nothing to interrupt); the *change* into read-only after a stale refusal is announced once through a `VisuallyHidden live="polite"` line (`desk.closed.announce`). The refusal inside a dialog is `role="alert"`, so it is read when it appears, and the disabled submit is `aria-disabled` described by that alert. Read-only state is never colour alone: the note is text, the disabled style is the library's. |
| **Activate / Change dialogs** | Focus on the select (first field). Enter submits. Escape cancels. A refusal under the select takes focus (`focusFirstInvalid`); a dialog-level refusal is `role="alert"` above the footer. | Select inside `Field` (label, `aria-required`, hint, error id). People who left or are deactivated are not options. The incomplete-list hint is the field's description. |
| **Add guest** | Focus on Email. On a refused submit focus moves to the first invalid field (Email, then Name). Enter submits. | `type="email"`, `autoComplete="off"`; each refusal is the field's `aria-invalid` + described error, never a toast. The domain refusal says what to do, not only that it failed. |
| **Confirmations** | Focus on the cancel button (library default for `alertdialog`); Escape = keep. | `alertdialog`; the guest's label is in the title, so the dialog names what it acts on. Remove's trigger is named "Remove {label}", unique per row. |
| **Ticket badge, board card** | The card stays one tab stop; Enter opens the drawer (unchanged). | "ticket" is part of the card's accessible name (`taskCardLabel`), so a screen-reader user hears it without reaching the badge; the badge text is real text, not an icon. |
| **Drawer** | Unchanged order. | The owner is a `dt`/`dd` pair like the other facts; "Former guest" and "Owner could not be read" are text, never an empty `dd`. |
| **Tickets only** | One tab stop, Space toggles, focus stays on the checkbox while the board reloads. | Real `<input type="checkbox">` with a visible `<label>`; the result is announced once, after the read, in a `VisuallyHidden live` region ("Showing tickets only."); the board's loading line ("Loading tasks…") is already polite. The checkbox carries `aria-controls` naming the board. |
| **Task form, Ticket for** | Plain select after Assignee in the existing tab order. A disabled select is out of the tab order, so its reason is the hint text in reading order, not a tooltip. | Label, hint (including "cannot be changed once saved"), error and `aria-invalid` through `Field`. "(no longer on the list)" is in the option's text. The read-only owner on edit is a `FactList` row. |
| **Bounded task board** (D35) | Tab order is unchanged: each card is one tab stop, lane by lane. A card below the fold takes focus and the browser scrolls it into view inside its lane (`scroll-padding-block: 8px`, so the whole 4 px ring shows). With focus on a card, the up and down arrows, Page Up and Page Down scroll the lane (checked: down arrow moved it 40 px); Space is the board's pick-up key and is not used for scrolling; during a keyboard drag only the left and right arrows are taken. The scroll box is **not** a tab stop and has no `tabindex`: it only scrolls when it holds two or more cards, each focusable, which satisfies the scrollable-region rule (axe `scrollable-region-focusable`); an empty lane has no scroll box; a tab stop on each of three lists would add dead stops. | No new role, name or live text. The lane's `section` already carries `aria-label` (its context), the list stays a `ul`, the cards stay `role="button"` named by `taskCardLabel`. The "N more tasks loaded" line (existing `LoadMore` announcement) says that cards arrived below the fold. The partly visible card is a visual cue only; it is not relied on for the count (the lane's count is). Reduced motion: nothing animates here (the lane's `scroll-behavior` is `auto`; no smooth scroll is added; the drop highlight's existing 0.15 s transition is the library's). Contrast: no colour added. |

Contrast: only token utilities and library components are used (`text-soft`, `text-text`, `Badge`, `Banner`, `StatusBadge`);
no colour is written, so both themes are the library's (design-system § Colour). No `--muted` for readable text. Motion: none
added. Check both themes in the Storybook page stories the project already uses for its cards.

---

## Seams left for the other three designs

- **Portal spec:** the add dialog's result may report whether the access email left. This design leaves a polite status line
  slot under the dialog's alert (and the same sentence in the card's `Saved` message). The Remove and Deactivate bodies will gain
  the sentence about what a guest keeps or loses; the base copy deliberately says only what is true without the portal.
- **Webhook spec:** the key panel is a fourth section of the Desk card below Guests (`DeskView` gains the key member). Nothing
  here reserves space, nothing here conflicts.
- **Erasure spec:** "Former guest" is already shown by the drawer (the contract carries `erased`). The erasure page is its own design.

---

## Gaps found in the spec and plan (for the caller; none edited)

- **G1. Resolved (D32, user 2026-12-22).** Read-only on a closed or cancelled project except Deactivate. Designed in F9, S1,
  S3 to S6, D-9. Residual for the plan, not a design gap: the four refusals must carry the code `project_not_open` (the design keys
  its alert on the code, not on the status alone) and Deactivate must never answer it.
- **G2. Resolved (D33, user 2026-12-22).** Guest add and remove answer the desk's new version; the card uses it for its next
  `If-Match` write (§ Data flow: the desk's version). Residual: `404 guest_not_listed` and `409 desk_inactive` carry no
  version, so those two still re-read the desk.
- **G3. Unbounded guest list.** `DeskView.guests` returns every current entry and the plan has no cap or paging. The card shows
  10 and "Show all", and the owner select lists them all. A cap on entries (as the 100-member team cap) would bound both.
- **G4. `removed` means two things.** The resolve answers `removed` for a removed entry *and* for any entry of a deactivated
  desk (plan § resolve). The UI therefore never labels an owner "removed" (it would be wrong for every ticket of a deactivated
  desk). If a marker is ever wanted, the contract needs a distinct state.
- **G5. Two sources for "may manage".** `DeskView.may.manage` and the page's `/scope`-based `canManage` can disagree for a moment.
  Design: Activate (no desk yet) follows the page's `canManage`; every control of an existing desk follows `desk.may.manage`.
- **G6. Observation, not designed.** A colleague who opens a ticket for a guest gets the *caller* as assignee (plan P9: D18
  covers guest and application tickets only). Someone may expect the desk's default assignee. Nothing in the spec says so;
  the form therefore does not change the assignee when a guest is picked.
- **G7. Deleting a ticket.** The drawer's delete confirmation is the task's and says nothing about the guest. What the guest
  sees (portal AC-6.7, AC-6.8) may need a sentence there; it belongs to the portal design.

- **G8. AC-6.9 names the wrong cards (D35, not edited).** It says the sections below the Tasks card are "Hours, Meetings,
  Desk". On the page (`ProjectDetailPage`) the order is Details, Hours, Team, Desk, Tasks, Meetings, then the Purchase order or
  Terms card, so Hours and Desk are above the board and only Meetings and the Purchase order or Terms card are below it. The design
  bounds the board either way; QE's visible check (S11) reaches the Meetings card. A one-word correction of the AC would stop QE
  looking for Hours below the board.
- **G9. Open question, not decided: where does a card go after a move (AC-6.11)?** After a move (drag or drawer button) the lists
  are read again in the server's order, and the card appears wherever that order puts it. In a bounded, scrolled destination lane
  that may be below the fold, and after a drop the dropped card has lost focus (existing: the card element is re-created in the new
  lane). The board announces the move, but a sighted person may not see the card arrive. Today the lane just grew. Options: leave it
  (AC-6.11 is met: "it lands in that lane"), or scroll the moved card into view in its new lane with `block: "nearest"` and, for a
  keyboard drop, focus it. Recommendation: the second, small and no change to what a lane shows; it is more than the ACs ask, so it
  waits for a decision.
- **G10. Observation, existing, not designed.** Clicking "Show older" unmounts the button (`!lists.olderDone`) and focus falls to the
  page. With a bounded board the button was always going to be where the person's eye is, so a keyboard user now notices it; moving
  focus to the Done lane's title or loading line would fix it. Outside D35's scope.
- **G11. Observation, existing.** A keyboard user Tabs through every card of the Open lane before reaching In progress. A bounded
  lane makes that no worse (it is the same number of tab stops, now scrolling), but nothing in D35 shortens it.

---

## Self-critique (one pass, `design.md` checklist)

- **Loading / empty / error states:** every surface has all three (S1 table, S2 to S6 refusals, S7 inherits the board's, S8
  `unknown`, S9 empties and read failure, S10 loading / empty / failed). Fixed in the pass: the Tickets-only filter had no
  behaviour while the desk read failed (now offered while unknown), and the form had no "desk loading" state.
- **Unjustified or duplicate NEW components:** none; the one addition to a shared file (`TicketBadge`) sits where the app's
  other domain badges are, and the shared `assignable` rule is extracted rather than copied.
- **Flow / AC mismatches:** each flow cites its ACs; AC-1.5's and AC-1.9's portal halves, AC-6.4, and the refusal-only ACs are
  listed as having no surface of their own. AC-1.10 and AC-1.11 are now flows (F9, F2 step 5, F3) and screen states (S1), not a
  gap; the only AC-1.10 UI on a fresh page is the absence or disabling of controls, and the stale-page refusal has its own path.
- **Accessibility as prose only:** the table gives the keyboard path, the focus target after each write whose trigger
  disappears, and the ARIA per screen. Fixed in the pass: a silent downgrade of a ticket to an internal task after a refused
  guest (now blocked until the person chooses).
- **Scope creep:** six additions no AC asks for are named in § Flows and kept because the ACs are unusable without them.
- **Pass for D32/D33 (this revision):** checked that every enabled/disabled/absent control of a closed project is stated once
  (S1 rows, D-9) and none is both; added the missing deactivated-and-closed state (no enabled action), the stale-page recovery
  and focus target, the Deactivate dialog's one-way sentence, and the focus fallback for the absent Remove trigger; fixed the stale
  "takes no new tickets" claim (no AC says it) and the `desk.errors.projectClosed` key now says it is for activation only.
- **Pass for D35 (this revision):** loading, empty, error and drag states of the board are each stated once (S11 table), with the
  empty and failed ones marked unchanged; the one library change is justified and the apps that must not change are named;
  the bound is a measured value on the 4 px grid, argued against the offered 32rem, with the focus ring's 4 px reach covered by an
  exact padding; the scroll box's tab-stop question (axe `scrollable-region-focusable`) is answered, not skipped; every AC-6.9 to
  AC-6.11 has a flow step and a QE check. Not found, so not claimed: the checks of the bound on a real long board (no project holds
  more than two tasks, so the scrolled states were checked on cloned cards in the DOM, and the QE check in S11 is the one that
  needs seeded data); a Safari and Windows classic-scrollbar look (open question Q2 below).
- **Open questions from D35 (for the caller, none decided here):** **Q1** is 34rem / 60vh acceptable given cards measure 90 to 133 px
  (about 5 plain cards in view, not 6 to 7)? **Q2** `scrollbar-gutter: stable` reserves about 15 px on every lane with a classic
  scrollbar (Windows, some Linux), narrowing cards from the 14rem minimum; drop it and cards rewrap when a scrollbar appears after
  "Load more". **Q3** gap G9 (scroll the moved card into view). **Q4** G8 (correct the AC's list of cards).
