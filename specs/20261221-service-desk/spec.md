---
id: 20261221
slug: service-desk
status: approved
rigor: production
created: 2026-12-21
approved: 2026-12-21
---

# Service desk — a project's client opens and follows tickets

Decision ledger: `ledger.md`

> **Origin.** A team meeting (CTRL + ALIGN) asked for a service desk per project; the idea was
> grilled on 2026-12-21 and every decision is in `ledger.md` (D = decided, A = assumed and
> strikeable, F = found in the repo, O = open). The service desk is **three specs sharing that
> ledger** (D22): **this one (S1)** — desks, guests, tickets and the webhook; **S2** — comments on
> project tasks and a ticket's emails to its guest; **S3** — the private link from a ticket to the
> internal tasks that resolve it. S2 and S3 build on this one. No calling application is named in
> these specs: any number of applications may use the webhook (A19).

## Problem

A project's client has no place to see whether a request they sent to wellD arrived and what
became of it. Requests come by email or phone, sit in one colleague's mailbox, and the client
must ask again to learn their state; the person who relays them for the client forgets them.
On wellD's side the requests live outside the project they concern, so nobody can show the
client the history of what they asked and how it ended. A desk that only sends emails did not
solve it before: clients want a place they can open at any time. Some applications wellD builds
for clients would also like their users to send a request without leaving the application.

## Domain language

- **service desk** (**desk**) — what a project gets when someone who manages it activates it: a
  list of client email addresses let in, a default assignee, and the project's tickets. At most
  one per project.
- **guest** — a person outside wellD, known only by an email address on a desk's list, who signs
  in to the desks that list them. A guest is never an Operai account (F4). One email is one guest,
  whatever the number of desks listing it (D7).
- **ticket** — a project task with the **external** mark: a request from a guest, or opened on a
  guest's behalf. It is a task in every respect (the project's board, the states open, in
  progress and done, one assignee) and the only kind of task a guest ever sees (D5). A task
  without the mark is an **internal task**.
- **ticket owner** — the guest who opened the ticket, or on whose behalf wellD or an application
  opened it (D13, D21).
- **portal** — the guest's pages: their desks, a desk's tickets, one ticket. Not Operai's own
  screens (A4).
- **default assignee** — the person on the project to whom a desk assigns every ticket a guest or
  an application opens (D18).
- **webhook key** — the secret an application presents to open tickets on one desk (D23).
- **former guest** — what a ticket shows as its owner once its guest has been erased (D30).

## User stories

### US-1 Activate a desk on a project
As someone who manages a project, I want to activate a service desk on it, so that the
project's client can send their requests there.

- AC-1.1 Given a project with a client company, neither closed nor cancelled, without a desk,
  when a holder of the manage-projects capability for the project's entity activates a desk and
  chooses a default assignee among the people on the project, then the project has an active
  desk with that default assignee (D8, D18).
- AC-1.2 When a desk is activated, the default assignee proposed is the project's project
  manager when it has one (D18).
- AC-1.3 Given a person without the manage-projects capability for the project's entity, when
  they activate, deactivate or reactivate a desk, change its list or its default assignee, or
  generate, rotate or revoke its webhook key, then the action is refused and nothing changes (D8).
- AC-1.4 Given an internal project (no client company), then no desk can be activated on it (A7).
- AC-1.5 Given an active desk, when a manager changes its default assignee to someone on the
  project, then tickets opened afterwards go to the new one and tickets already open keep their
  assignee.
- AC-1.6 Given the default assignee is no longer on the project, then the desk keeps them as its
  default assignee and the desk page says they are no longer on the project, until a manager
  picks another (A16).
- AC-1.7 Given an active desk, when a manager deactivates it, then each of its guests is refused
  on that desk from their next request on (A5, A9).
- AC-1.8 Given a deactivated desk, then its tickets stay on the project, unchanged (A9).
- AC-1.9 Given a deactivated desk, when a manager reactivates it, then the same list applies
  again and its guests can sign in to it again (A9).

### US-2 The desk's list of guests
As someone who manages a project, I want to choose which client email addresses may enter its
desk, so that only the client's own people see its tickets.

- AC-2.1 A manager adds an entry to a desk's list with an email address and, optionally, a name
  (A8).
- AC-2.2 Given an address of a domain whose people sign in to Operai itself (today welld.ch and
  welld.it), when a manager adds it, then it is refused (A3).
- AC-2.3 Given an address already on the same desk's list, compared ignoring case, when a manager
  adds it again, then it is refused.
- AC-2.4 Given an address is added to the list of an active desk, then that address receives an
  email that names the desk and says how to sign in (D9).
- AC-2.5 Given a manager removes an entry, then that guest is refused on that desk from their next
  request on (A5).
- AC-2.6 Given a guest removed from one desk's list who is still on another desk's list, then
  their access to the other desk is unchanged (D7).
- AC-2.7 Given a guest removed from a list, then the tickets they own stay on the project,
  unchanged (A6).
- AC-2.8 Given a removed address is added back to the same list, then the guest sees the tickets
  they own again (A6).
- AC-2.9 Wherever wellD sees a guest (a list entry, a ticket's owner), it shows the entry's name,
  or the email address when there is no name (A8).

### US-3 Guest sign-in
As a guest, I want to sign in with my email address and a code sent to it, so that I reach my
desks without an account or a password.

- AC-3.1 Given an email address on the list of at least one active desk, when a code is asked for
  that address, then a code is sent to it (D6).
- AC-3.2 Given an email address on no active desk's list, when a code is asked for it, then no
  email is sent and the answer is identical to AC-3.1's (A21).
- AC-3.3 A code signs in once: given a code already used, when it is entered again, then sign-in
  is refused (A22).
- AC-3.4 Given a code older than its validity window, when it is entered, then sign-in is refused
  (A22).
- AC-3.5 Given a wrong code entered more times than the allowed attempts, then that code stops
  working and a new one must be asked (A22).
- AC-3.6 A guest session lasts 24 hours from sign-in; given a session older than that, then the
  guest's next request is refused and they must sign in again with a new code (D6).
- AC-3.7 Given a signed-in guest who signs out, then their session ends at once.
- AC-3.8 Given an email address on the lists of several active desks, when the guest signs in,
  then they see every one of those desks and move between them without signing in again (D1, D7).
- AC-3.9 Given a guest's last desk is removed or deactivated during their session, then their
  next request is refused with a page saying they no longer have access to any desk (A5).
- AC-3.10 Signing in as a guest creates no Operai account and opens none of Operai's own screens
  (F4, A4).

### US-4 The guest sees their desk
As a guest, I want to see every ticket of my desk and its state, so that I know what my
organisation asked and what became of it.

- AC-4.1 Given a guest on a desk, then they see every ticket of that desk — whoever opened it:
  themselves, another guest, wellD or an application — each with its title, its state (open, in
  progress or done) and when it was opened (D10).
- AC-4.2 The guest can list a desk's tickets that are not done (open or in progress) and,
  separately, those that are done.
- AC-4.3 A ticket shows the guest its title, description, attachments, state, owner (name, else
  email address) and the date it was opened (A23).
- AC-4.4 A guest never sees an internal task, nor a ticket's assignee, participants, due date,
  blockers or hours (D4, D10, A23).
- AC-4.5 Given a ticket of a desk the guest is not on, when the guest asks for it, then the answer
  is identical to the answer for a ticket that does not exist.

### US-5 A guest opens and edits a ticket
As a guest, I want to open a ticket and correct it until wellD starts on it, so that my request
says what I need.

- AC-5.1 Given a guest on an active desk of a project neither closed nor cancelled, when they
  submit a title, optionally with a description (text with images, such as a screenshot) and
  attachments, then a ticket is created on the project, owned by that guest, in the state open
  (D5, A10).
- AC-5.2 Given a ticket submitted without a title, then it is refused and nothing is created
  (A10).
- AC-5.3 A guest sets nothing else on a ticket: no assignee, due date, participants or blockers
  (A10).
- AC-5.4 Given a ticket opened by a guest, then it is assigned to the desk's default assignee, who
  is notified as for any project task assigned to them (D18).
- AC-5.5 Given an open ticket the guest owns, when they change its title, description or
  attachments, then the change is saved (D11).
- AC-5.6 Given a ticket in progress or done, when its owner tries to change it, then it is refused
  and nothing changes (D11).
- AC-5.7 Given a ticket another guest owns, when a guest tries to change it, then it is refused and
  nothing changes (D10).
- AC-5.8 A guest never changes a ticket's state (D11).
- AC-5.9 Given the desk's project is closed or cancelled, then its guests still read the desk and
  its tickets (A7).
- AC-5.10 Given the desk's project is closed or cancelled, when a guest opens or changes a ticket,
  then it is refused and nothing changes (A7).

### US-6 Tickets among the project's tasks
As someone working on a project, I want client tickets among the project's tasks and marked as
tickets, so that they are handled like the rest of the project's work.

- AC-6.1 A ticket appears on the project's task board and in its assignee's My tasks like any
  project task, marked as a ticket (D5, A13).
- AC-6.2 The project's task board can be narrowed to tickets only (A13).
- AC-6.3 A ticket shows wellD its owner (AC-2.9).
- AC-6.4 Who may read, edit, reassign, start, stop, mark done, reopen or delete a ticket on wellD's
  side is exactly who may do so for any project task (specs/20261110-activities US-3, US-10) (D5).
- AC-6.5 Given a person who may create tasks on the project, when they open a ticket and choose a
  guest on the desk's list as its owner, then that guest owns the ticket and sees it in the portal
  (D13).
- AC-6.6 A task is marked external when it is created and the mark never changes: no internal task
  becomes a ticket and no ticket becomes internal (D13).
- AC-6.7 Given wellD changes a ticket's state, then the guest sees the new state the next time the
  desk or the ticket is loaded (D5).
- AC-6.8 Given wellD deletes a ticket, then no guest sees it any more.

### US-7 An application opens tickets on a desk
As someone who manages a project, I want an application the client uses to open tickets on the
project's desk for its users, so that they can report a problem without leaving the application.

- AC-7.1 A manager generates the desk's webhook key; the key is shown once, when it is generated,
  and never again (D23).
- AC-7.2 Given a request with the desk's valid key that names an email address on the desk's list
  and a title, optionally with a description and attachments, then a ticket is created on that
  desk, owned by that guest, and assigned as in AC-5.4 (D21, A19).
- AC-7.3 Given a request naming an email address not on the desk's list, then it is refused and
  nothing is created (D21).
- AC-7.4 Given a request with a missing, wrong or revoked key, then it is refused with one identical
  answer for the three cases and nothing is created (A20).
- AC-7.5 A key opens tickets on its own desk only; it reads, lists and changes nothing (D23).
- AC-7.6 Given the desk is deactivated, or its project closed or cancelled, then a request is
  refused and nothing is created (A7, A9).
- AC-7.7 Given a desk's webhook requests exceed the per-desk limit, then the requests beyond it are
  refused and nothing is created for them (A20).
- AC-7.8 Outside a rotation, a desk has exactly one valid key, whatever the number of applications
  calling it (D24).
- AC-7.9 When a manager rotates the key, then a new key is shown once and the previous key keeps
  working for 24 hours (D25).
- AC-7.10 Given a rotation less than 24 hours old, then the desk page shows until when the previous
  key works (D25).
- AC-7.11 Given 24 hours have passed since a rotation, then the previous key is refused (D25).
- AC-7.12 When a manager revokes the key, then the current key and any key still within its 24 hours
  are refused at once (D25).

### US-8 Language
As a guest or a colleague, I want the desk in my language, so that I read it as the rest of
Operai.

- AC-8.1 Every portal page and every new Operai screen of this spec exists in English and Italian
  (A1).
- AC-8.2 Every email to a guest carries its text in Italian and in English (A24).

### US-9 Erasing a guest
As an administrator, I want to erase a guest who asks for it, so that their email address and
name are no longer kept by Operai.

- AC-9.1 Given a guest, when an administrator erases them, then their email address and name no
  longer appear on any desk's list (D30).
- AC-9.2 Given an erased guest's tickets, then they stay on their projects, each showing "Former
  guest" as its owner, to wellD and to the desk's guests (D30).
- AC-9.3 Given an erased guest with an open session, then their next request is refused (D30); asking
  a code for their address then behaves as for any address on no list (AC-3.2).
- AC-9.4 Given an erased address added back to a list, then it is a new guest who does not see the
  tickets of the erased guest (D30).
- AC-9.5 An erasure is final: nothing restores the erased email address or name (D30).
- AC-9.6 Given a person who is not an administrator, when they erase a guest, then it is refused and
  nothing changes (D30).
- AC-9.7 Given Operai cannot remove every reference to the guest's email address and name, then the
  erasure is refused and the guest is unchanged (A25).
- AC-9.8 Erasing a guest leaves a ticket's title, description and attachments as written (A25).

## Non-goals

- **Comments on tickets and a ticket's emails to its owner** (replies, internal notes, an email on
  each wellD reply and each state change, the assignee told of a guest's reply or edit): **S2**
  (D2, D14–D17, D19, D26–D28, A14). In S1 a guest receives only the access email (AC-2.4) and sign-in
  codes; state changes are seen in the portal.
- **The private link from a ticket to internal tasks**: **S3** (D20).
- **Priority** on tickets and **measuring take-in-charge times** against a project's SLA: later
  specs (D4, D12). Tickets opened before then carry no priority.
- **One board across several desks**: a later spec (D4).
- **Turning an internal task into a ticket** or a ticket into an internal task (D13).
- **A key per application**, or recording which application opened a ticket (D24).
- **The calling application's side**: its configuration, an "open a ticket" button, capturing the
  screenshot (A19).
- **Guests moving tickets**: starting, closing or reopening one (D11).
- **A desk on an internal project** (A7), and **CRM pre-sales tasks** as tickets: a desk is a
  project's.
- **Guest passwords or sign-in through Google or GitHub**: a guest signs in only with an emailed
  code (D6).
- **In-app notifications for guests**: a guest has no Operai inbox.
- **Erasing what a guest wrote**: an erasure removes the guest's identity, not the text or files of
  their tickets (A25).
- **Removing a guest from every list** is not an erasure: the guest is kept, and so is their
  ownership of tickets (A6, D30).

## Assumptions (from the ledger — strike any that is wrong)

A3–A10, A13, A16, A19–A25 as written in `ledger.md`. A21–A25 were added while writing this spec,
not asked:

- A21 Asking a code for an unlisted address looks exactly like asking one for a listed address
  (no email is sent), so the sign-in page never tells who is on a list.
- A22 A code is valid for 10 minutes, works once, and stops working after 5 wrong attempts.
- A23 The ticket owner's name (or email address) is shown to every guest of the desk, since every
  guest reads every ticket (D10).
- A24 Emails to guests are bilingual (Italian and English) because a guest's language is unknown
  before they first sign in.
- A25 An erasure removes the guest's identity, not what they wrote, and is refused when not every
  reference can be removed (activities AC-8.4 posture).

## Constraints

Technical decisions taken by the user, recorded verbatim in substance:

- A ticket is a project task with an external mark, in the same place as every project task, not a
  new kind of record (D5).
- Operai keeps only a hash of a webhook key (D23).
- The guest (a person outside wellD's domains) and the webhook key (an application) are new kinds of
  principal: each needs an ADR at plan time. The key's wire format (a bearer secret, or a signed
  request with a timestamp) is decided in the plan (F4, D23).
- No calling application is named in the specs (user, 2026-12-21).

## Open questions

- None. (O1, a guest's personal data on removal or erasure, was answered by D30: US-9.)
