---
spec: 20261221
status: draft
---

# Design: Service desk portal

Two surfaces: **P** (`desk-portal/`, new, for people outside wellD, often on a phone) and **W**
(`projects-ui/`, additions to the base design's Desk card and ticket drawer). "Base design" is
`../20261221-service-desk/design.md`. `G1`–`G14` are the gaps at the end; where one is open, the
design states what is built without it.

The portal keeps `@operai/ui` tokens, type and components, follows the system's light or dark
preference (no theme toggle) and carries no Operai chrome and no link into Operai (AC-3.10).

## Flows

### US-3 Sign-in (P)

1. **Entry** any portal address without a session, or `/sign-in` (the access email links to the
   portal root). The wanted path is kept as `next` (accepted only if it starts with a single `/`).
2. **Email step** (S1): type the address, **Send code**. Every address gets the same answer and the
   same next screen (AC-3.1, AC-3.2). The address never goes in the URL or in web storage.
3. **Code step** (S2): type or paste the 8 digits, **Sign in**. Success: `next`, else the first desk
   by name. Every failure is one message (AC-3.3, 3.4, 3.5); **Send a new code** is beside it.
4. **Reload or evicted tab** (a phone user switching to the mail app): S1 offers **I already have a
   code**, which opens S2 with an editable address field. Without it the guest would ask again and
   end the code they just received.
5. **Already signed in** and opening `/sign-in`: go to `next` or the first desk.
6. **Session ends** (AC-3.6): on a reading screen, go to S1 with "Your session has ended" and `next`
   set. On New or Edit with typed content, stay: a dialog (S8) signs in again over the form, and
   nothing typed or chosen is lost.
7. **Sign out** (AC-3.7): header button. Success: clear everything held in memory, S1 with "You have
   signed out". Failure: stay, say the guest is **still signed in** (the cookie cannot be cleared by
   the page), offer retry. A page restored by the browser's Back cache re-checks `/me` first.
8. **No desk left** (AC-3.9, AC-1.7, AC-2.5): `/me` answers `no_desk`: S3. A desk route answering
   `desk_not_found` first re-reads `/me`: no desk at all gives S3; other desks left gives "This desk
   is not available" with **Go to your desks** (AC-2.6).

### US-4, US-6 Reading a desk (P)

1. `/` goes to the first desk. With two or more desks the header's desk menu switches (AC-3.8).
2. S4 lists **Not done** (open and in progress) or **Done** (AC-4.2), each row with title, state and
   date (AC-4.1).
3. A row opens S5 (AC-4.3). **Back to tickets** returns to the tab it came from.
4. Every entry to S4 or S5 reads again; no earlier state is shown as current (AC-6.7).
5. A ticket that is deleted, unknown or another desk's gives one identical panel (AC-4.5, AC-6.8).

### US-5 Opening and editing a ticket (P)

**New** (S4, **New ticket**, S6): title, description with screenshots, attachments, **Send ticket**.

- Title empty: field error, focus moves to it, nothing is sent (AC-5.2). There is no other field
  (AC-5.3, AC-5.8).
- Accepted: the files upload one by one ("Uploading 2 of 3"), then S5 opens with "Ticket sent".
- Ticket created but a file fails: S5 opens with a persistent warning naming the files, and **Try
  again** while the upload is still valid. The files are held in memory only.
- Refused (project closed, desk unavailable, service unavailable): the form stays with its content.
- No answer (network lost after sending): the ticket may exist. Say so and link to the list in a
  new browser tab, so the form is kept (G4).

**Edit** (S5, **Edit**, shown only when `editable`; S7):

1. **Save** first reads the ticket again. No longer editable: refuse before anything is written
   (AC-5.6, AC-5.10). Title, description or files differ from what was opened: confirm "Save
   anyway" (G6).
2. Then removals and uploads, then `PATCH` with **only the fields the guest changed**.
3. Success: read view with "Changes saved". Partial: the message lists what was and was not saved.
4. A ticket someone else owns has no Edit (AC-5.7).

**Closed or cancelled project** (AC-5.9, 5.10): reading is unchanged. With G2 resolved, S4 shows a
note and no **New ticket**. Without it, the first refusal shows the note, is remembered for that
desk until reload, and the typed content stays.

**Leaving with unsaved content** (link, Back, desk menu, sign out): confirm "Discard your changes?".
Closing the tab uses the browser's own prompt.

### US-8 Language (P, W)

P starts from the browser's language (`resolveLocale`: Italian or else English). The header button
switches in place: no reload, typed text and chosen files are kept, `<html lang>` and the stored
choice are updated. W follows the suite as today.

### US-2 A guest from the CRM, and the access email (W)

1. Desk card, **Add guest**: the dialog reads the client's contacts when it opens (AC-2.10).
2. Choosing one reads it and fills name and address, both editable (AC-2.11). No address: name
   filled, address **emptied**, the field says the CRM holds none.
3. No contacts or a failed read: one line, typed fields work (AC-2.12).
4. **Add guest**: the dialog closes, the card says whether the access email left (AC-2.4).
5. Refusals keep the dialog open, as in the base design.

### US-1/US-2 Remove on a closed project (W)

A closed or cancelled project keeps **Remove** (base AC-1.10, D39). Add, reactivate and change of
assignee stay absent. The confirmation says the removal cannot be undone while the project stays
closed.

### Ticket drawer (W)

A ticket shows that the desk's guests can read it, marks files a guest uploaded, and its delete
confirmation says guests lose it too.

## Screens & states

### Portal frame (all of P)

- **Header** (`banner`): product name "Service desk" (G10); the desk menu (only with two or more
  desks; with one, the h1 names it); signed-in address; language button; **Sign out**.
  Signed out: product name and language button only.
- **Main**: one `<main>`, `ToolLayout width="narrow"` (40rem) on every screen, so the width never
  jumps. h1 is the desk name on desk screens, otherwise the screen's name.
- **Starting** (`/me` pending): `SkeletonRows`. **`/me` failed** (network, 5xx): warning `Banner`
  with **Try again**. It never redirects to sign-in, which would read as being signed out.
- **Unknown address**: `StatePanel` "Page not found", **Go to your desks**.
- **Tab titles** hold no personal data and no ticket text: "Sign in · Service desk", "Tickets ·
  Service desk", "Ticket · Service desk".

**Narrow widths (360 px, and 320 px reflow without sideways scroll):** header wraps to two rows
(name and desk menu; address, language, sign out), the address truncates with its full text in
`title` and in the accessible text; tabs use `TabNav wrap`; page and form primary buttons are full
width below 30rem, Primary above Cancel; long titles, addresses and file names wrap
(`overflow-wrap: anywhere`); dialogs use `scrollBody`; zoom is never disabled.

### S1 Sign-in, email step

h1 "Sign in"; one line saying what happens; `Field` **Email address** (`type=email`,
`autocomplete=email`, required); **Send code** (primary, busy "Sending…"); text button **I already
have a code**.

| State | Shows |
|---|---|
| Invalid address (client check, or `validation_failed`) | field error, focus on the field |
| Any accepted request | S2 (always identical) |
| Network or 5xx | danger `Banner`, address kept, the button retries |
| `desk_unconfigured` | warning `Banner` "Sign-in is not available right now" |
| Arrived from a lost session or sign-out | info line above the form |

### S2 Sign-in, code step

"If **{address}** has access to a service desk, we have sent it a code. It is valid for 10 minutes."
`Field` **Code** (`inputmode=numeric`, `autocomplete=one-time-code`, spaces and dashes stripped on
paste; hint "8 digits. Only the newest code works; after 5 wrong tries it stops working.");
**Sign in** (primary, busy "Signing in…"); **Send a new code**; **Use another address**. No
auto-submit.

| State | Shows |
|---|---|
| Not 8 digits | field error, nothing sent (no attempt spent) |
| `sign_in_failed` | one form error; code field selected; nothing says which cause |
| `too_many_requests` | error with minutes from `Retry-After`, else "in a few minutes" (G5); the button stays enabled, no countdown |
| New code asked | status "If this address has access, a new code is on its way. Use the newest one you received. If nothing arrives, wait 10 minutes before asking again." The same text whether or not a limit silently applied |
| Verified but `/me` answers 401 | danger `Banner` "Your browser did not keep you signed in. Allow cookies for this site and try again." (no redirect loop) |
| Network or 5xx | danger `Banner`, both fields kept |

### S3 No access to any desk

`StatePanel`, heading focused: "You no longer have access to any desk" and "If you expected access,
ask the person you work with at wellD." Header keeps the address, language and **Sign out**. No
ticket data from before remains on screen.

### S4 Desk tickets (`/d/$deskId?state=open|done`)

- h1 desk name; `PageHeader` h2 "Tickets" with **New ticket** (primary).
- `TabNav` **Not done** (default) and **Done**: links, `aria-current`.
- `ListRows`, each row a link: title; `StatusBadge` (open `pending` "Open", in progress
  `IN_PROGRESS_MEANING` as projects-ui "In progress", done `settled` "Done"); meta "Opened
  {dd.mm.yyyy} by {owner}". Owner: "you" when the owner's address is the signed-in one, else name,
  else address, else "Former guest".
- `LoadMore` at the end.

| State | Shows |
|---|---|
| Loading | `SkeletonRows` + hidden live "Loading tickets" |
| Empty, Not done | `StatePanel` "No tickets waiting" + "Tickets that are open or in progress appear here." **New ticket** remains |
| Empty, Done | `StatePanel` "No done tickets yet" |
| Failed | warning `Banner`, **Try again** |
| Load more failed | `LoadMore` error; loaded rows stay |
| Takes no new tickets (G2) | info `Banner` "This desk no longer takes new tickets or changes. You can still read everything." No **New ticket** |
| `desk_not_found` | flow US-3 step 8 |
| `desk_unconfigured` | warning `Banner` "Tickets cannot be shown right now" + **Try again** |

### S5 One ticket (`/d/$deskId/t/$ticketId`)

- Back link "Back to tickets"; h2 title; `StatusBadge`; **Edit** (secondary) when `editable`.
- `FactList`: **Opened by** (as in S4), **Opened on**. Nothing else (AC-4.4).
- **Description**: read-only rich text (`RichTextView`, images included). **Attachments**:
  `AttachmentList`, download only.
- When there is no Edit, one `text-soft` line says why:

| Condition | Line |
|---|---|
| mine, in progress | "wellD has started on this ticket, so it can no longer be changed." |
| mine, done | "This ticket is done and can no longer be changed." |
| mine, open, not editable | "This desk no longer takes changes." |
| not mine, open | "Only the person who opened a ticket can change it." |

| State | Shows |
|---|---|
| Loading | `SkeletonRows` |
| `ticket_not_found` | `StatePanel` "This ticket is not available", back link. Same for deleted, unknown, another desk's |
| Failed | warning `Banner`, **Try again** |
| No description / no attachments | "No description" / section left out |
| Image cannot be loaded | the library's "Image unavailable" tile |
| Download failed or `storage_unavailable` | danger `Banner` under the list naming the file; text stays readable |
| After create, files missing | warning `Banner`, persistent: "Your ticket was sent, but these files were not uploaded: {names}." **Try again**; once expired: "Add them again with Edit" or, if no longer editable, "They can no longer be added." |
| Uploading after create | status "Uploading {n} of {total}. Keep this page open." |

Download: the address is asked on click and opened **in the same tab** (`location.assign`; the
response is an attachment). Opening a window after the wait is blocked by phone browsers.

### S6 New ticket (`/d/$deskId/new`)

h2 "New ticket". `Field` **Title** (required, max 200). `RichTextFilesField` **Description**, hint
"Add screenshots with the image button or by pasting them. Up to 10 files: images up to 10 MiB,
other files (PDF, Word, Excel, PowerPoint, text, CSV) up to 20 MiB." Line: "Everyone with access to
this desk can read your ticket." (D10, A23). **Send ticket** (primary), **Cancel**.

The portal chooses each file's UUID and writes it into the description's image nodes before the
create request (the library's `local:` ids never leave the browser).

Opened by address on a desk that takes no new tickets (G2): the form is replaced by S4's info
`Banner` and the back link.

| State | Shows |
|---|---|
| File of a wrong type or size, or an 11th file | refused at once, message names the file, nothing else lost |
| Title empty | field error + focus |
| Description too long (client check, 413 or `validation_failed`) | field error on Description |
| Sending | fields read-only, button busy "Sending…", one request only |
| `project_not_open` | warning `Banner` "This desk no longer takes new tickets. Your text is still here so you can copy it." **Send ticket** `aria-disabled` with that reason |
| `desk_not_found` | same pattern, "You no longer have access to this desk" |
| `desk_unconfigured` | warning `Banner` "Tickets cannot be opened right now. Try again later." |
| No answer / 5xx | danger `Banner` "We could not confirm that your ticket was sent. Check the ticket list before sending it again." + link to the list (new browser tab) |
| 401 | S8 |

### S7 Edit ticket (same route, edit mode)

Same fields and limits, prefilled; 20 files per ticket. **Save changes** (primary), **Cancel**.
Stored files offer **Remove** only when a guest uploaded them (G3); a colleague's file is listed
without it and its image in the text may be taken out of the text but is not deleted. Removal is
applied on Save, not at once.

| State | Shows |
|---|---|
| Nothing changed | Save returns to the read view, no request |
| Ticket changed meanwhile | `ConfirmDialog` "This ticket was changed while you were editing. Saving replaces the parts you changed." **Save anyway** / **Keep editing** |
| `ticket_not_open`, `project_not_open`, `ticket_not_found`, `owner_only` | persistent warning with the reason, typed content kept, **Save** `aria-disabled`, button **Show the ticket** |
| Some files failed | read view + warning naming what was not uploaded or not removed |
| `not_uploader` (without G3) | "{name} was added by wellD and cannot be removed." |
| `storage_unavailable` | danger `Banner` "Files cannot be saved right now"; text-only changes can still be saved after undoing file changes |
| Network or 5xx | danger `Banner`, form kept, Save retries |
| 401 | S8 |

### S8 Sign in again (dialog over S6 or S7)

`Dialog` "Your session has ended": the S2 form for **the same address, read-only** (another person's
session must never send this content), starting with **Send code**. Success: dialog closes, focus
returns to the submit button, the guest presses it again. Closing the dialog keeps the form with a
`Banner` "You are signed out" and a **Sign in** button. It is mounted beside the ticket form, never
inside it (ADR 20261118).

### W1 Add-guest dialog (base S4, extended)

Field order: **CRM contact** (optional), **Email address**, **Name**. `Combobox` over the contacts
read on open, filtered in the browser by name and job title; an option shows name and job title,
never an address. The list opens on typing or arrow keys. Hint: "Optional. Fills the address and
name below; you can change them." Contacts stay in the component's memory and are dropped on close.

| State | Shows |
|---|---|
| Loading contacts | hint "Loading the client's contacts…"; field disabled; typed fields usable |
| None | field replaced by "The CRM has no contacts for this client." |
| Read failed (`crm_unavailable`, network) | "The CRM contacts could not be read. Type the address instead." + **Try again** |
| `truncated` | hint adds "Only the first 500 contacts are listed. For others, type the address." |
| No match | "No contact matches" |
| Reading the chosen contact | hint "Reading the contact…"; submit `aria-busy`; only the latest choice applies |
| Contact without address | name filled, address emptied, address hint "The CRM holds no address for this contact." |
| `contact_not_found` | "This contact is no longer in the CRM." and the list is read again |
| `desk_inactive`, `project_not_open`, `forbidden`, `out_of_scope` | the base design's dialog refusal (`useDeskWrite`) |
| `too_many_requests` on add | form error with the wait |
| Adding | busy "Adding…" (up to about 5 s while the email is sent) |

Clearing the combobox leaves the two fields as they are. Choosing another contact replaces both.

### W2 Desk card after Add

| `accessEmail` | Card |
|---|---|
| `sent` | base `Saved` message: "Guest added. Access email sent." |
| `failed` | warning `Banner`, stays until dismissed, replaced by a later add, or that guest is removed: "{label} was added, but the access email could not be sent. Remove and add them again to retry." |
| `skipped` | same `Banner`: "{label} was added. No access email was sent: email is not set up." |

### W3 Desk card on a closed or cancelled project

**Remove** stays on each row for a manager; **Add guest** absent. `RemoveGuestDialog` uses the
closed body. After removal, focus goes to the next row's Remove, else the previous one, else the
Guests heading (there is no Add button to receive it). Loading, empty, failed and reader states are
the base design's.

### W4 Ticket drawer and task form

- Under the header of a ticket: `Icon info` + "The desk's guests see this ticket's title,
  description and files." The same sentence is the description's hint in the ticket's **Edit** form,
  where a colleague could write something internal (addition beyond the plan).
- No author: the owner row (base S8) already answers who opened it; no author row is added, and no
  code may read `author.id` without a null check.
- A file with `uploadedByGuest` shows "From a guest" after its size (G7). The guest is not named
  again here.
- Delete confirmation of a ticket adds "The desk's guests will no longer see it." (AC-6.8).
- Loading, empty and error states of the drawer are unchanged.

## Component inventory

Library in use: **@operai/ui** 0.13.0 (`operai-ui/`, AGENTS.md), Tailwind 4 token utilities.
desk-portal bundles it itself (`link:`), with the `./rich-text` entry.

| Element | Component |
|---|---|
| Page column, h1 | reuse `ToolLayout` `width="narrow"` |
| Screen heading, back link, actions | reuse `PageHeader` |
| Not done / Done | reuse `TabNav` with `wrap` |
| Ticket list, pagination | reuse `ListRows`, `LoadMore` |
| State badge | reuse `StatusBadge` |
| Ticket facts | reuse `FactList` |
| Desk menu | reuse `Menu` (link items, `aria-current`) |
| Fields, errors, focus | reuse `Field`, `focusFirstInvalid` |
| Buttons | reuse `Button` |
| Title, description, files | reuse `RichTextFilesField`, `useDeferredFiles`, `commitDeferredFiles` (edit), `RichTextView`, `AttachmentList` |
| Confirms, re-sign-in | reuse `ConfirmDialog`, `Dialog` |
| Loading, empty, error | reuse `SkeletonRows`, `VisuallyHidden`, `StatePanel`, `Banner`, `Spinner` |
| Dates, locale | reuse `formatDate`, `resolveLocale`, `catalogGaps` |
| Portal header + `<main>` + skip link | **NEW** `desk-portal` `PortalFrame`: every existing frame belongs to the shell and is Operai chrome (AC-3.10) |
| Email and code steps | **NEW** `desk-portal` `SignInSteps`: no sign-in component in the library (Operai's is server-rendered by `auth`); used by S1/S2 and S8 |
| New and edit form | **NEW** `desk-portal` `TicketForm`: composition of the library fields, one form for S6 and S7 |
| Switching language in place | **NEW** `desk-portal` strings context: `selectStrings` resolves once at load and a reload would lose typed text |
| CRM contact field | reuse `Combobox`, wrapped as `projects-ui` `GuestContactField`. Not `ReferentPicker`'s native select: up to 500 entries need typing to find |
| Access-email result, closed-project Remove | reuse `Banner`, `Saved`, `DeskGuests`, `ConfirmDialog` (`projects-ui/src/components/`) |
| Drawer note | reuse `Icon` + text in `TaskDrawer.tsx` |
| "From a guest" | **extend** `AttachmentItem` with an optional `note` string (G7) |

## Copy

`en` and `it: typeof en` in `desk-portal/src/strings/` and `projects-ui/src/strings/`; parity and
hardcoded-copy tests in both apps (AC-8.1). The library's editor and attachment labels are passed
from these catalogs. Errors are held as codes, so a language switch retranslates what is on screen.

### Portal

| English | Italiano |
|---|---|
| Service desk | Service desk |
| Skip to content | Vai al contenuto |
| Italiano (the button, shown in English) | English (the button, shown in Italian) |
| Sign out / Signing out… | Esci / Uscita… |
| Change desk, current: {name} | Cambia desk, attuale: {name} |
| Sign in | Accedi |
| Enter your email address. We send you a code to sign in; there is no password. | Inserisci il tuo indirizzo email. Ti mandiamo un codice per accedere; non c'è una password. |
| Email address | Indirizzo email |
| Enter a valid email address. | Inserisci un indirizzo email valido. |
| Send code / Sending… | Invia il codice / Invio… |
| I already have a code | Ho già un codice |
| If {email} has access to a service desk, we have sent it a code. It is valid for 10 minutes. | Se {email} ha accesso a un service desk, le abbiamo mandato un codice. È valido per 10 minuti. |
| Code | Codice |
| 8 digits. Only the newest code works; after 5 wrong tries it stops working. | 8 cifre. Vale solo il codice più recente; dopo 5 tentativi errati smette di funzionare. |
| Enter the 8 digits of the code. | Inserisci le 8 cifre del codice. |
| Signing in… | Accesso… |
| That code did not work. It may be wrong, already used or expired. Ask for a new code. | Il codice non ha funzionato. Può essere errato, già usato o scaduto. Chiedine uno nuovo. |
| Too many tries. Try again in {n} minutes. / in a few minutes. | Troppi tentativi. Riprova tra {n} minuti. / tra qualche minuto. |
| Send a new code | Invia un nuovo codice |
| If this address has access, a new code is on its way. Use the newest one you received. If nothing arrives, wait 10 minutes before asking again. | Se questo indirizzo ha accesso, un nuovo codice è in arrivo. Usa il più recente ricevuto. Se non arriva nulla, aspetta 10 minuti prima di richiederlo. |
| Use another address | Usa un altro indirizzo |
| Sign-in is not available right now. | L'accesso non è disponibile in questo momento. |
| Your browser did not keep you signed in. Allow cookies for this site and try again. | Il browser non ha mantenuto l'accesso. Consenti i cookie per questo sito e riprova. |
| Your session has ended. Sign in again. | La sessione è terminata. Accedi di nuovo. |
| You have signed out. | Sei uscito. |
| You are still signed in: signing out failed. Try again. | Sei ancora connesso: l'uscita non è riuscita. Riprova. |
| You are signed out. / Sign in | La sessione non è più attiva. / Accedi |
| You no longer have access to any desk | Non hai più accesso ad alcun desk |
| If you expected access, ask the person you work with at wellD. | Se ti aspettavi di averlo, chiedi alla persona di wellD con cui lavori. |
| This desk is not available / Go to your desks | Questo desk non è disponibile / Vai ai tuoi desk |
| Page not found | Pagina non trovata |
| Tickets / Not done / Done | Ticket / Da completare / Completati |
| New ticket | Nuovo ticket |
| Open / In progress / Done (state) | Aperto / In corso / Completato |
| Opened {date} by {owner} (list row) | Aperto il {date} da {owner} |
| you / Former guest | te / Ex ospite |
| Loading tickets | Caricamento dei ticket |
| Load more | Carica altri |
| No tickets waiting / Tickets that are open or in progress appear here. | Nessun ticket in attesa / Qui compaiono i ticket aperti o in corso. |
| No done tickets yet | Ancora nessun ticket completato |
| Something could not be loaded. / Try again | Non è stato possibile caricare. / Riprova |
| Tickets cannot be shown right now. | Non è possibile mostrare i ticket in questo momento. |
| This desk no longer takes new tickets or changes. You can still read everything. | Questo desk non accetta più nuovi ticket né modifiche. Puoi ancora leggere tutto. |
| Back to tickets | Torna ai ticket |
| Opened by / Opened on | Aperto da / Aperto il |
| Description / No description / Attachments | Descrizione / Nessuna descrizione / Allegati |
| This ticket is not available | Questo ticket non è disponibile |
| wellD has started on this ticket, so it can no longer be changed. | wellD ha iniziato a lavorare su questo ticket, quindi non si può più modificare. |
| This ticket is done and can no longer be changed. | Questo ticket è completato e non si può più modificare. |
| This desk no longer takes changes. | Questo desk non accetta più modifiche. |
| Only the person who opened a ticket can change it. | Solo chi ha aperto un ticket può modificarlo. |
| {name} could not be downloaded. | Non è stato possibile scaricare {name}. |
| Title / Enter a title. | Titolo / Inserisci un titolo. |
| Add screenshots with the image button or by pasting them. Up to 10 files: images up to 10 MiB, other files (PDF, Word, Excel, PowerPoint, text, CSV) up to 20 MiB. | Aggiungi schermate con il pulsante immagine o incollandole. Fino a 10 file: immagini fino a 10 MiB, altri file (PDF, Word, Excel, PowerPoint, testo, CSV) fino a 20 MiB. |
| Up to {n} files per ticket. (10 on New, 20 on Edit) | Fino a {n} file per ticket. |
| {name} is not a supported type. / {name} is too large. | {name} non è di un tipo supportato. / {name} è troppo grande. |
| The description is too long. | La descrizione è troppo lunga. |
| Everyone with access to this desk can read your ticket. | Chiunque abbia accesso a questo desk può leggere il tuo ticket. |
| Send ticket / Sending… / Cancel | Invia il ticket / Invio… / Annulla |
| Ticket sent. | Ticket inviato. |
| Uploading {n} of {total}. Keep this page open. | Caricamento {n} di {total}. Tieni aperta questa pagina. |
| Your ticket was sent, but these files were not uploaded: {names}. | Il ticket è stato inviato, ma questi file non sono stati caricati: {names}. |
| Add them again with Edit. / They can no longer be added. | Aggiungili di nuovo con Modifica. / Non si possono più aggiungere. |
| Tickets cannot be opened right now. Try again later. | Al momento non è possibile aprire ticket. Riprova più tardi. |
| This desk no longer takes new tickets. Your text is still here so you can copy it. | Questo desk non accetta più nuovi ticket. Il testo è ancora qui e puoi copiarlo. |
| You no longer have access to this desk. | Non hai più accesso a questo desk. |
| We could not confirm that your ticket was sent. Check the ticket list before sending it again. | Non è stato possibile confermare l'invio. Controlla l'elenco dei ticket prima di inviarlo di nuovo. |
| Open the ticket list (new tab) | Apri l'elenco dei ticket (nuova scheda) |
| Edit / Save changes / Saving… / Changes saved. | Modifica / Salva le modifiche / Salvataggio… / Modifiche salvate. |
| This ticket was changed while you were editing. Saving replaces the parts you changed. / Save anyway / Keep editing | Il ticket è stato modificato mentre scrivevi. Salvando sostituisci le parti che hai cambiato. / Salva comunque / Continua a modificare |
| Your changes were not saved. / Show the ticket | Le modifiche non sono state salvate. / Mostra il ticket |
| Some files were not saved: {names}. | Alcuni file non sono stati salvati: {names}. |
| {name} was added by wellD and cannot be removed. | {name} è stato aggiunto da wellD e non si può rimuovere. |
| Files cannot be saved right now. | Al momento non è possibile salvare i file. |
| Discard your changes? / Discard / Keep editing | Scartare le modifiche? / Scarta / Continua a modificare |

The editor's toolbar, image and attachment labels (Bold to Task list, Insert image, Uploading,
Loading, Image unavailable, Add, Adding, Download {name}, Remove {name}) take the same English and
Italian wording projects-ui already uses for task descriptions.

### projects-ui (new keys and changed ones)

| Key (`strings/desk.ts`) | English | Italiano |
|---|---|---|
| `status.closedActiveNote` (changed) | This project is closed or cancelled. Guests can be removed but not added, and the desk can be deactivated. | Questo progetto è chiuso o annullato. Gli ospiti si possono rimuovere ma non aggiungere, e il desk si può disattivare. |
| `status.closedInactiveNote` (changed) | This project is closed or cancelled. The desk cannot be reactivated. Guests can still be removed. | Questo progetto è chiuso o annullato. Il desk non si può riattivare. Gli ospiti si possono ancora rimuovere. |
| `closed.announce` (changed) | This project is closed or cancelled. You can still remove guests and deactivate the desk. | Questo progetto è chiuso o annullato. Puoi ancora rimuovere ospiti e disattivare il desk. |
| `errors.projectClosedChange` (changed) | This project was closed or cancelled, so this change was not made. You can still remove guests and deactivate the desk. | Questo progetto è stato chiuso o annullato, quindi la modifica non è stata fatta. Puoi ancora rimuovere ospiti e disattivare il desk. |
| `removeDialog.body` (changed) | They lose access to this desk at their next request. Their tickets stay on the project, unchanged. You can add the address again. | Perdono l'accesso a questo desk alla prossima richiesta. I loro ticket restano sul progetto, invariati. Puoi aggiungere di nuovo l'indirizzo. |
| `removeDialog.closedBody` | They lose access to this desk at their next request. Their tickets stay on the project. While it is closed or cancelled you cannot add them again. | Perdono l'accesso a questo desk alla prossima richiesta. I loro ticket restano sul progetto. Finché è chiuso o annullato non potrai aggiungerli di nuovo. |
| `deactivateDialog.body` / `closedBody` (prefixed) | Its guests lose access at their next request. (then the current text) | I suoi ospiti perdono l'accesso alla prossima richiesta. (poi il testo attuale) |
| `addDialog.contact` / `contactHint` | CRM contact / Optional. Fills the address and name below; you can change them. | Contatto CRM / Facoltativo. Compila indirizzo e nome qui sotto; puoi modificarli. |
| `addDialog.contactFilled` (announced) | Address and name filled from {name}. | Indirizzo e nome compilati da {name}. |
| `addDialog.contactsLoading` / `contactReading` | Loading the client's contacts… / Reading the contact… | Caricamento dei contatti del cliente… / Lettura del contatto… |
| `addDialog.noContacts` / `noMatch` | The CRM has no contacts for this client. / No contact matches. | Il CRM non ha contatti per questo cliente. / Nessun contatto corrisponde. |
| `addDialog.contactsFailed` / `retry` | The CRM contacts could not be read. Type the address instead. / Try again | Non è stato possibile leggere i contatti del CRM. Scrivi l'indirizzo. / Riprova |
| `addDialog.contactsTruncated` | Only the first 500 contacts are listed. For others, type the address. | Sono elencati solo i primi 500 contatti. Per gli altri, scrivi l'indirizzo. |
| `addDialog.noAddress` / `contactGone` | The CRM holds no address for this contact. / This contact is no longer in the CRM. | Il CRM non ha un indirizzo per questo contatto. / Questo contatto non è più nel CRM. |
| `addDialog.tooMany` | Too many guests added in a short time. Try again in {n} minutes. / in a few minutes. | Troppi ospiti aggiunti in poco tempo. Riprova tra {n} minuti. / tra qualche minuto. |
| `saved.guestAddedSent` | Guest added. Access email sent. | Ospite aggiunto. Email di accesso inviata. |
| `accessEmail.failed` | {label} was added, but the access email could not be sent. Remove and add them again to retry. | {label}: ospite aggiunto, ma non è stato possibile inviare l'email di accesso. Per riprovare, rimuovilo e aggiungilo di nuovo. |
| `accessEmail.skipped` | {label} was added. No access email was sent: email is not set up. | {label}: ospite aggiunto. Nessuna email di accesso inviata: l'email non è configurata. |
| tasks: `ticket.guestsSee` | The desk's guests see this ticket's title, description and files. | Gli ospiti del desk vedono titolo, descrizione e file di questo ticket. |
| tasks: `ticket.fromGuest` | From a guest | Da un ospite |
| tasks: `ticket.deleteNote` | The desk's guests will no longer see it. | Gli ospiti del desk non lo vedranno più. |

## Accessibility

Target WCAG 2.2 AA. Tokens only; no `--muted` for readable text; state is always words, never colour
alone; reduced motion comes from the tokens.

| Screen | Keyboard and focus | Semantics and announcements | Contrast, size, reflow |
|---|---|---|---|
| Frame | skip link first; order: name, desk menu, language, sign out, main; route change focuses the screen's h1 or h2 | `banner`, one `main`, `<html lang>` follows the switch; the language button carries `lang` of the language it names | targets 24 px or more; no sideways scroll at 320 px or 200% zoom |
| S1, S2 | Enter submits; on step change focus the step's first field; on failure focus the code field with its text selected | `Field` labels, `aria-invalid`, error linked by description; "new code sent" polite, failures assertive | one single code input, not eight boxes; paste allowed |
| S3 | heading focused on arrival | `StatePanel` alert | as frame |
| Desk menu | menu-button pattern: Enter/Space/arrows open, Escape returns to trigger; choosing navigates (nothing changes on arrow movement) | current desk `aria-current`; trigger name includes the current desk | list must stay reachable when longer than the screen (G12) |
| S4 | tabs are links; each row one tab stop; after **Load more** focus stays and the count is announced | `aria-current` on tab; list labelled with tab name; row name includes title, state, date, owner | rows wrap; badge has text |
| S5 | back link, Edit, downloads in order; after Edit/Save/Cancel focus the heading | "why not editable" is plain text after the facts; upload progress polite, failures assertive; download buttons named with the file | long names truncated visually, full in the accessible name |
| S6, S7 | Tab leaves the editor (no trap); toolbar buttons reachable; failed submit focuses the first invalid field; removing a file moves focus to the next file or **Add** | required title `aria-required`; refusal `Banner` assertive; disabled Send/Save is `aria-disabled` and described by the reason; images need their file name as alternative | on touch screens inputs under 16 px zoom the page (G11) |
| S8, confirms | focus trapped, Escape closes, focus returns to the button that opened it (or submit) | dialog labelled by its title | `scrollBody` so buttons stay above the on-screen keyboard |
| W1 | order: contact, email, name, Add; Enter on an open list picks the option and does not submit; Escape closes the list first, the dialog second | combobox roles; polite result count; "filled from contact" and "no address" announced | hint and error text in token text colours |
| W2 | focus returns to **Add guest** after close | `sent` polite; `failed`/`skipped` polite persistent `Banner` with a dismiss button | tone plus words plus icon |
| W3 | focus after removal as in W3 | Remove named "Remove {label}" | unchanged |
| W4 | note is not focusable | "From a guest" is part of the file row's text; the form hint is linked to the description field | `text-soft` |

## Traceability

| AC | Where |
|---|---|
| 1.7, 2.5, 2.6, 2.8 | US-3 step 8, S3, S4; 2.8 needs no UI of its own |
| 2.4 | W2 (the email itself is notify-api's) |
| 2.10–2.13 | W1; 2.13's refusals are the dialog's |
| 2.14 | no UI: the list simply does not change |
| 3.1–3.5 | S1, S2 |
| 3.6, 3.7 | US-3 steps 6, 7; S8 |
| 3.8, 3.9 | desk menu; S3 |
| 3.10 | portal frame |
| 4.1–4.5, 6.7, 6.8 | S4, S5, W4 |
| 5.1–5.3, 5.8 | S6 (no state control anywhere) |
| 5.4 | no UI (server assigns) |
| 5.5–5.7, 5.9, 5.10 | S5, S7, US-5 closed project |
| 8.1 | Copy. 8.2 is the emails: no screen |

Beyond the criteria, each small and removable: owner and "you" on list rows; the visibility line on
S6 and in the colleague's Edit form; "I already have a code"; the unsaved-changes and
changed-meanwhile confirms.

## Gaps

**Need the user**

- **G1 Fonts and the portal's CSP.** The tokens load fonts from Google; the plan's
  `default-src 'self'` blocks them (the page falls back to a serif), and allowing them sends every
  guest's address to Google. Recommend: self-host the three families for the portal (needs the
  font `@import` split from `tokens.css`). Alternative: allow the two hosts, as the shell does.
- **G10 What outsiders are told.** No product name, wellD mark, privacy notice or contact for guests
  is specified, although the portal processes their data. Recommend: name "Service desk by wellD"
  and a footer link to wellD's privacy notice; management supplies the address and the text. This
  design builds with "Service desk" and no footer until then.

**For the architect (plan amendments)**

- **G2** `PortalDesk` is `{id, name}`: the portal cannot know a desk takes no tickets until a write
  is refused. Add `acceptsTickets: boolean` (it does not say closed or cancelled).
- **G3** `PortalFile` does not say who uploaded, yet a guest may not remove a colleague's file. Add
  `removable: boolean`. Without it, Remove is offered on all and refused with `not_uploader`.
- **G4** Creating a ticket is not idempotent: a lost answer and a retry make two. Recommend a
  caller-chosen `ticketId` in `NewTicket`, as files already have.
- **G5** `Retry-After` is not readable cross-origin unless CORS exposes it (portal verify, and the
  Projects add-guest limit). Add it to `exposeHeaders`.
- **G6** `PATCH` carries no version, and an edit is several requests: a colleague's change can be
  overwritten, and a ticket started mid-save leaves files changed but not text (AC-5.6). The design
  narrows both windows (re-read, changed fields only, partial report) but cannot close them.
- **G8** Portal CSP, besides fonts: `img-src` needs `blob:` (preview of chosen images) and the
  editor injects a `<style>` element, which `style-src` must allow or the editor must not inject
  (then ship its few rules in the portal's sheet). Check on a built preview.
- **G9** The plan states no portal file types or sizes. This design takes the task limits
  (10 MiB images, 20 MiB others, 10 at creation, 20 per ticket); confirm the server enforces them.

**Library (`operai-ui`, not in the plan's component list)**

- **G7** `AttachmentList` shows no uploader. "A file a guest uploaded shows the guest side" needs
  an optional item `note`. An older live shell ignores it, so nothing breaks.
- **G11** Library inputs and the editor are 14 px; iOS zooms on focus below 16 px. Recommend a
  `pointer: coarse` rule in the tokens, not a per-app override.
- **G12** `Menu` has no maximum height; a guest on very many desks could not reach the last ones.
- **G13** The editor's placeholder may not change on a language switch: pass no placeholder.
- **G14** Not verified here: that `Combobox` inside `FormDialog` keeps Enter and Escape to itself.
  Cover it with a test.
