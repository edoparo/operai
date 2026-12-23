# Decisions — Service desk portal

Choices the agents made that the spec, plan and tasks did not dictate. Disagree with one?
It is drift: amend the spec/plan and re-sync tasks — do not quietly edit the code.

## Design · designer · 2026-12-23
- reinterpretation: on `id_taken` after the guest changed the form, the portal says "This ticket had already been sent" and offers **Open the ticket**, instead of opening it at once — why: opening it would drop the guest's changes without a word — where: design.md § Flows, plan § Opening a ticket twice (R-G4), to be aligned
- reinterpretation: "From a guest" marks attachments only, not pictures inside the text — why: `note` exists on attachment rows — where: design.md W4
- scope: the no-access page does not show the guest's address after a reload — why: `/me` answers `no_desk` without it — where: design.md S3
- scope: a desk that closes to the guest while a form is open drops the typed text — why: the plan re-reads `/me` and chooses a page (R-N8) — where: design.md § Flows, US-3 step 8
- default: an upload link held 45 s or more is renewed before use — why: links last 60 s — where: design.md § Flows, US-5
- default: files that failed to upload can be left out, and editing with files outstanding asks first — where: design.md S5, S7
- default: the guest-visibility hint also shows when a colleague creates a ticket for a guest — where: design.md W4

## T1 · backend-dev · 2026-12-23
- reinterpretation: read and edited the tracked template `auth/.env.example` although the brief said never to touch an env file — why: the task names it and tests require it to match the documented scopes; it holds placeholders only — where: `auth/.env.example`
- reinterpretation: the commit names Claude Sonnet 5.6 as co-author, not the model the brief named — why: it is the model that wrote it — where: T1's commit
- default: routine — order of the scope in the list, test file name (2)

## T3 · backend-dev · 2026-12-23
- reinterpretation: the notification actor is `string | {en, it}` rather than always `{en, it}`; a person stays one string — why: existing callers stay unchanged and a person's notification bodies stay byte-identical — where: `activities-api/src/lib/notificationCopy.ts`
- scope: added `announceFrom` and made `NotifyEvent.actorId` nullable, so T5 can announce a ticket with no person behind it — why: T5's files do not include `notify.ts` — where: `activities-api/src/lib/notify.ts`
- default: routine — migration timestamp `20261223120000`, test placement, fixture shapes (3)

## T2 · backend-dev · 2026-12-23
- reinterpretation: for `desk_*` only, `to` accepts the plan's address shape instead of zod's email rule — why: zod refuses addresses a desk's list accepts (`r&d@…`), so those guests would get no email and no code — where: `notify-api/src/system/emails.schemas.ts`
- reinterpretation: "start no server" read as no dev server; the full suite starts a child server on 8179 — why: the done-when asks for the full suite — where: test runs
- reinterpretation: the commit names Claude Sonnet 5.6 as co-author — why: it is the model that wrote it — where: T2's commit
- assumption: guest emails use the suite's email frame, so they show the "Operai." wordmark and tagline with a "Service desk" label — why: the plan names no other frame — where: `notify-api/src/system/emailTemplates.ts`
- default: the code is only in the body, never in the subject or the preview line — why: it must not show in an inbox list — where: `emailTemplates.ts`
- default: `DESK_PORTAL_URL` blank counts as absent, with a warning at start — where: `notify-api/src/lib/env.ts`
- scope: the test pinning the template policy table lists the two new entries — where: `emails.idempotency.test.ts`
- default: routine — clipping of the desk's name, test database guard, README and OpenAPI wording (4)

## T4 · backend-dev · 2026-12-23
- scope: half a surrogate pair in any description string is refused, although the plan lists only size, NUL and depth — why: Postgres cannot store it, so it would be a 500 — where: `activities-api/src/files/editorDoc.ts`
- assumption: the same mark twice on one node is refused — why: the editor never writes it, and thousands of repeats would nest that deep when drawn — where: `editorDoc.ts`
- assumption: every attribute the editor declares is required (`null` allowed where the plan says so, absent not) — why: the editor always writes them — where: `editorDoc.ts`, affects T5
- default: an empty `content` or `marks` list is accepted where zero is allowed — where: `editorDoc.ts`
- default: routine — test layout and fixture content (1)
- found, not fixed (outside this feature): on the colleagues' own routes, a description nested thousands deep or holding half a surrogate pair would likely answer 500 instead of 400 — where: `activities-api/src/files/description.ts`
