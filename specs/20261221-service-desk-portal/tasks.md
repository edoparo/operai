---
spec: 20261221
feature: 20261221-service-desk-portal
generated: 2026-12-23
synced: 2026-12-23
---

# Tasks: Service desk portal — guests sign in, see their desk and open tickets

Contracts are `plan.md` (approved 2026-12-23, with the corrections `R-*` of `plan-review.md` folded in). Every `done when:` below
names the plan's Test strategy rows and further checks it must make pass: read them there, they are the exact assertions. Screens,
states, copy (en + it) and accessibility are `design.md` (S1–S8 for the portal, W1–W4 for projects-ui). ADRs: the three dated
20261221 for the portal, and the base's guest-identity ADR with its amendment of 2026-12-23. Spec: 40 ACs.

**Tracks.** auth (T1), notify-api (T2), activities-api (T3–T6), projects-api (T7–T12) and the library (T13, T14) run in parallel
with one another. Inside a backend track the tasks are chained even where no file is shared, because every task of a service runs
its suite against the same `<service>_test` database, which the suites truncate: two worktrees of one service never test at the
same time. projects-ui (T15, T16) and desk-portal (T17–T21) follow the library. T22 (environment contract and runbooks) waits for
the services, T23 (e2e) and T24 (docs) for everything.

**Test commands.** Bun services: `bun run typecheck && bun test <files>` inside the service, then the full `bun test`; never a root
`bun test <filter>`. projects-api and activities-api force their `_test` database in the test preload. notify-api and auth do not:
their tests run only with `DATABASE_URL` pointed at `notify_test` / `auth_test` on the compose Postgres (port 5435), without
direnv and with `bun --no-env-file`. 14 test files of notify-api load its env file with `override: true`, so a value there beats
the one on the command: run them through a preload that disables `dotenv` and refuses any other database. A new migration is applied to the test database first (`bunx prisma migrate deploy`). Frontends: `pnpm lint && pnpm build
&& pnpm test`. Library: `mise run ui:check`.

**Local environment (a person, before T23).** Agents cannot write or read the uncommitted env files. A person adds: to auth's
`SERVICE_CLIENTS`, the scopes `emails.send desk-tickets.write` on `projects-api` (only once T1's code is what runs, or auth does
not start); to projects-api, `ACTIVITIES_INTERNAL_URL`, `DESK_PORTAL_URL`, `DESK_CODE_PEPPER`, `ENABLE_TEST_AUTH` and
`ALLOWED_SIGNUP_DOMAINS`; to notify-api, `DESK_PORTAL_URL`.

## auth

- [x] T1: [BE] auth knows the scope `desk-tickets.write`, and projects-api's documented scopes gain it and `emails.send` — refs: AC-5.1, AC-2.4 — deps: none
  - touch: `auth/src/system/serviceClients.ts`, `auth/src/system/*.test.ts`, `auth/.env.example`
  - done when: `cd auth && bun run typecheck && bun test` green on `auth_test`, with a case that a client holding `desk-tickets.write` starts and mints it, an unknown scope still refuses to start, and `DOCUMENTED_CLIENT_SCOPES["projects-api"]` is the plan's exact list; the comment that says projects-api sends no email is corrected

## notify-api

- [x] T2: [BE] notify-api templates `desk_access` and `desk_sign_in_code`: closed data, `keepAddress: false`, nullable `to`, one closed error code, `not_configured` without `DESK_PORTAL_URL` — refs: AC-2.4, AC-3.1, AC-8.2 — deps: none
  - touch: `notify-api/prisma/schema.prisma`, `notify-api/prisma/migrations/*`, `notify-api/src/system/emails.*`, `notify-api/src/system/emailTemplates*.ts`, `notify-api/src/channels/*`, `notify-api/src/lib/env.ts`, `notify-api/src/lib/env*.test.ts`, `notify-api/src/openapi/*`, `notify-api/src/test-support/*`, `notify-api/.env.example`, `notify-api/README.md`
  - done when: `emails.desk.test.ts` passes the plan's rows for AC-2.4 (body, link from `DESK_PORTAL_URL`) and AC-8.2 (both templates, Italian then English, subject and body) and the further checks for R-N4 (a provider error quoting a sentinel address leaves it in no row, answer or log line) and R-B7 (no `DESK_PORTAL_URL` → `skipped` / `not_configured`, no row, nothing sent, the process starts); another caller → 403 `template_not_allowed`; a `recipientId` → 400; `email_delivery.to` is NULL for both templates and unchanged for every other; the same idempotency key sends once; every DB-backed test file added asserts at load that the database name ends in `_test`; typecheck and the full suite green on `notify_test`

## activities-api

- [x] T3: [BE] activities-api tickets without an author and files from a guest: migration, `ActivityView.author` and `FileView` nullable with `uploadedByGuest`, rules on a null author, notification actor as `{en, it}` — refs: AC-5.1, AC-5.4, AC-4.4 — deps: none
  - touch: `activities-api/prisma/schema.prisma`, `activities-api/prisma/migrations/*`, `activities-api/src/migration.deskTicketAuthors.test.ts`, `activities-api/src/activities/*`, `activities-api/src/files/files.ts`, `activities-api/src/files/files.routes.ts`, `activities-api/src/lib/notificationCopy.ts`, `activities-api/src/lib/notify*.ts`, `activities-api/src/tasks/*`, `activities-api/src/system/system.routes.ts`, `activities-api/src/system/meetingMirror.ts`, `activities-api/src/openapi/*`, `activities-api/src/test-support/*`
  - done when: the migration of plan § Data model (SQL verbatim, `NOT VALID` then `VALIDATE`, `declaredAtCreate` included) applies to `activities_test`; `migration.deskTicketAuthors.test.ts` proves both CHECKs and that an existing row reads `declaredAtCreate = false`; `rules.ticket.test.ts` gains a ticket with a null author and answers as on a task; a user route shows `author: null`, `uploadedBy: null` and `uploadedByGuest: true` for such rows and is unchanged for every other; every notification body in both languages is byte-identical to today's for a person; typecheck and the full suite green
- [x] T4: [BE] activities-api closed description schema `src/files/editorDoc.ts`, with a fixture written by the real editor — refs: AC-5.1, AC-5.5 — deps: T3
  - touch: `activities-api/src/files/editorDoc.ts`, `activities-api/src/files/editorDoc.test.ts`, `activities-api/src/files/fixtures/*`, `operai-ui/src/rich-text/editorDoc.fixture.test.tsx`
  - done when: `editorDoc.test.ts` passes the plan's R-B5 check: a `text` that is an object, a `content` that is not a list, an unknown node, mark, attribute and member are refused; the committed fixture, produced by `operai-ui`'s editor with every node and mark of the plan's table, is accepted, and the library's own test fails when the editor's output no longer equals it; size, NUL and depth checks of `DescriptionSchema` still apply; the user routes are untouched
- [ ] T5: [BE] activities-api `/system/v1/desk-tickets`: list, read, `PUT` with replay, `PATCH`, body size, own validation hook — refs: AC-4.1, AC-4.2, AC-4.4, AC-5.1, AC-5.4, AC-5.5, AC-5.6, AC-5.7, AC-6.7 — deps: T4
  - touch: `activities-api/src/system/deskTickets.*`, `activities-api/src/index.ts`, `activities-api/src/index*.test.ts`, `activities-api/src/files/files.ts`, `activities-api/src/files/files.test.ts`, `activities-api/src/lib/env.ts`, `activities-api/src/openapi/*`, `activities-api/src/test-support/*`
  - done when: `deskTickets.routes.test.ts` passes the plan's rows for AC-4.2, AC-4.4 (key-sets of `SysTicket` and `SysFile`; an internal task id → 404), AC-5.1 (row), AC-5.4 (assignee, bilingual actor, no guest data in the payload), AC-5.5 (text; last save wins), AC-5.6 (text and the race), AC-5.7 (`PATCH`) and AC-6.7 (state derived), and the further checks for R-B2 (just under 128 KiB saved, over 192 KiB → 413), R-N1/R-N2/R-G4 (replay 200, no second notification; other content, an internal task's id and another guest's ticket → one byte-identical 409 `id_taken`; two `PUT`s at once) and R-G3 (a guest's save leaves a colleague's picture stored); one identical 401 for a user JWT, a wrong scope and another `sub`; validation errors are 400 `validation_failed`; the description goes through T4's `EditorDocSchema`, and half a surrogate pair in a title or a `{ text }` is a 400, not a 500; the announcement uses T3's `announceFrom`; typecheck and the full suite green
- [ ] T6: [BE] activities-api `/system/v1/desk-tickets/{id}/files`: create, confirm, new link, download, delete, under the ticket's row lock — refs: AC-5.1, AC-5.5, AC-5.6, AC-5.7 — deps: T5
  - touch: `activities-api/src/system/deskTickets.*`, `activities-api/src/lib/storage*.ts`, `activities-api/src/files/files.ts`, `activities-api/src/openapi/*`, `activities-api/src/test-support/*`
  - done when: `deskTickets.routes.test.ts` passes the plan's file rows: AC-5.1 (a declared file confirmed after a colleague's Start → 200), AC-5.6 (a Start committed while the delete waits → 409 and the fake bucket got **no** delete; add → 409 and no row; a file added later, confirmed after Start → 409), AC-5.7 on every file route, R-B4 (new link with the same key, type and size limit; 409 `already_stored`; 409 `upload_expired` at 1 h 1 s; 404 for a file added later), R-G9 (each refused type and size, the 21st file) and `image_in_use`, `not_uploader`; a bucket call over 4 s → 503 `storage_unavailable`, the row kept and the lock released; typecheck and the full suite green

## projects-api

- [ ] T7: [BE] projects-api the desk-ticket path: environment and credential check, service token, `openDeskTicket` with one retry, `sourceAddress`, `withoutGuestData` in its own file — refs: AC-5.1, AC-5.4 — deps: none
  - touch: `projects-api/src/lib/env.ts`, `projects-api/src/lib/env*.test.ts`, `projects-api/src/lib/serviceToken*.ts`, `projects-api/src/lib/sourceAddress*.ts`, `projects-api/src/lib/withoutGuestData*.ts`, `projects-api/src/desk/deskTickets*.ts`, `projects-api/src/desk/desk.tickets.test.ts`, `projects-api/src/desk/desk.guests.ts`, `projects-api/src/index.ts`, `projects-api/src/test-support/*`, `projects-api/.env.example`, `projects-api/README.md`
  - done when: `env.test.ts` passes R-B7 (production without each of the three variables → exits naming it, never a value) and R-N7 (only `NOTIFY_INTERNAL_URL` starts; `ACTIVITIES_INTERNAL_URL` without the pair refused), and refuses `ENABLE_TEST_AUTH=true` in production; `openDeskTicket` against a fake activities-api: takes or picks the id, sends the default assignee even after they left the project (AC-5.4, P9), retries the `PUT` once after a timeout and never after an answer, two timeouts → `tickets_unavailable`, a token refused for scope → `desk_unconfigured`; `sourceAddress.test.ts` holds the vectors of meetings-api's reading and meetings-api is not edited; typecheck and the full suite green
- [ ] T8: [BE] projects-api guest sign-in: migration, code, verify, session, sign-out, `/me`, the gate, portal CORS, limits, the test session route — refs: AC-1.7, AC-2.5, AC-2.6, AC-3.1, AC-3.2, AC-3.3, AC-3.4, AC-3.5, AC-3.6, AC-3.7, AC-3.8, AC-3.9, AC-3.10 — deps: T7
  - touch: `projects-api/prisma/schema.prisma`, `projects-api/prisma/migrations/*`, `projects-api/src/desk/portal/*`, `projects-api/src/desk/guestEmail*.ts`, `projects-api/src/desk/desk.guests.ts`, `projects-api/src/lib/rateLimiter*.ts`, `projects-api/src/lib/notify*.ts`, `projects-api/src/index.ts`, `projects-api/src/openapi/*`, `projects-api/src/matrix.test.ts`, `projects-api/src/test-support/*`
  - done when: `portal.signIn.test.ts`, `portal.session.test.ts` and `portal.gate.test.ts` pass the plan's rows for every AC above, the 700-request case and the per-guest window of AC-3.2 included; the cookie carries exactly the plan's attributes; a non-JSON non-GET request is refused; R-G5: `Retry-After` is exposed to the portal origin, the portal's origin gets no CORS header on `/projects` and the shell's none on `/portal/v1/me`; R-N10: a failed database call on each route leaves no guest data in a log line; `POST /test/desk-session` is absent unless `ENABLE_TEST_AUTH=true` outside production; the email's local part follows the plan's stricter rule on add and on sign-in; typecheck and the full suite green
- [ ] T9: [BE] projects-api the access email on add, the limit on adds, and removing a guest on a closed or cancelled project — refs: AC-2.4, AC-2.8 — deps: T8
  - touch: `projects-api/src/desk/desk.guests.ts`, `projects-api/src/desk/desk.guests.test.ts`, `projects-api/src/desk/answers.ts`, `projects-api/src/desk/portal/portal.gate.test.ts`, `projects-api/src/lib/rateLimiter*.ts`, `projects-api/src/index.ts`, `projects-api/src/openapi/*`, `projects-api/src/test-support/*`
  - done when: `desk.guests.test.ts` passes the plan's rows for AC-2.4 (`sent` / `failed` / `skipped`, `not_configured` included; a re-opened entry gets it again; an inactive desk and a reactivation send nothing; `version` and `ETag` unchanged) and the base's AC-1.10 as amended (D39: remove on closed and cancelled → 200, version bumped; add still 409 `project_not_open`); the 61st add in 10 minutes → 429 with `Retry-After`, nothing written or sent; `portal.gate.test.ts` passes AC-2.8; no address in a log line or an idempotency key; typecheck and the full suite green
- [ ] T10: [BE] projects-api the client's CRM contacts for the add form — refs: AC-2.10, AC-2.11, AC-2.12, AC-2.13, AC-2.14 — deps: T9
  - touch: `projects-api/src/desk/desk.contacts*.ts`, `projects-api/src/desk/desk.guests.test.ts`, `projects-api/src/lib/crm.ts`, `projects-api/src/lib/crm.contacts.test.ts`, `projects-api/src/index.ts`, `projects-api/src/openapi/*`, `projects-api/src/matrix.test.ts`, `projects-api/src/test-support/*`
  - done when: `desk.contacts.test.ts` passes the plan's rows for AC-2.10 (key-set of the list, one contact with and without an address), AC-2.12 (CRM down → 503 `crm_unavailable` while the add answers 201 with no CRM call), AC-2.13 (four byte-identical 404s, 403 with no CRM call, the 409s) and AC-2.14; `desk.guests.test.ts` passes AC-2.11 (a `contactId` member → 400); `matrix.test.ts` lists both routes; crm-api is not changed; typecheck and the full suite green
- [ ] T11: [BE] projects-api portal tickets, reading: list, one ticket, download link, owner label, `acceptsTickets`, `removable` — refs: AC-4.1, AC-4.2, AC-4.3, AC-4.4, AC-4.5, AC-5.9, AC-6.8 — deps: T10
  - touch: `projects-api/src/desk/portal/*`, `projects-api/src/desk/deskTickets*.ts`, `projects-api/src/desk/ownerLabel*.ts`, `projects-api/src/index.ts`, `projects-api/src/openapi/*`, `projects-api/src/matrix.test.ts`, `projects-api/src/test-support/*`
  - done when: `portal.tickets.test.ts` passes the plan's rows for every AC above, with `former` only for an erased guest and `unknown` when no entry is found (R-A1), the key-set of `PortalTicket`, and R-G2/R-G3 (`acceptsTickets` identical on closed and cancelled; `removable` only for a guest's file on the caller's own open ticket); typecheck and the full suite green
- [ ] T12: [BE] projects-api portal tickets, writing: create, edit, files, write limits, body size — refs: AC-5.1, AC-5.2, AC-5.3, AC-5.4, AC-5.5, AC-5.6, AC-5.7, AC-5.8, AC-5.10 — deps: T11
  - touch: `projects-api/src/desk/portal/*`, `projects-api/src/desk/deskTickets*.ts`, `projects-api/src/desk/desk.tickets.test.ts`, `projects-api/src/lib/rateLimiter*.ts`, `projects-api/src/index.ts`, `projects-api/src/index*.test.ts`, `projects-api/src/openapi/*`, `projects-api/src/matrix.test.ts`, `projects-api/src/test-support/*`, `scripts/check-single-replica.ts`, `scripts/check-single-replica.test.ts`
  - done when: `portal.tickets.test.ts`, `portal.routes.test.ts` and `desk.tickets.test.ts` pass the plan's rows for every AC above, and the further checks for R-B2 through the real `src/index.ts` cap, R-B4 (the new-link route), R-B6 (`portal.limits.test.ts`: the 21st creation, 6 creations of 10 files then one more, a refused creation spends nothing, two desks of one guest, another guest unaffected), R-N1/R-N2/R-G4; an activities-api 4xx passes on with only the members the plan names; `mise run replicas:check` green with every limiter of this plan named; typecheck and the full suite green

## operai-ui

- [ ] T13: [FE] operai-ui the font import split: `tokens.core.css`, `tokens.css` as two statements, the package export — refs: AC-3.11 — deps: none
  - touch: `operai-ui/src/styles/*`, `operai-ui/package.json`, `operai-ui/src/board/Board.test.tsx`, `operai-ui/src/foundations/*`, `operai-ui/src/components/ConfirmDialog.test.tsx`, `operai-ui/src/components/Banner.test.tsx`, `operai-ui/src/components/components.test.tsx`, `operai-ui/src/components/DataTable.test.tsx`, `operai-ui/README.md`, `operai-ui/docs/design-system.md`
  - done when: a test holds `tokens.css` to its two statements (R-G1); the six tests that read the sheet read `tokens.core.css`; the shell's and one remote's built sheets, before and after, are byte-identical (both hashes given in the return); `mise run ui:check` green; no file of the shell or of a remote changes
- [ ] T14: [FE] operai-ui optional members: `AttachmentItem.note` and `removable`, `DeferredFile.removable`, `injectStyles`, a `Menu` that scrolls — refs: AC-3.8, AC-5.5 — deps: T13, T4
  - touch: `operai-ui/src/components/AttachmentList*`, `operai-ui/src/components/Menu*`, `operai-ui/src/lib/*`, `operai-ui/src/rich-text/*`, `operai-ui/src/styles/tokens.core.css`, `operai-ui/src/index.ts`, `operai-ui/docs/design-system.md`
  - done when: a unit test and a story for each member prove the plan's operai-ui further checks (`note` shown and absent; `removable: false` has no button; `injectStyles={false}` adds no `<style>`; a menu taller than the window scrolls and its last item takes focus, one that fits is placed as before); with each member absent the existing tests pass unchanged; `mise run ui:check` green

## projects-ui

- [ ] T15: [FE] projects-ui add a guest from the client's CRM contacts, the access email's outcome, Remove on a closed project — refs: AC-2.4, AC-2.10, AC-2.11, AC-2.12, AC-8.1 — deps: T13
  - touch: `projects-ui/src/components/DeskGuests*`, `projects-ui/src/components/DeskCard*`, `projects-ui/src/components/GuestContactField*`, `projects-ui/src/lib/deskApi*`, `projects-ui/src/hooks/useDesk.ts`, `projects-ui/src/strings/desk.ts`
  - done when: `DeskGuests.test.tsx` passes the plan's component rows for AC-2.10, AC-2.11, AC-2.12, the three outcomes of AC-2.4, the 429 with its wait, and the base's AC-1.10 as amended (Remove offered on a closed project, Add not); `GuestContactField.test.tsx` passes R-G14; design W1–W3 states and copy; no form inside a form; contacts are never written to web storage; `catalogGaps` and the hardcoded-copy scan green (AC-8.1); `pnpm lint && pnpm build && pnpm test` green
- [ ] T16: [FE] projects-ui the ticket drawer: guest-visibility note, a ticket without an author, "From a guest" on a file — refs: AC-4.4, AC-5.1, AC-8.1 — deps: T14
  - touch: `projects-ui/src/components/TaskDrawer*`, `projects-ui/src/components/TaskFormDialog*`, `projects-ui/src/lib/activitiesApi*`, `projects-ui/src/lib/recordHours*`, `projects-ui/src/strings/tasks.ts`
  - done when: `TaskDrawer.ticket.test.tsx` covers design W4: the note on a ticket and not on an internal task, a null author shows the owner and no author, a guest's file shows "From a guest" and a colleague's does not; every consumer of `author` compiles with `PersonRef | null` and none reads it unchecked; `catalogGaps` and the hardcoded-copy scan green; `pnpm lint && pnpm build && pnpm test` green

## desk-portal

- [ ] T17: [FE] desk-portal, the new app: scaffold, own fonts, content policy, build configuration, the frame with the name and privacy link, language, API client, wiring into the repository's checks — refs: AC-3.10, AC-3.11, AC-8.1 — deps: T14
  - touch: `desk-portal/**`, `lerna.json`, `mise.toml`, `.github/workflows/changeset-check.yml`, `scripts/check-changeset.mjs`
  - done when: `cd desk-portal && pnpm lint && pnpm build && pnpm test` green with `router.test.tsx` (AC-3.11 over every route and state that exists so far; a route added without a case fails), `buildConfig.test.ts` (no variable, a non-https one, the placeholder host in a production build → the build fails), `strings.test.ts` (AC-8.1), the font check (14 files, SHA-256 against the README, licences committed), `prosemirror.css` equal to TipTap's own rules, and the 16 px rule in the built sheet (R-G11); `vercel.json` holds the plan's exact policy and `vite preview` sends it with only the two hosts replaced; the API client sends credentials to projects-api alone and stores nothing but the locale; `mise run ui:check` and `mise run changeset:check` know the app by name; port 5188 is pinned
- [ ] T18: [FE] desk-portal sign-in, no access, desk switcher, sign-out, signing in again — refs: AC-3.1, AC-3.2, AC-3.3, AC-3.6, AC-3.7, AC-3.8, AC-3.9, AC-3.10 — deps: T17
  - touch: `desk-portal/src/**`
  - done when: component tests cover design S1, S2, S3, S8 and the desk menu: the same message whatever the address, one refusal for every failed code, 429 with its wait, `no_desk`, `desk_not_found` reads `/me` again (R-N8), sign-out; `NoAccessPage.test.tsx` (AC-3.9); `router.test.tsx` covers the new routes; focus, labels and live regions as design § Accessibility; `pnpm lint && pnpm build && pnpm test` green
- [ ] T19: [FE] desk-portal a desk's tickets and one ticket — refs: AC-4.1, AC-4.2, AC-4.3, AC-4.4, AC-4.5, AC-5.9, AC-6.7, AC-6.8 — deps: T18
  - touch: `desk-portal/src/**`
  - done when: component tests cover design S4 and S5: open and done, load more, title, state, date and owner (name, else address, "Former guest", unknown), description as text and images through the read-only renderer, downloads, a ticket that is gone, **New ticket** absent when `acceptsTickets` is false; loading, empty and error states; `router.test.tsx` covers the new routes; `pnpm lint && pnpm build && pnpm test` green
- [ ] T20: [FE] desk-portal a new ticket: title, description with pictures, attachments, uploads — refs: AC-5.1, AC-5.2, AC-5.3, AC-5.10 — deps: T19
  - touch: `desk-portal/src/**`
  - done when: component tests cover design S6: title required, file types and sizes, one `ticketId` per form kept across retries, the replay and `id_taken` paths (R-G4), uploads one at a time with a link renewed once when the bucket refuses it (R-B4), 429 and `project_not_open`, signing in again without losing the text; the editor has no placeholder in either language (R-G13) and passes `injectStyles={false}`; a quote or list left empty by a removed picture is dropped before sending, and an empty document is not sent (T4's schema refuses an empty container); `pnpm lint && pnpm build && pnpm test` green
- [ ] T21: [FE] desk-portal editing one's own open ticket — refs: AC-5.5, AC-5.6, AC-5.7, AC-5.8 — deps: T20
  - touch: `desk-portal/src/**`
  - done when: component tests cover design S7: Edit only when `editable`, Remove only on a `removable` file, only the changed fields sent after reading the ticket again (D47), a ticket started meanwhile (409 `ticket_not_open`), images that never arrived taken out of the text and said, with the container they leave empty, no state control anywhere (AC-5.8); `pnpm lint && pnpm build && pnpm test` green

## Release, end to end and close

- [ ] T22: [OPS] the environment contract and the runbooks: env-doctor, production templates, the ordered list of what a person sets, bucket CORS, Vercel project and DNS steps, compose and local defaults — refs: AC-3.1, AC-3.11, AC-5.1 — deps: T1, T2, T7, T17
  - touch: `tools/env-doctor/*`, `tools/env-doctor/templates/production/*`, `infra/README.md`, `compose.yaml`, `mise.toml`
  - done when: `mise run env:doctor` and `bun test tools/env-doctor` green with cases for each entry of plan § Environment (the two scopes, `DESK_PORTAL_URL` equal in both services and to the portal's origin, the three required variables, the portal's origin refused in `ALLOWED_ORIGINS`); `infra/README.md` holds the plan's ordered production table, the rollback note (once a ticket without an author exists, an activities-api older than T3's migration cannot read it), the go-live items, the CORS rule for the activities bucket and the first check on the real domains (R1); no secret value anywhere; nothing is applied, pushed or deployed
- [ ] T23: [QE] e2e journeys: `shell/e2e/desk-portal.spec.ts` and the contact journey in `service-desk.spec.ts` — refs: AC-2.10, AC-3.7, AC-3.8, AC-3.10, AC-3.11, AC-4.1, AC-5.1, AC-6.7 — deps: T6, T12, T15, T16, T21, T22
  - touch: `shell/e2e/*`, `shell/e2e/helpers/*`, `shell/playwright.config.ts`
  - done when: with the stack up, `cd shell && pnpm e2e desk-portal.spec.ts service-desk.spec.ts` passes the plan's e2e rows for every AC above, on a built preview at 5188 signed in through `POST /test/desk-session`; no `securitypolicyviolation` event and no request to a Google host while signing in, writing, pasting formatted text, adding a picture, uploading and downloading (R-G1, R-G8); Enter and Escape in the contact field in a real browser (R-G14); the pages reflow at 320 px; it creates its own `E2E …` data
- [ ] T24: [DOCS] AGENTS.md, app READMEs and the feature's one changeset — refs: AC-3.10, AC-3.11 — deps: T12, T16, T21, T22
  - touch: `AGENTS.md`, `auth/README.md`, `desk-portal/README.md`, `.changeset/*`
  - done when: AGENTS.md describes desk-portal (standalone, not a remote, not a `TOOLS` entry), the portal API, the system route, the notify templates, the scopes, port 5188 and the exception to "never detect the language in an app"; `auth/README.md` § Service scopes lists `desk-tickets.write` and projects-api's eight scopes; the changeset selects the apps of plan § Delivery order; `mise run changeset:check` green
- [ ] T25: All gates green, spec status → done — refs: all ACs — deps: T1, T2, T3, T4, T5, T6, T7, T8, T9, T10, T11, T12, T13, T14, T15, T16, T17, T18, T19, T20, T21, T22, T23, T24
  - touch: `specs/20261221-service-desk-portal/*`
  - done when: the relevant full checks pass; QE verdict PASS; security review PASS; eval PASS ≥ 80; `/wellforge:done` passes its gate and sets `status: done`
