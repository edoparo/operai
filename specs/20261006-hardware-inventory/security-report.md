---
spec: 20261006
stage: security
date: 2026-12-23
revision: ccbf9dc72d6ea78c6f138bd6c3387dbeb9cf3636
scope: full
verdict: PASS WITH NOTES
trace_verdict: PASS
supersedes: the 2026-10-08 review recorded in .forge/runs/2026-10-08T11-40-00Z-orchestrate-015-hardware-inventory.json (FAIL)
rounds: round 1 at 2abe37eb (PASS WITH NOTES), round 2 at ccbf9dc7 (PASS WITH NOTES)
---

# Security review: hardware inventory (OWASP Top 10, rigor production)

Revision `2abe37ebb8410db7109d158f35428dc899a5675e`, read from a `git archive` extract; nothing in the repo changed.
Scope: `inventory-api`, `inventory-ui`, the auth parts it depends on, the specs, ADRs and QE round 1. Previous verdict: FAIL (2026-10-08).

**Verdict: PASS WITH NOTES.** 0 critical, 0 high, 0 medium, 7 low, 6 info. M1 and M2 are fixed or reduced to a low residual; L4 and L5 still stand as low; L6 is closed.

## 1. The 2026-10-08 findings

| ID | Status | Evidence |
|---|---|---|
| M1 unbounded fiscal-year close | Mostly fixed; low residual L1 | `close.repo.ts:59` refuses `year > currentYear()` (409 `year_in_future`); `rollForward.ts:286-295` `isClosable` closes only the year after the last closed one (or the first), never a future one; list flag and route share it; runs under the entity advisory lock. The current year can still be closed on any day. |
| M2 soft-deleted user keeps permissions | Fixed | `auth/src/authz/resolve.routes.ts:118-131` returns no permissions for a soft-deleted caller; inventory-api answers 403 on gated routes (30 s authz cache keyed on `(sub, perm_epoch)`). `/me/*` residual: I4. |
| L4 future dates | Stands (L2) | see L2 |
| L5 self-assignment | Stands (L3) | see L3 |
| L6 `X-Forwarded-For` rate-limit key | Closed | auth `callerAddress` (`auth/src/system/serviceToken.routes.ts:133`) takes the rightmost XFF entry; system routes verify first and count per verified service (ADR 20261112); the directory route limits by caller `sub`. |

## 2. Findings since the last review

### Low

- **L1 [A04] The current fiscal year can be closed on any day.** `fiscal-years/close.repo.ts:59-65`, `rollForward.ts:283-295`; QE F3 reproduced it. A `ledger:manage` holder closing the open year early (irreversible, AC-8.7) makes every later dated write for that year 409 `fiscal_year_closed`. Mitigated by `CloseYearDialog`, the narrow capability and strict sequence. Fix: an owner rule — refuse before 1 January of the next year, or add a typed confirmation — recorded in the spec.
- **L2 [A04] Future and far-future dates accepted (L4 carried over).** `ledger/dispose.schemas.ts:19` (`isoDate()`, up to 2999-12-31), `assets/register.schemas.ts:33` and `assets/edit.schemas.ts` (`isoDate("2000-01-01")`). A mistyped `disposedOn: 2062-01-01` disposes now and keeps the book value until 2062; `purchaseDate: 2999-01-01` registers an asset that never depreciates in the current years. Integrity only, actor holds the capability, UI defaults to today. Fix: refuse `disposedOn > today` inside the transaction and `purchaseDate > today` (or today + 1 year) on register and edit, 422 `date_in_future`.
- **L3 [A01/A04] A manager can assign an asset to themselves (L5 carried over).** `assignments/assignments.routes.ts:~120-124` never compares `assigneeUserId` with the caller; the assignee then confirms through `/me/assignments/{id}/confirm`. No segregation of duties; the history shows both events by one person. Fix: 422 `self_assignment`, or a recorded spec decision with the events marked.
- **L4 [A09] Office changes leave no audit trail.** `offices/offices.routes.ts` create, rename, entity move, archive and restore write no event (`asset_event` is keyed to an asset; only `assigned_to_office` is recorded). Fix: log actor and changed fields at minimum, or an append-only `office_change` table.
- **L5 [A04/A08] Reminder pushes carry no `idempotencyKey` and failures retry forever.** `lib/notify.ts:139` sends no key (ADR 20261117 notify-api requires one on a retried route); `assignments/reminders.ts:76,93` gives the claim back after any failure, so a push accepted after the 5 s timeout is sent again every 15 minutes, and a permanent refusal (e.g. missing `emails.send`, I3) retries every tick for up to 200 assignments. Fix: `idempotencyKey: "reminder:<assignmentId>:<reminderCount+1>"` plus a back-off (no retry of one assignment within an hour, or a failure count).
- **L6 [A02/A05 defence in depth] TRUNCATE not blocked on the Tier 1 tables (QE F4).** `prisma/migrations/20261008122143_init/migration.sql:255-280` has row-level `BEFORE UPDATE` / `BEFORE DELETE` triggers on `depreciation_rule`, `fiscal_year`, `asset_year_figure`, `asset_event`; row triggers do not fire on TRUNCATE. Unreachable from the application (no SQL path with caller input; nothing issues TRUNCATE) and the table owner could remove triggers anyway, so a guard against an operator slip, not a privilege boundary; auth's legal-entity registry already has `BEFORE TRUNCATE`. Fix (new migration): a statement-level `BEFORE TRUNCATE` trigger on all four tables calling `inventory_append_only()`, a real-Postgres test, and ideally a non-owner runtime role.
- **L7 [A06] Dependencies (QE F1, F2).** `cross-spawn@7.0.6` (critical, Windows-only, GHSA-ghv9-86vm-4v8m) in `inventory-api/bun.lock` via `prisma > @prisma/dev > foreground-child`, CLI only; `.changeset/bun-services-cross-spawn-d13.md` does not select inventory-api. `exceljs ^4.4.0` is a runtime dependency used only by the operator script `scripts/legacy/sheet.ts`, pulling `unzipper@0.10.14` (zip slip in extract APIs exceljs does not call) and `uuid@8`; the image ships only `src` and `prisma`. Fix: move `exceljs` to `devDependencies`; add inventory-api to the Prisma tooling bump. Hygiene, not reachable at runtime.

### Info

- **I1 [A01]** `GET /offices` `assetCount` is cross-entity — by design (an office's entity is information only, owner 2026-11-18), aggregate only.
- **I2 [A05]** The error handler returns `err.message` as `title` for non-500 errors (`src/index.ts:112`); 500s are generic and `detail` hidden outside `NODE_ENV=development`. `env.ts` defaults `NODE_ENV` to `development`: make sure Railway sets `production` (the Dockerfile does). No leak found.
- **I3 [A05 operations]** `auth/.env.example:169` still shows `inventory-api` with `notifications.push` only; `infra/README.md:443` correctly says `notifications.push emails.send`. Without `emails.send` in production every reminder is refused and L5 becomes a retry storm. Fix the example and let env-doctor assert the scope.
- **I4 [A07]** A soft-deleted user can use `/me/*` until the JWT expires — the accepted residual of ADR 20260714; reach limited to the person's own assignments, no price or entity data.
- **I5 [A03]** The XLSX export (`inventory-ui/src/lib/yearWorkbook.ts:98-100`) writes user text as plain string cells (shared strings, never formulas); same in `InvoiceFilePanel.tsx`. No `dangerouslySetInnerHTML`, `innerHTML` or `eval` in inventory-ui; the invoice URL opens with `noopener` and `tab.opener = null`.
- **I6 [A05]** `/docs` and `/openapi.json` are public, no per-route rate limits, no `secure-headers` — as the other suite services; JSON only, Bearer auth; the only throttle is 20 pending uploads per user per hour.

## 3. Area-by-area (no finding unless stated above)

- **Access control:** every route but `/health` and `/me/*` runs `jwtMiddleware` then `authzMiddleware`, attached per route in `createRoute({ middleware })`; capability absent 403, out of entity scope 404; `scopeFor` fails closed on unknown conditions; `GET /offices`, `/suppliers`, `/assets` filter by the union of entities; cancel and remind check capability and the asset's entity; `src/matrix.test.ts` pins the route inventory.
- **`/me/*`:** assignee checked on the verified `sub` (`me.repo.ts`, 404 with no leak), answer is a CAS on `pending` under the asset row lock, no price/entity/ledger field; holds for `./MyDevices` and `/devices`.
- **Authz cache:** 503 when `auth` is unreachable or unreadable, never a stale entry; `(sub, perm_epoch)`, 30 s TTL, swept.
- **JWT:** RS256 pinned, issuer and audience enforced, `sub` and `email` required, failure logs carry the code only.
- **Offices (US-14):** names 1-80 chars, unique ignoring case (`office_name_ci_key`); archive-vs-assign race closed by `FOR UPDATE` on the office; `asset_one_holder` and `ON DELETE RESTRICT` in the database; out-of-scope create or entity move 403, patch or archive 404.
- **Reminders (US-15):** in-process scheduler (off in tests and with `ASSIGNMENT_REMINDERS=off`), CAS claim on `lastReminderAt`; forced route capability- and scope-gated, 1 h cooldown, 409/502 correct; no money in the copy, description clipped to 200 characters, counts-only logs; the body is notify-api's fixed escaped `notification_notice` template.
- **Notify and the service token:** `serviceToken.ts` 5 s timeout, `redirect: "error"`, single flight, refresh 60 s early, secret never logged; `notify.ts` retries a 401 once; origin bound to `inventory` (`systemAuth.middleware.ts:49`); `SERVICE_CLIENT_SECRET` ≥ 32 characters; URLs from validated env, no user-controlled fetch (no SSRF).
- **Invoice files and residency:** server-built keys `inventory/{entity}/{uuid}/{sanitised name}`; presigned POST `content-length-range 1..10 MiB`, pinned `Content-Type`, 60 s; uploader-only confirm with HEAD, discarded on mismatch; presigned GET 60 s with stored type/disposition, `no-store`, size and ETag re-checked at download; bidi-safe display name; never proxied; startup refuses a non-EU region or unlisted endpoint.
- **Suppliers:** capability- and scope-filtered, no raw SQL.
- **Legacy import script:** dry run by default; apply needs `--expected-opening-cents`, an empty or already-imported entity, an advisory lock and one transaction; workbook ≤ 5 MiB; report names sheet rows only; local path, operator credentials, not in the image.
- **User directory gate:** `asset:manage` in `DIRECTORY_GATE_PERMISSIONS`; rate-limited per `sub`, soft-deleted callers refused, optional `appId`; resource-key uniqueness pinned by a test.
- **Service client in auth:** `inventory-api` with `notifications.push emails.send` (README; see I3); verified-service limits; one identical 401.
- **Injection:** Prisma; raw SQL only as tagged-template `$executeRaw` with bound values; no `$queryRawUnsafe`, no shell, no string-built SQL; NUL bytes 400.
- **Logging:** method, path without query, status, duration; never bodies; events record the actor, `system:reminders` for automatic reminders; gap L4.
- **Money:** integer cents with `MAX_INT` bounds; strict `PATCH` bodies refuse `entity` and `currency`; `MANAGER_ONLY_FIELDS` checked against the asset's entity scope.

## 4. Verdict

**PASS WITH NOTES** — 0 critical · 0 high · 0 medium · 7 low · 6 info.

Suggested follow-ups, in order: L2 (refuse future dates), L5 with I3 (idempotency key and scope check for reminders), L6 (TRUNCATE trigger migration), then the owner decisions on L1 and L3.


# Round 2 (2026-12-23, at ccbf9dc72d6ea78c6f138bd6c3387dbeb9cf3636)

Read from git objects, no tracked file changed, tests not run. Scope: the diff 2abe37eb..ccbf9dc7 (inventory-api, `auth/.env.example`) plus a spot-check that nothing else moved; the fiscal-year, ledger and assignment-route files are unchanged.

**Verdict: PASS WITH NOTES.** 0 critical · 0 high · 0 medium · 5 low · 6 info. Nothing blocking.

## Round-1 findings re-checked

| Finding | Status | Evidence |
|---|---|---|
| L1 current fiscal year closable on any day (owner decision) | Unchanged, low | `fiscal-years/close.repo.ts:60` refuses only `year_in_future`; not in the diff |
| L2 future and far-future dates accepted | Unchanged, low | `ledger/dispose.schemas.ts`, `assets/register.schemas.ts` not in the diff; no `date_in_future` rule |
| L3 manager can assign to self (owner decision) | Unchanged, low | `assignments.routes.ts` not in the diff |
| L4 office changes unaudited | **Closed** | migration `20261223100100`: `office_change` with UPDATE/DELETE triggers (`inventory_append_only`) and a BEFORE TRUNCATE guard; rows written in the office write's transaction (`offices.routes.ts` create and patch); PATCH diffs against the row read `FOR UPDATE`; only `actorUserId`, no email or name; FK to `office` `ON DELETE RESTRICT`, no FK on the actor |
| L5 no idempotency key, retry forever | **Closed** (residuals R1–R3) | per-turn key, lease, back-off, clock moved after the push |
| L6 TRUNCATE not blocked | **Closed** for the application; an operator-slip guard, not a privilege boundary | statement-level BEFORE TRUNCATE on the five tables, also fired on a cascaded child; see R5 |
| L7 dependencies | **Half closed** | `exceljs` is a devDependency, imported only by `scripts/legacy/*.ts`, absent from the `--production` image; `cross-spawn@7.0.6` (prisma CLI, Windows-only) still in `bun.lock:238` (R4) |
| I3 `auth/.env.example` | **Closed** | `inventory-api` entry reads `notifications.push emails.send` |

## New code

- **Idempotency key** (`lib/notify.ts`, `reminderCopy`): `reminder:<cuid>:<int>`, matches notify-api's `^[A-Za-z0-9._:-]+$` (`notify-api/src/system/notifications.schemas.ts:39-41`), about 40 of 200 characters; scoped by notify-api to the verified `sub` `system:inventory-api`, so no collision across assignments (cuid) or turns (integer), no suppression by another caller, and no user input in the key.
- **Lease CAS** (`reminders.ts` `remind`): `updateMany` on status, `lastReminderAt`, `reminderCount` and `reminderClaimedAt` as read, so two attempts never both hold the lease; a tick and a forced send cannot push at once (loser `lost_race`, route 409); the clock and count move only in the transaction that writes the history event, guarded by `reminderClaimedAt = leaseAt`, and a slow push whose lease expired fails its recording while notify-api answers the other attempt's push as a repeat; a crash or failed history write leaves the clock unmoved and the retry reuses the key.
- **Back-off**: 15 min, 1 h, then 4 h, set only by push or history failures, never by a user; capped, so automatic delivery is never suppressed indefinitely; forced send ignores and does not touch it; success resets it; logs `sent=N failed=N` and `error.name` only.
- **Migrations**: `inventory_no_truncate()` is plpgsql, not SECURITY DEFINER, no search_path-dependent object, fixed message with `TG_TABLE_NAME`; `20261223100000` additive (three columns, non-negative CHECK); `office_change.changes` holds office names, entity values and an archived flag (business data).
- **Error bodies**: `reminder_too_soon` and `reminder_not_sent` carry no row data; `retryAfterSeconds` is the only number.

## Findings

### Low
- **R1 [A04]** A forced send that meets a live lease (`reminders.ts:99`, `lost_race`) answers 409 `reminder_too_soon` with `retryAfterSeconds: 0`; no duplicate, UX only. Fix: a distinct `reminder_in_progress` with the remaining lease as `retryAfterSeconds`.
- **R2 [A04]** Lease and back-off times come from each replica's clock, not the database's; harmless at seconds of skew against a 5-minute lease, and a duplicate under large skew is still absorbed by the key. Optional: the database's `now()` in the CAS.
- **R3 [A09]** A repeat of the key is answered 200 before any address lookup, so an attempt whose email failed softly is not re-emailed; delivered in-app. Accepted residual (plan R-11).
- **R4 [A06]** `cross-spawn@7.0.6` remains in `inventory-api/bun.lock:238` (prisma CLI only); add inventory-api to the Prisma tooling bump.
- **R5 [A05]** `src/test-support/dbCleanup.ts` (trigger disable and wipe through `$executeRawUnsafe`, constant table names) ships in the image because the Dockerfile copies all of `src`; no production module imports it, and reaching it needs code execution that already holds the owner role. Hardening: exclude `src/test-support` from the image; a non-owner runtime role.
- L1, L2, L3 carried unchanged (owner decisions on L1 and L3 not yet recorded).

### Info
- I1 the key is per turn, not per attempt; a forced send between automatic turns shares the turn it becomes, and the next turn gets a new key — correct.
- I2 `reminderFailures` grows without bound and is only surfaced through `reminderRetryAt`; harmless.
- I3 `office_change.actorUserId` is a pseudonymous id without FK, retained for audit as the project's rule says.
- I4 `nextReminderAt` reflects the back-off; nothing new leaks to its readers.
- I5 env-doctor does not assert the `.env.example` scope; low value.
- I6 round-1 info on access paths unchanged; the only guarded-route change is the office PATCH, whose scope checks are unchanged.

**Round 2 verdict: PASS WITH NOTES** — 0 critical · 0 high · 0 medium · 5 low (R1–R5; L1–L3 carried) · 6 info.
