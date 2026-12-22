---
spec: 20261221
feature: 20261221-service-desk
status: approved
approved: 2026-12-21
---

# Plan: Service desk (base): desks and wellD-side tickets

Spec: `specs/20261221-service-desk/spec.md` (approved 2026-12-21; re-approved 2026-12-22 with AC-1.10 and AC-1.11, 21 ACs).
Ledger: `ledger.md` (D1–D33, F1–F11, A1–A25).

**Amended in place on 2026-12-22** for two decisions the user took after the design review: ledger D32 (from the design's gap
G1) and D33 (from gap G2). Each change carries its tag, **R-D32** or **R-D33**. The status stays `approved`, because the user
decided both and this amendment only folds them in.
Branch `feat/service-desk`, based on `feat/project-hours`. The plan follows the working tree as it is on that branch.

This is one of four plans split on 2026-12-21 from the single S1 plan reviewed at gate 2 (D31). The design is unchanged. Each
decision, contract, table and test now sits in the plan of the spec whose criteria need it:

| Plan | Spec | ACs | Build order |
|---|---|---|---|
| **this one** | `specs/20261221-service-desk` | 21 (19 before R-D32) | 1 |
| portal | `specs/20261221-service-desk-portal/plan.md` | 34 | 2, alongside the webhook |
| webhook | `specs/20261221-service-desk-webhook/plan.md` | 13 | 2, alongside the portal |
| guest erasure | `specs/20261221-service-desk-guest-erasure/plan.md` | 8 | 3, after the portal |

The words are the glossary's (`.claude/context/glossary.md` § Service desk): **desk**, **guest**, **ticket**, **internal task**,
**ticket owner**, **default assignee**, **former guest**. No calling application is named. The plans say "an external
application".

---

## Depends on

- Nothing of the other three service desk plans. This plan is shippable alone (spec Origin).
- Existing code: projects-api's `project:manage` check, `If-Match` and `onProject` (specs/20261103-projects, specs/20261126-teams);
  activities-api's host resolve and task model (specs/20261110-activities).

---

## Architecture

### Shape in one paragraph

**projects-api** owns the desk and everything about a guest. It holds the desk (0..1 per project), its list of guests, and the
guests' email addresses and names. The desk management routes sit next to its existing user-JWT routes, behind `project:manage`.
It answers activities-api's existing host resolve for a new related type, `guest`.

**activities-api** keeps tickets where every project task already lives. A ticket is a task with one new column,
`ticketGuestId`: an opaque guest id and nothing else, set at creation and frozen by a trigger. In this plan a ticket is opened
only by a colleague, through the ordinary `POST /activities`, on behalf of a listed guest (AC-6.5).

**projects-ui** gains the Desk card, the ticket mark and filter, and the ticket owner picker.

The guest's own pages and sign-in, the emails, the path through which a guest or an application opens a ticket, the webhook key
and the erasure are the other three plans. This plan touches neither auth nor notify-api.

### Components touched

| Component | Change | groma / owner id |
|---|---|---|
| `projects-api` | New `src/desk/` feature: desk, list, guests; resolve answers `related` of type `guest`; `ALLOWED_SIGNUP_DOMAINS`; 1 migration | projects-api (`groma/` not present in the tree: no ids to cite) |
| `activities-api` | `activity.ticketGuestId`, immutability trigger, `GET /tasks?ticket=only`, ticket owner in the view through the host's `related`, `ticketOwnerGuestId` on `POST /activities`; 1 migration | activities-api |
| `projects-ui` | Desk card on the project page (no key panel), ticket badge on TaskCard/TaskDrawer/My tasks, a "Tickets only" board filter, ticket owner picker in TaskFormDialog, strings en/it | projects-ui |
| infra | `tools/env-doctor/manifest.ts` `SHARED_VARS` gains `ALLOWED_SIGNUP_DOMAINS` (auth, projects-api); `scripts/check-shared-copies.ts` group `allowedDomain`. No new app, service, compose service or Railway block | — |

### Flows

**wellD opens a ticket for a guest (AC-6.5)**

1. projects-ui calls the ordinary `POST /activities` with a new member `ticketOwnerGuestId`.
2. activities-api asks projects-api through the existing host resolve, as the caller. The guest arrives as a `related` item of
   new type `guest`, with the project as its parent.
3. Without a current entry on the project's active desk, the request is 422 `guest_not_on_desk`.
4. Every other rule of `POST /activities` is unchanged. This includes the assignee, which defaults to the caller (D18 covers
   only guest and application tickets; see the portal plan's P9).

**wellD sees a ticket (US-6)**

1. activities-api's view gains `ticket: {owner}`.
2. The owner's label comes from the same host resolve that already labels contacts and deals (`toViews` → `loadHostsFor`):
   the entry's name, else the email (AC-2.9), or "former guest" once the erasure plan erases a guest (AC-9.2 there).
3. Every right on a ticket is the task's right, unchanged (AC-6.4).

### Decisions and the alternatives rejected

**P1. The desk and the guest live in projects-api.** A desk is a sub-record of a project. Its rules are all project facts that
projects-api already holds in process: `project:manage` for the entity, `If-Match`, `onProject`, the project's state, the client
company. One transaction can erase a guest (A25, erasure plan). One single-replica process already runs in-memory limiters
(`projects-api/src/lib/rateLimiter.ts`, `scripts/check-single-replica.ts`), which the portal and webhook plans extend.
*Rejected:*
- **A new `desk-api` service.** It would add a service, a database, env-doctor entries and a Railway block. It would read every
  project fact over the network, and its erasure would span two stores.
- **Guests in auth.** That puts external principals into the identity service whose only users are allowed-domain people
  (ADR 20261105-access-only-by-invitation-waiting-list). It would need a second login method next to OAuth and a separate
  audience to keep a guest token from ever reaching an Operai resource server.

The guest as a principal (sign-in, session) is ADR candidate C1, recorded where it first lands: the portal plan.

**P3. A ticket is a project task with `ticketGuestId`, and that column is the external mark (D5, AC-6.6).** A ticket always has an
owner (glossary). An erased guest keeps their row, with the email null and `erasedAt` set, so the id and the mark both survive
the erasure. A `BEFORE UPDATE` trigger refuses any change of `ticketGuestId`, null to value included.
*Rejected:*
- **A boolean `external` plus a separate owner column.** Two columns that can disagree.
- **A new `ticket` table.** D5 forbids a new kind of record.

**P4. Only projects-api knows who a guest is.**
- activities-api stores the opaque `ticketGuestId` and never an address or a name.
- No log line, idempotency key or notification text names a guest.
- The same rule binds the later plans: activities-api's `uploadedByGuestId` and notify-api's address-free delivery log are in
  the portal plan.

Erasure (US-9, erasure plan) is therefore one projects-api transaction (AC-9.7).
*Rejected:*
- **activities-api copying the owner's email or name onto the task.** Erasure would span two databases with no shared
  transaction, and AC-9.7 could not be met.
- **notify-api keeping the address as it does for every other email.** Every erasure would also need a notify-api
  call (applied in the portal plan).

ADR candidate C3, first landing here: `docs/adr/20261221-a-guests-identity-lives-only-in-projects-api-and-other-services-hold-an-opaque-guest-id.md`.

**P8. The desk's list and the guest identity.**
- `desk_guest` holds one row per email (D7). The email is lower-cased and trimmed, and unique while not erased.
- `service_desk_entry` holds (desk, guest) with an optional `name` per desk (A8). Removing an entry sets `removedAt` and keeps
  the row, so a removed guest's tickets still show a name (AC-2.7, AC-2.9). Adding the guest back clears `removedAt` (the portal's
  AC-2.8 observes it).
- **A3:** projects-api refuses any address whose domain matches `ALLOWED_SIGNUP_DOMAINS` exactly, ignoring case, without
  subdomains (glossary § Access to the suite) → 422 `domain_not_allowed`. The variable is shared with auth through env-doctor
  `SHARED_VARS`, so the two cannot drift. The matcher is a copy of auth's `isAllowedDomain`, registered in
  `scripts/check-shared-copies.ts`.
- **Adding to a deactivated desk is refused** (409 `desk_inactive`). That way every entry gets its access email when it is
  added (the portal's AC-2.4). Reactivating a desk sends no email (AC-1.9: "the same list applies again").
- **The erased shape is part of `desk_guest` from this migration** (`email` nullable, `erasedAt`, the partial unique index), and
  the `erased` state is part of the resolve and view contracts from this plan. Nothing in this plan sets it. Reason: activities-api
  parses the host's `related` answer with a strict `z.enum` (`activities-api/src/hosts/client.ts` `wireRelated`). A state added
  later would make every resolve that carries it fail to parse, which fails closed (503 `host_unavailable`), unless activities-api
  deployed first. Keeping the shape here also lets the portal and webhook gates refuse an erased guest from their first version.

**P9. The default assignee (D18, A16), as far as the base needs it.**
- Activation requires it to be `onProject` (project manager, listed member or counted member of an attached team). The read
  follows the teams plan (specs/20261126-teams): unknown → 503 `teams_unavailable`, never "not on the project".
- The UI proposes `project.projectManagerId` (AC-1.2).
- The desk view reports `defaultAssignee.onProject: true | false | null` (null = could not be read) so the card can warn (AC-1.6).
- Assigning a ticket opened by a guest or an application to the stored default assignee is the desk-ticket path. It is in the
  portal plan (§ P9 there), and the webhook uses the same path.

**P10. On a closed or cancelled project, deactivation is the only desk write allowed (R-D32; D32, AC-1.10, AC-1.11).**
- On a project whose `state` is `closed` or `cancelled`, every manager write on its desk is refused and nothing changes:
  - reactivating it (`PATCH {active: true}`);
  - changing its default assignee (`PATCH` with `defaultAssigneeId`);
  - adding a list entry (`POST …/guests`);
  - removing a list entry (`DELETE …/guests/{guestId}`).

  Activation was already refused there (AC-1.1). The one write still accepted is a `PATCH` whose body is exactly
  `{active: false}` (AC-1.11). Deactivation has to stay possible because `cancelled` is final (`cancelled: []` in
  `projects-api/src/projects/transitions.ts`): without it, an active desk on a cancelled project could never be switched off.
- **The rule reads the request body, not the desk.** On such a project, any `PATCH` body other than exactly `{active: false}` is
  refused as a whole. That includes a mixed `{active: false, defaultAssigneeId}` and an `{active: true}` sent to a desk that is
  already active. An `{active: false}` sent to a desk that is already deactivated gets the same answer it gets on an open
  project.
- **Which states count as closed.** The rule uses the two states projects-api already treats as taking no new work: `closed` and
  `cancelled` (`assertProjectOpen` in `src/terms/create.ts`, `READ_ONLY_STATES` in `src/activity-host/activity-host.routes.ts`).
  `planned` and `on_hold` count as open.
  - A `closed` project can be reopened (`closed → active`). From the moment it is reopened, every refused write works again on
    the desk as it was left: still active or deactivated, with the same list and the same default assignee.
  - A `cancelled` project is final. A desk deactivated on it stays deactivated.
- **The refusal on the wire** is `409` with code `project_not_open` and the member `state` (`"closed" | "cancelled"`). This is
  the body that `assertProjectOpen` already answers for terms: `conflict("project_not_open", detail, { state })`.
  - The function moves from `src/terms/create.ts` to `src/projects/projectState.ts` and takes a `detail` argument, so terms and
    the desk share one set of states and one code. Terms keep their wording.
  - Activation was refused with `project_closed` in the approved contract. It now uses `project_not_open` too: one fact, one
    code, in one service.
- **The race with a concurrent close.** The state is checked twice:
  1. once before the work, without a lock;
  2. again inside the write's own transaction, before the desk row is touched, by reading the project row with
     `SELECT "state" … FOR UPDATE`. This is what the terms create already does (`src/terms/terms.routes.ts`).

  A close or cancel that commits first makes the write refuse. A close that comes later waits on the project row until the desk
  write has committed, because transitions update that row (`updateProjectIfVersion`). The teams read for `defaultAssigneeId` is
  an HTTP call to auth, so it runs before the transaction and never while the row is held. Locks are always taken project row
  first, then desk row. Deactivation needs no project lock and takes none.
- *Rejected:*
  - **Keeping every desk action available on a closed project** (the approved base), **making the desk fully read-only, with
    deactivation refused as well**, and **deactivating the desk automatically when the project closes**, which would put desk
    logic into project transitions. The user rejected all three (D32).
  - **A new code `project_closed`**, as the designer suggested. projects-api already answers this fact with `project_not_open`;
    two codes for one state rule would need two mappings in projects-ui.
  - **A compare-and-set on the project's `version`** instead of the row lock. Every unrelated project edit would then make a desk
    write fail with a conflict that the person cannot resolve from the Desk card.
  - **The check without the lock.** A close that commits between the check and the write would let a refused action through.
    The terms route already closes this gap.

**P11. Adding or removing a guest answers the desk's new version (R-D33; D33).**
- `POST …/guests` and `DELETE …/guests/{guestId}` already bump `service_desk.version` (§ API contracts). Each now answers the
  version **its own write produced**: `UPDATE … SET "version" = "version" + 1 … RETURNING "version"`, inside the write's
  transaction. Reading the desk again afterwards could return a colleague's later write instead.
- Each answer also carries `ETag: "<version>"`, as every versioned answer of projects-api does (`etag()`; the CORS setup in
  `src/index.ts` already exposes `ETag`).
- The Desk card keeps that version, so its next `PATCH` carries a current `If-Match` without reading the desk again. `DELETE`
  therefore answers `200 {version}` instead of `204`.
- Two managers who add at the same moment get two successive versions. The card that holds the older one gets
  `409 version_conflict` on its next `PATCH`, and that conflict is correct.
- *Rejected:*
  - **Guest writes leaving the desk's version alone.** A second open page would never learn that the list changed. The user
    rejected this (D33).
  - **The card reading the desk again after each guest write.** It costs an extra `GET` and leaves a window where the card's
    `If-Match` is stale. The user rejected this too (D33).
  - **`204` with the `ETag` header only.** Everywhere else the card reads the version from the body (`DeskView.version`), and
    one source is simpler.

### ADRs cited

- 20260703-jwt-resource-server-remote-jwks and 20260713-jwt-audience-claim-enforcement: the user-JWT routes are unchanged.
- 20260807-optimistic-concurrency-version-if-match-cas-amends-0004 and 20261103-projects-tool-shape-and-authorization: `If-Match` on desk writes, 403 `out_of_scope`.
- 20261110-activities-service-access-delegated-to-host: the guest is a `related` item of the host resolve, asked as the caller (no amendment in this plan; C4 in the portal plan amends it).
- 20261126-teams-live-in-auth-grant-nothing-…: `onProject` for the default assignee.
- 20261119-data-that-moves-…: CHECKs `NOT VALID` then `VALIDATE`; an applied migration is never edited.

### Predicted ADR paths (see § ADR candidates)

`docs/adr/20261221-a-guests-identity-lives-only-in-projects-api-and-other-services-hold-an-opaque-guest-id.md` (C3).

---

## Data model

### projects-api: migration `20261221120000_service_desk`

```prisma
model ServiceDesk {
  id                String    @id @default(cuid())
  projectId         String    @unique
  project           Project   @relation(fields: [projectId], references: [id], onDelete: Restrict)
  active            Boolean   @default(true)
  defaultAssigneeId String                       // auth user id; may leave the project (A16)
  version           Int       @default(1)
  activatedAt       DateTime  @default(now())    // last activation
  deactivatedAt     DateTime?                    // set while inactive, cleared on reactivation
  createdById       String
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  entries           ServiceDeskEntry[]
  @@map("service_desk")
}

model DeskGuest {
  id        String    @id @default(cuid())
  email     String?   // lower-cased, trimmed; NULL once erased (erasure plan)
  erasedAt  DateTime?
  createdAt DateTime  @default(now())
  entries   ServiceDeskEntry[]
  @@map("desk_guest")
}
// SQL: CREATE UNIQUE INDEX desk_guest_email_key ON desk_guest (email) WHERE email IS NOT NULL;
//      CHECK desk_guest_erased_shape: ("email" IS NULL) = ("erasedAt" IS NOT NULL)
//      CHECK desk_guest_email_shape: email IS NULL OR (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254)

model ServiceDeskEntry {
  deskId    String
  guestId   String
  name      String?   // ≤ 120 chars, trimmed; NULL when absent or erased
  addedById String
  addedAt   DateTime  @default(now())
  removedAt DateTime? // removed or erased; the row stays (AC-2.7, AC-2.9)
  desk      ServiceDesk @relation(fields: [deskId], references: [id], onDelete: Restrict)
  guest     DeskGuest   @relation(fields: [guestId], references: [id], onDelete: Restrict)
  @@id([deskId, guestId])
  @@index([guestId])
  @@map("service_desk_entry")
}
```

Notes:
- Every `ON DELETE` here is `Restrict`. A project is never deleted, so a desk is never deleted.
- The portal plan adds `guest_sign_in_code` and `guest_session` (FK to `desk_guest`), the webhook plan `desk_webhook_key` and
  `desk_webhook_ticket` (FK to `service_desk`), each in its own later migration. Neither alters these three tables.

### activities-api: migration `20261221120000_desk_tickets`

```sql
ALTER TABLE activity ADD COLUMN "ticketGuestId" TEXT;
ALTER TABLE activity ADD CONSTRAINT activity_ticket_shape CHECK (
  "ticketGuestId" IS NULL
  OR ("hostApp" = 'projects' AND "hostType" = 'project' AND type = 'task'
      AND length("ticketGuestId") BETWEEN 1 AND 64)) NOT VALID;
ALTER TABLE activity VALIDATE CONSTRAINT activity_ticket_shape;
CREATE INDEX activity_ticket_list ON activity ("hostId", "createdAt" DESC) WHERE "ticketGuestId" IS NOT NULL;

CREATE FUNCTION activity_ticket_mark_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW."ticketGuestId" IS DISTINCT FROM OLD."ticketGuestId" THEN
    RAISE EXCEPTION 'activity_ticket_mark_immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER activity_ticket_mark_immutable BEFORE UPDATE ON activity
  FOR EACH ROW EXECUTE FUNCTION activity_ticket_mark_immutable();
```

Notes:
- A ticket a colleague opens keeps the colleague as author (AC-6.5). `authorUserId` stays `NOT NULL` in this plan. A null author
  (a ticket a guest or an application opened) and a guest uploader are introduced by the portal plan's migration
  `…_desk_ticket_authors`, which is where they first occur.
- An existing migration is never edited. The CHECK uses `NOT VALID` then `VALIDATE` (ADR 20261119 data-move rule).

---

## API contracts

All errors are RFC 7807 with `code`. Request bodies are strict, so an unknown member is a validation error. projects-api answers
validation errors with **400 `validation_failed`**, and activities-api with **422** (each service's `validationHook`, unchanged).
Dates are ISO 8601.

### projects-api: desk management (user JWT; `projects:access` to read, `project:manage` for the entity to write)

```
GET    /projects/{id}/desk                       → 200 DeskView (ETag "<version>") | 404 desk_not_found | 404 project_not_found
POST   /projects/{id}/desk                       {defaultAssigneeId}                → 201 DeskView (ETag "<version>")
PATCH  /projects/{id}/desk         If-Match      {active?: boolean, defaultAssigneeId?: string} (≥ 1 member) → 200 DeskView (ETag "<version>")
POST   /projects/{id}/desk/guests                {email, name?}                     → 201 GuestAdded (ETag "<version>")      R-D33
DELETE /projects/{id}/desk/guests/{guestId}                                         → 200 GuestRemoved (ETag "<version>")    R-D33, was 204
```

```ts
type DeskView = {
  id: string; projectId: string; active: boolean;
  activatedAt: string; deactivatedAt: string | null;
  defaultAssignee: { id: string; name: string | null; onProject: boolean | null };   // AC-1.6
  guests: DeskEntry[];                         // current entries only, sorted by label (removed/erased are not listed)
  version: number;
  may: { manage: boolean };
};
type DeskEntry = { guestId: string; email: string; name: string | null; addedAt: string };
type GuestAdded = { entry: DeskEntry; version: number };     // R-D33: the desk's version after this add
type GuestRemoved = { version: number };                     // R-D33: the desk's version after this removal

// R-D32: any desk write except deactivation, on a closed or cancelled project (P10)
type ProjectNotOpen = {
  type: string; title: string; status: 409; detail: string; instance: string;
  code: "project_not_open"; state: "closed" | "cancelled";
};
```

R-D33: every desk answer that carries the desk's version also sets `ETag: "<version>"` (projects-api's `etag()`). The value is
the `version` in the body.

The portal plan adds `accessEmail` to the `POST …/guests` answer, beside `entry` and `version` (R-D33). The webhook plan adds the key member to `DeskView` and three key
routes. Both additions are additive response members, read only by the projects-ui of the same plan.

R-D32 rewrites this table so that each row gives the full order. Two things are new:
- `409 project_not_open` (P10).
- The strict body is now listed first. projects-api's route schema refuses it (`validationHook`) before the handler reads
  anything, so `400 validation_failed` can never come after a `409`, as the earlier table suggested.

Every write starts with: 400 `validation_failed` (the body); 404 `project_not_found`; 403 `forbidden` (no `project:manage`) or
403 `out_of_scope` (another entity), with nothing changed (AC-1.3). Each route then continues as follows.

| Route | Then, in order |
|---|---|
| `POST desk` | 409 `desk_exists`; 422 `internal_project` (AC-1.4); 409 `project_not_open` (closed or cancelled, AC-1.1; R-D32: was `project_closed`); 422 `assignee_not_on_project`; 503 `teams_unavailable`. In the transaction: the project-row re-check (409 `project_not_open`), then the unique `projectId` (409 `desk_exists`) |
| `PATCH desk` | 428 `precondition_required` comes right after the body check and before any read, as in `loadForWrite`. After authorization: 404 `desk_not_found`; **409 `project_not_open` when the project is closed or cancelled and the body is anything other than exactly `{active: false}`** (R-D32, AC-1.10); 409 `version_conflict`; and only with `defaultAssigneeId`, 422 `assignee_not_on_project` and 503 `teams_unavailable`. In the transaction, except for a deactivation: the project-row re-check (409 `project_not_open`), then the compare-and-set on the desk's `version` (409 `version_conflict`). Deactivating is allowed whatever the project's state (AC-1.11). Reactivating is not (R-D32: the earlier "deactivate and reactivate are allowed whatever the project's state" is withdrawn) |
| `POST guests` | 404 `desk_not_found`; **409 `project_not_open`** (R-D32, AC-1.10); 409 `desk_inactive`; 422 `domain_not_allowed` (AC-2.2); 409 `already_listed` (current entry, compared ignoring case, AC-2.3). In the transaction: the project-row re-check (409 `project_not_open`). A removed entry is re-opened in place (same guest id, `removedAt` cleared) |
| `DELETE guests/{guestId}` | 404 `desk_not_found`; **409 `project_not_open`** (R-D32, AC-1.10); 404 `guest_not_listed` (no current entry). In the transaction: the project-row re-check (409 `project_not_open`) |

Why `project_not_open` comes where it does (R-D32):
- **After authorization**, so the order of AC-1.3 holds.
- **Before `version_conflict`.** No retry can succeed while the project stays closed, so a stale page is not sent through a
  reload only to be refused afterwards. The transaction runs its checks in the same order: project-row re-check, then
  compare-and-set. Closing a project does not change the desk's `version`, so a card loaded before the close still holds a
  current one, and this 409 is what such a card receives.
- **Before `desk_inactive`.** The remedy that `desk_inactive` implies, reactivating, is itself refused on such a project.
- **Before `guest_not_listed`.** It is the more general fact, and on a closed project the answer then says nothing about whether
  a given guest id is on the list.

Each write that changes `service_desk` bumps `version`, including adding and removing entries. The ETag then tells a second open
page that the list changed. A guest write answers the version it produced (R-D33, P11). A refused write bumps nothing (R-D32). Re-adding an address uses `INSERT … ON CONFLICT (email) WHERE email IS NOT NULL DO NOTHING RETURNING`, so an
address whose guest was erased becomes a new guest (the erasure plan's AC-9.4 relies on it).

### projects-api: `POST /activity-host/v1/resolve` (existing; for activities-api)

The request's `related` is now read (today ignored, `activity-host.test.ts` "ignores `related`"). Items
`{type: "guest", id, parentId: <projectId>}` are answered as:

```ts
related: [{ type: "guest", id, parentId, label: string, href: null,
            guest: { state: "listed" | "removed" | "erased", name: string | null, email: string | null } }]
```

- `listed` means a current entry on the project's **active** desk.
- `removed` means the entry was removed, or the desk is inactive.
- `erased` means the guest was erased: `label: ""`, name and email null. Set only once the erasure plan ships.
- An id with no entry on that project's desk is omitted. activities-api treats it as unknown.
- `label` is the entry's name on that project's desk, else the guest's email (AC-2.9).

### activities-api: changes to user routes (user JWT; unchanged access model)

- `POST /activities` gains optional `ticketOwnerGuestId: string` (1..64).
  - Allowed only with `projectId` and `type: "task"`, else 422 `field_not_allowed`.
  - activities-api adds `{type:"guest", id, parentId: projectId}` to the resolve. It requires `guest.state === "listed"`, else 422
    `guest_not_on_desk` and nothing is written (AC-6.5).
  - A host that cannot answer gives 503 `host_unavailable`.
- `PATCH /activities/{id}` is unchanged and strict. `ticketOwnerGuestId` is not a member, so 422 (AC-6.6). The trigger is the
  second wall.
- `GET /tasks` and `GET /activities` gain `ticket=only` (A13, AC-6.2).
- `ActivityView` gains
  `ticket: { owner: { guestId: string, state: "listed"|"removed"|"erased"|"unknown", name: string|null, email: string|null } } | null`
  (AC-6.1, AC-6.3). The `author` and `FileView` changes for guest-opened tickets are in the portal plan.

`src/activities/access.ts` `HostSession` keys `related` by `type/parentId/id` (today `type/id`). The same guest id under two
projects carries two different entry names. `src/hosts/registry.ts`: the projects host gets `relatedTypes: ["guest"]`, and
`RelatedType` gains `"guest"`. The `wireRelated` schema in `src/hosts/client.ts` gains `"guest"` in its `type` enum, the optional
`guest` object, and `href: z.string().nullable()` (a guest has no page in Operai; contacts and deals still send a string).

Consumers: `projects-ui/src/lib/activitiesApi.ts` types (`ticket`). crm-ui is unaffected: a CRM activity is never a ticket (CHECK).

### Environment (secrets only in each service's uncommitted dotenv file; `.envrc` holds `op read` references only)

| Service | Variable | Rule |
|---|---|---|
| projects-api | `ALLOWED_SIGNUP_DOMAINS` | Same value as auth's (env-doctor `SHARED_VARS`). Required. Not a secret |

---

## UI surface

**projects-ui** (loads `operai-ui/docs/building-pages.md` and `design-system.md` first; strings en + `it: typeof en`):
- **Desk card** on `ProjectDetailPage`, beside TeamCard and TasksCard:
  - Activate (FormDialog; default assignee picker over the project's people, PM proposed, AC-1.2).
  - State and Deactivate/Reactivate (ConfirmDialog).
  - Default assignee, with a warning Banner when `onProject === false` (AC-1.6).
  - Guest list with Add (email, optional name) and Remove; each entry shows its name, else its email (AC-2.9).
  - An internal project shows no Activate (AC-1.4).
  - Write controls follow `/scope` `manage`.
  - **R-D32:** on a closed or cancelled project, the only control the card offers is **Deactivate**, on an active desk.
    Reactivate, Change (the default assignee), Add guest and Remove are not offered, and the status shows the closed note.
    If the project closed while the card was open, a `409 project_not_open` shows an alert and the card reads the project and
    the desk again. The design maps this refusal by its wire code, which is `project_not_open` (P10), not `project_closed`.
  - **R-D33:** after Add or Remove, the card takes the desk's `version` from the answer instead of reading the desk again.
  - The key panel is added by the webhook plan, the access-email failure message by the portal plan.
- **Ticket mark:**
  - `StatusBadge`-style "Ticket" badge on TaskCard (board), TaskDrawer, TasksCard rows and My tasks rows (AC-6.1).
  - The drawer shows the owner: name, else email (AC-6.3, AC-2.9), or "Former guest" for the `erased` state (the label exists
    from this plan, because the contract has the state; the erasure plan proves it, AC-9.2).
- **Board filter:** "Tickets only" toggle, `ticket=only` (AC-6.2).
- **TaskFormDialog:**
  - when the project has an active desk, an optional "Ticket for" picker over the desk's current entries (AC-6.5);
  - when a ticket is edited, the picker is read-only (AC-6.6).

---

## Test strategy

**Scratch databases, never the dev ones.**
- projects-api forces `projects_test` (`src/test-support/env.ts`).
- activities-api forces `activities_test`.
- A root `bun test <filter>` is never used.
- Every DB-backed test file this plan adds asserts at load that the database name ends in `_test` (a small guard added where
  missing).
- The e2e runs against the dev stack, as every journey in `shell/e2e` does, and creates its own projects, desks and guests with
  `E2E …` names.

**Levels:**
- **unit:** pure functions (domain matcher, label rule).
- **integration:** Hono app + real Postgres `_test` + stubbed peers.
  - projects-api stubs auth (teams, authz) with in-process fakes that record calls.
  - activities-api uses the existing host stub with a projects host answering `related` guest.
- **contract:** byte-identical shared copies through `scripts/check-shared-copies.ts`.
- **component:** vitest + Testing Library in projects-ui.
- **e2e:** `shell/e2e/service-desk.spec.ts` covers the Operai side.

| AC | Level | Test file : what proves it |
|---|---|---|
| AC-1.1 | integration + e2e | `projects-api/src/desk/desk.routes.test.ts`: POST desk on client project → 201 active, assignee stored; (R-D32) closed and cancelled → 409 `project_not_open` with `state` and no desk row, also when the project is closed between the check and the insert (the held-lock pattern of `terms.test.ts`); `service-desk.spec.ts`: activate from the card |
| AC-1.2 | component | `projects-ui/src/components/DeskCard.test.tsx`: activate dialog preselects `projectManagerId` |
| AC-1.3 | integration | `desk.routes.test.ts`: each desk write (activate, deactivate, reactivate, change default assignee, add entry, remove entry) without `project:manage` → 403 `forbidden`, other entity → 403 `out_of_scope`; desk row, `version` and entries unchanged. (The key writes are the webhook plan's AC-7.13) |
| AC-1.4 | integration + component | `desk.routes.test.ts`: internal project → 422 `internal_project`; `DeskCard.test.tsx`: no Activate |
| AC-1.5 | integration | `desk.routes.test.ts`: PATCH `defaultAssigneeId` to someone on the project → 200, stored, GET shows the new one; the PATCH makes no outbound write (tickets already open keep their assignee). "Tickets opened afterwards go to the new one" is proven where a desk opens tickets: the portal plan's AC-5.4 row and the webhook plan's AC-7.2 row (see § Proposed spec amendment) |
| AC-1.6 | integration + component | `desk.routes.test.ts`: assignee removed from team → GET shows `onProject:false`, stored id kept, `teams` down → `null`; `DeskCard.test.tsx`: banner. (The annotation, that nobody can pick another on a closed or cancelled project, is the AC-1.10 row's `defaultAssigneeId` test) |
| AC-1.8 | integration | `desk.routes.test.ts`: deactivate changes only the desk row and makes no outbound call; `activities-api/src/activities/view.ticket.test.ts`: host answers `removed` (inactive desk) → ticket still listed on the board with its mark, owner label and fields unchanged |
| AC-1.9 | integration | `desk.routes.test.ts`: deactivate then reactivate → the same current entries; the resolve answers them `listed` again. (The guest side is the portal plan's AC-3.1 and AC-3.8 rows, on a reactivated desk) |
| AC-1.10 | integration + component | (R-D32) `desk.routes.test.ts` and `desk.guests.test.ts`, `it.each` over `closed` and `cancelled`. **One test per refused action**, each answering 409 `project_not_open` with `state`, with the desk row, `version` and entries unchanged: (1) reactivate, `PATCH {active:true}` on a deactivated desk; (2) change the default assignee, `PATCH {defaultAssigneeId}` to someone on the project, which also makes no teams read; (3) add an entry, `POST …/guests`; (4) remove an entry, `DELETE …/guests/{guestId}`. **Order:** a stale `If-Match` on a closed project → `project_not_open`, not `version_conflict`; an add on a closed project's deactivated desk → `project_not_open`, not `desk_inactive`; a person without `project:manage` → 403 first (AC-1.3); a mixed `{active:false, defaultAssigneeId}` → 409 with nothing changed. **Race:** a close holding the project row between the check and the write → 409 with nothing changed (the `terms.test.ts` pattern), for the add and for the reactivation. **Reopen:** after `closed → active`, the same four writes succeed. `DeskCard.test.tsx`: on a closed project only Deactivate is offered; a 409 `project_not_open` shows the alert and the card reads the desk again |
| AC-1.11 | integration + component | (R-D32) `desk.routes.test.ts`, `it.each` over `closed` and `cancelled`: on an active desk, `PATCH {active:false}` with a current `If-Match` → 200 `active:false` and `version` + 1, with no teams read; the `PATCH {active:true}` that follows → 409 `project_not_open`. `DeskCard.test.tsx`: Deactivate is offered on a closed project's active desk |
| AC-2.1 | integration + e2e | `desk.guests.test.ts`: add with and without name → 201; add on a deactivated desk → 409 `desk_inactive`; `service-desk.spec.ts` adds an entry |
| AC-2.2 | unit + integration | `projects-api/src/desk/domain.test.ts` (exact match, case, subdomain allowed); `desk.guests.test.ts`: welld.ch → 422 `domain_not_allowed` |
| AC-2.3 | integration | `desk.guests.test.ts`: `A@X.com` then `a@x.com` → 409 `already_listed` |
| AC-2.7 | integration | `desk.guests.test.ts`: removal writes only `removedAt` and makes no outbound call; the resolve answers the removed guest `state: removed` with the entry's name as label; `view.ticket.test.ts`: the removed owner's ticket unchanged |
| AC-2.9 | unit + integration + component | `projects-api/src/desk/ownerLabel.test.ts` (name, else email; erased → former); `desk.guests.test.ts`: resolve `label`; `projects-ui/src/components/TaskDrawer.ticket.test.tsx`; `DeskCard.test.tsx`: list entry label |
| AC-6.1 | integration + component + e2e | `activities-api/src/activities/view.ticket.test.ts`: `ticket` set on board and `/tasks?assignee=me`; `TaskCard.test.tsx` badge; `service-desk.spec.ts`: ticket on board and in My tasks |
| AC-6.2 | integration + component | `activities-api/src/tasks/tasks.routes.test.ts`: `ticket=only`; `TaskBoard.test.tsx` toggle |
| AC-6.3 | integration + component | `view.ticket.test.ts`: owner from host `related`, keyed per project (same guest, two names on two projects); `TaskDrawer.ticket.test.tsx` |
| AC-6.4 | integration | `activities-api/src/activities/rules.ticket.test.ts`: the activities US-3/US-10 matrix run on a ticket gives the same answers as on a task. (The portal plan re-runs it on a ticket with a null author, which first exists there) |
| AC-6.5 | integration + e2e | `activities-api/src/activities/activities.ticketOwner.test.ts`: listed → 201 with mark; removed/erased/unknown → 422 `guest_not_on_desk`; CRM → 422; `service-desk.spec.ts`: a colleague opens a ticket for a listed guest, who shows as its owner. (That the guest sees it is the portal plan's AC-4.1) |
| AC-6.6 | integration | `activities.ticketOwner.test.ts`: PATCH with `ticketOwnerGuestId` → 422; direct SQL UPDATE either way → trigger error |

**Mapped: 21 / 21** (R-D32 adds AC-1.10 and AC-1.11). Every AC has at least one test that can fail.

Further checks:
- `scripts/check-shared-copies.ts` adds the group `allowedDomain` (auth ↔ projects-api).
- **R-D33** in `desk.guests.test.ts`:
  - `POST …/guests` answers `{entry, version}`, and `DELETE` answers `200 {version}`;
  - each answer's `ETag` is `"<version>"` and equals the next `GET`'s;
  - a `PATCH` with that version as `If-Match` → 200, not 409;
  - a refused add or remove bumps nothing.

  `DeskCard.test.tsx`: an Add followed by a Deactivate sends the add's version, with no `GET` in between.
- **R-D32**, the existing terms tests stay green after `assertProjectOpen` moves to `src/projects/projectState.ts`
  (`terms.test.ts` "refuses a %s project: 409 `project_not_open`").
- `mise run env:doctor` stays green on the production templates.
- projects-ui `catalogGaps` and the hardcoded-copy scan stay green (repo convention; the criterion over every service desk screen,
  AC-8.1, is the portal plan's).

---

## Risks

| # | Risk | Mitigation / early check |
|---|---|---|
| R3 | HostSession `related` keyed by `type/id` gives a guest under two projects the wrong label | Key changes to include `parentId`; covered by the test of AC-6.3 |
| R11 | *(split)* Entries added while only the base is live get no access email: the email (the portal's AC-2.4) is sent from the portal plan on, and only at add time | A decision for the user at the portal's plan gate; see the portal plan's R11. Until then, a manager who adds a guest knows no email is sent (the base's card says nothing about access) |
| R12 | *(split)* The default assignee has no ticket to receive until the portal or the webhook ships: a colleague's ticket defaults to the caller (D18) | Expected; the AC-1.5 annotation proposed below. The card still records and checks the assignee |
| R13 | The `erased` state and the erased `desk_guest` shape ship before anything sets them | Inert by construction (CHECK and partial index hold for non-erased rows); the reason is the strict `wireRelated` enum (P8) |
| R18 | *(split; R-D32; for the portal and webhook gates, not decided here)* Does a desk on a closed or cancelled project still take tickets from guests and applications? D32 covers only the managers' writes. What the repo shows: the portal's AC-5.10 and the webhook's AC-7.6 already refuse a guest's and an application's ticket there, and their plans answer `409 project_closed`. The base's manager routes now answer `409 project_not_open` (P10) | At the portal and webhook gates, confirm that AC-5.10 and AC-7.6 still hold under D32, and choose whether their guest and application routes keep `project_closed` or take `project_not_open`. The base keeps `project_not_open` for its manager routes, whichever they choose. The design's closed note ("the desk takes no new tickets") relies on those two ACs |
| R19 | *(split; R-D32; security; for the webhook gate, not decided here)* D32 names four manager writes. The webhook key's generate, rotate and revoke (webhook AC-7.12, AC-7.13) are not among them, and the webhook plan was written before D32. **Revoking a key must stay possible whatever the project's state.** A closed project can be reopened (`closed → active`), so a key that could not be revoked while the project was closed would open tickets again after the reopen. On a cancelled project, a manager who believes a key leaked must still be able to retire it | At the webhook gate: allow revocation in every project state, as deactivation is allowed (AC-1.11), and test it on a closed and on a cancelled project. Whether generating or rotating a key there is refused is left to that gate |
| R20 | *(split; R-D32; personal data; for the portal gate, not decided here)* D32 refuses removing a list entry on a closed or cancelled project, while the portal's AC-5.9 lets the desk's guests keep reading the desk and its tickets there. A guest who should lose access, for example because they left the client, can then be cut off only by deactivating the whole desk (AC-1.11 and the portal's AC-1.7, which cuts every guest) or by an erasure. On a cancelled project the deactivation is final | Recorded, not decided. At the portal gate, either accept this or ask the user to exempt removal from D32, which is a spec change |

---

## Security

**Security-sensitive: YES.** The base stores personal data of non-employees (a guest's email address and an optional name),
exposes it to every `projects:access` holder through the task view, and adds a refusal rule on email domains. It adds no external
principal, no cookie, no upload and no new scope.

Recommend an `owasp-reviewer` pass at the **standard** tier, in parallel with QE. The frontier review the S1 plan asked for covers
the external principals, which are in the portal and webhook plans. Surfaces:

1. `projects-api/src/desk/desk.routes.ts`, `desk.guests.ts`: `project:manage` and entity scope on every write, IDOR on `guestId`
   across desks and projects, `If-Match`, the domain matcher (case, subdomains, IDN look-alikes) and email normalisation.
2. `projects-api/src/activity-host/*`: the `related` guest answer (only the asked project's desk, no address for an id without an
   entry there).
3. `activities-api` `POST /activities` `ticketOwnerGuestId` (host check as the caller, fail closed), the immutability trigger, and
   the view's `ticket.owner` (no guest data on CRM activities).
4. (R-D32, R-D33) `desk.routes.ts`, `desk.guests.ts` again:
   - every manager write except deactivation refused on a closed or cancelled project;
   - the re-check under the project-row lock, so a concurrent close cannot let a refused write through;
   - the body rule that admits only an exact `{active: false}`;
   - the version answered by guest writes (`RETURNING`, never a re-read).

   No new principal or data. R19 (revoking a webhook key in every project state) and R20 (a guest who cannot be removed on a
   closed project) go to the webhook and portal reviews.

---

## Delivery order

Each step is green on its own.

1. **activities-api:** migration, view (`ticket`), `ticket=only`, related guest (registry, `wireRelated`, HostSession key),
   `ticketOwnerGuestId` on `POST /activities`. A projects-api that does not answer `related` yet makes every guest `unknown`, so
   `POST` with an owner answers 422 and nothing breaks.
2. **projects-api:** migration, desk routes, resolve `related`, `ALLOWED_SIGNUP_DOMAINS` (env-doctor `SHARED_VARS`, shared copy
   `allowedDomain`). A person sets `ALLOWED_SIGNUP_DOMAINS` on production projects-api before this deploy. The routes include the
   closed-project rule with `assertProjectOpen` moved to `src/projects/projectState.ts` (R-D32), and the versioned guest answers
   (R-D33).
3. **projects-ui:** Desk card, mark, filter, owner picker. The card includes the closed-project controls (R-D32) and takes the
   version from the guest answers (R-D33). It ships after step 2, so it never meets a `204` from `DELETE …/guests`.

Each app's changeset goes with its step.

---

## Decisions (delegated, recorded)

- **reinterpretation:** a desk refuses new entries while deactivated (409 `desk_inactive`) so that AC-2.4 (portal) holds for every
  entry.
- **reinterpretation:** a ticket a colleague opens for a guest (AC-6.5) needs the guest listed on an **active** desk.
- **assumption:** a guest's list name is per desk (A8). The owner label uses the entry on the ticket's own desk.
- **delegated (caller, 2026-12-22; R-D32):** the closed-project refusal uses projects-api's existing code `project_not_open`,
  not the designer's `project_closed`, and activation's refusal changes with it (P10).
- **reading (R-D32):** on a closed or cancelled project, a `PATCH` is accepted only when its body is exactly `{active: false}`. A
  mixed body is refused as a whole, so that "nothing changes" (AC-1.10) holds for each of its parts (P10).

---

## Proposed spec amendment

- **AC-1.5 (annotation, as AC-1.9 has).** *The AC says:* "tickets opened afterwards go to the new one". *What the split shows:* in
  the base, the only tickets are opened by a colleague, whose assignee defaults to the caller (D18 covers guest and application
  tickets only). No base ticket is assigned by the desk, so this half cannot be observed in the base. *Proposed annotation:*
  "*(That tickets opened afterwards go to the new default assignee is observed when a guest or an application opens a ticket: see
  AC-5.4 in `service-desk-portal` and AC-7.2 in `service-desk-webhook`.)*" The plan tests that reading: the base proves the change
  is stored and touches no open ticket; the portal and webhook plans prove the assignment after a change.
  *Applied:* the spec carries this annotation since its re-approval on 2026-12-22.

---

## Envelope

Accepted in the spec's frontmatter (`specs/20261221-service-desk/spec.md`, `envelope:`).

---

## ADR candidates

- **C3:** A guest's identity (email, name) lives only in projects-api; activities-api and notify-api hold an opaque guest id or
  nothing, so erasure is one transaction. *Rejected:*
  - copying the owner's email or name onto the task;
  - notify-api keeping the address in `email_delivery` for the guest templates.

  Path `docs/adr/20261221-a-guests-identity-lives-only-in-projects-api-and-other-services-hold-an-opaque-guest-id.md`. Plan § P4.
  It first lands here (activities-api's opaque `ticketGuestId`); the portal plan applies its notify-api half.

C1 (the guest principal), C4 (the system caller into activities-api) and C5 (the standalone portal) are in the portal plan, C2 (the
webhook key) in the webhook plan.

## Glossary candidates

- **list entry**: one address on one desk's list, with an optional name per desk; removed, never deleted (A6, A8).

## Self-critique

One pass with the plan.md checklist. Fixed:
- AC-1.5 had no base test for its "opened afterwards" half (the S1 test used a portal create). The base maps what it can observe
  and proposes an annotation instead of planning around the gap.
- AC-1.8 and AC-2.7 relied on an activities-api fake that projects-api no longer has in the base; they now assert "no outbound
  call" and check the ticket on the activities side.
- `wireRelated` declares `href: z.string()`; the guest item sends `href: null`, so the schema change now says `nullable()`.
- The `POST …/guests` answer is a schema, not prose (`{entry}` here, `accessEmail` added by the portal).

Kept deliberately: security flag YES (personal data of non-employees), at standard tier; the erased shape in the base migration.

Amendment pass (R-D32, R-D33, 2026-12-22), one pass over the changed sections:
- Fixed: the refusal table listed `400 validation_failed` after a `409`, which projects-api's route schema makes impossible. The
  order is now stated route by route.
- Fixed: the activation refusal and the new rule used different codes; both are now `project_not_open`.
- Fixed: a mixed `PATCH` body had no answer on a closed project; it is now refused as a whole.
- Kept deliberately: deactivation takes no project lock, because it is allowed in every state.
- Kept deliberately: the guest and application side of a closed project (R18), the webhook key (R19) and the guest who cannot be
  removed (R20) are recorded for their own gates, not decided here.
