---
spec: 20261117
stage: security
date: 2026-12-22
revision: ab4d071f7c4615bb05560921b2e3fa9937ae001a
scope: full
verdict: PASS WITH NOTES
trace_verdict: PASS
supersedes: security-review.md and security-review-2.md
rounds: round 1 at 88a6348d (PASS WITH NOTES), round 2 at f93e14d3 (PASS WITH NOTES), round 3 at ab4d071f (PASS WITH NOTES, last section)
---

# Security report: legal-entities (OWASP Top 10, 2021), full scope, production rigor

Revision `88a6348dfc4ae5befd896f9bc182f38924b10e59` (= origin/main). Read-only static review: no server, test or database command.
Both earlier reviews were read in full: `security-review.md` (T46) and `security-review-2.md` (T70, the T76/D2/D3 delta, the D9 delta).
The code was judged as it is on main. The diff against the last reviewed feature-branch head (`536e45dd`) carries much unrelated code
(teams, accounting, hours, email layout, NUL guard, better-auth client-address settings); only the parts that touch the feature were read.

**Verdict: PASS WITH NOTES. `trace_verdict`: `"PASS"`.** No critical, high or medium finding in the feature's code. The one low is
dependency hygiene in lockfiles, not reachable at runtime. Every earlier finding is fixed or an accepted note. No authorization bypass,
injection, IDOR, mass assignment, value leak, SSRF or idempotency collision found.

## Counts

0 critical · 0 high · 0 medium · 1 low (S1, dependency hygiene) · 12 info (open or accepted notes of earlier reviews, plus O1 to O3).
Considered and not raised: the `bun audit` critical in notify-api (dev tooling only, under S1); the derived `Debug` on
`LegalEntityDetails` (latent only, F15).

## Status of every earlier finding at this revision

| Id | Was | Status at 88a6348d | Evidence |
|---|---|---|---|
| F1 | medium: IBAN change with no confirmation or alert | **Fixed as the owner decided.** No step-up, dual control or shorter session: owner-accepted (Non-goals) | Check route `auth/src/legalEntities/check.routes.ts:106-140` (own limiter, 16 KiB cap, read-only, no audit row); notice duty in the version's transaction `write.routes.ts:252-271`; recipients `notices/recipients.ts:20-67`; `LegalEntityForm.tsx` asks the check first and Confirm sends the checked body (`confirmProtected`, `:397-401`) |
| F2 | low: deleted person keeps access | **Fixed** | `coverage.ts:79-83` (`activeUserProfile`), used by `authorize` at `write.routes.ts:330-341` |
| F3 | low: no throttle, unpaged history | **Fixed** (limiter per replica) | `write.routes.ts:122-152,444-449,476-480`, `check.routes.ts`; default 10 saves per person per 10 min (`auth/src/lib/env.ts:163-165`); paging in `history.routes.ts`, `repo.ts` |
| F4 | low: committed test group guarded only by "registry empty" | **Fixed** (host guard); residual N3 | `testDb.ts:110-133` (`isLocalDatabaseHost`, `committedTransactionsSkipReason`) |
| F5 | low: import role, `updatedBy`, no way to check the IBAN | **Fixed** | the script prints `IBAN …1234` per entity and no other value; CRM source opened with `default_transaction_read_only`; the e2e wrapper checks both URLs for local hosts, scrubs `postgres://` from output and passes the checked URLs so direnv cannot replace them (`shell/e2e/helpers/legalEntitiesFixtures.ts:196-262`); remote override `E2E_ALLOW_REMOTE_DB=1` |
| F6 | low: pin mismatch clears the cache on every request | **Fixed** (superseded by N2, T76, T76-1, T76-2) | |
| F7 | low: Audit page showed nothing | **Fixed** | `admin-ui/src/pages/AuditPage.tsx` `diffSidesOf` |
| F8 | info: some 401/429 bodies echo the path | Open, accepted, no oracle | |
| F9 | info: CSRF posture | Sound; the `\b` regex and the missing Origin check are defence in depth only | `write.routes.ts:365` |
| F10 | info: compose dev default for `SERVICE_CLIENT_SECRET` | Open, accepted (local only) | |
| F11 | info: Tier 1 ends at the DB role | Accepted by ADR | `prisma/migrations/20261117100000_legal_entities/migration.sql:28-43` (row trigger for UPDATE/DELETE, statement trigger for TRUNCATE) |
| F12 | info: tests and the import script ship in the auth image | Open, accepted | |
| F13 | info: free text in a body is not covered by the registry | Accepted (design) | |
| F14 | info: dependencies | Superseded by S1 | |
| F15 | info: derived `Debug` on registry value types | **Open, latent**: `LegalEntityDetails` derives `Debug` (`letterhead-api/api/src/registry/mod.rs:94`); no `{:?}` of it exists | |
| N1 | low: display name could mislead the notice | **Closed (D9)**: no display name reaches a notice | `notices/content.ts` (`noticeFacts` takes the email); `auth/src/auth/auth.mount.test.ts:210-250` |
| N2 | low: forced refresh above the allowance | **Fixed** (T76/T77) | `letterhead-api/api/src/routes/render.rs:225-262` (older or equal pin: 409 at once, no call); `registry/cache.rs:47-58` (1 per second, 30 per 10 min per process), `:349-380` (`refresh_for_pin`) |
| N3 | info: F4's guard trusts the host name | Open, accepted (a tunnel on `localhost:<port>` passes) | |
| N4 | info (condition): notice reach depends on configuration | **Release condition C1**; code correct | |
| N5 | info: production ceiling on saves held by documentation and a template test only | **Open (info)**: `tools/env-doctor/manifest.ts:707` `legalEntityConfigProblems` is tested but called by no non-test file | |
| N6 | info: `requireAdmin` and `/authz/me` ignore `deletedAt` | Open, accepted (G8); window is the 5-minute cookie cache | |
| N7 | info: idempotency by key alone | Accepted | `notify-api/src/system/emails.routes.ts:210`, `notifications.repo.ts` |
| T76-1 | low: forced refresh dropped the stale fallback | **Fixed**: the entry is set aside as `state.fallback` and used if the refresh fails | `registry/cache.rs:262-309,371-379` |
| T76-2 | low: budget per process, allowance per service | **Fixed**: 30 per 10 min; the 300 allowance holds up to about six replicas (one today) | `cache.rs:49-54`, `auth/src/system/systemRateLimits.ts:62` |
| T76-3 | info: silent budget exhaustion | Open info: no log line when the budget refuses | |
| D3-1 | info: `confirmProtected` does not read `inFlight` | Open info; the dialog's `busy` and the server's `baseVersion` CAS cover it | `LegalEntityForm.tsx:397-401` |
| D3-2 | info: outer `<form>` has no `method` | Open info; the e2e journey is the control | `LegalEntityForm.tsx:638` |
| D9-1 | low: author email kept forever | **Fixed** (T88): cleared at `delivered`/`given_up`; migration `20261118120000_legal_entity_notice_author_email_clear` (back-clear, guard trigger, CHECK `legal_entity_notice_authorEmail_terminal_null`) | `dispatcher.ts` |
| D9-2 | low: "holder cannot change `user.email`" not pinned | **Fixed** | `auth.mount.test.ts:210-250` (`CHANGE_EMAIL_DISABLED`, `EMAIL_CAN_NOT_BE_UPDATED`) |
| D9-3 | low: global error handlers log the whole error | **Fixed**: name and code only | `auth/src/index.ts:180-186`, `notify-api/src/index.ts:82-88` |
| D9-4 | info: zod pin skew between auth and notify-api | Open info; both pin zod 4.6.7 exactly | |
| D9-5 to D9-9 | info: ADR wording, Resend residency, outside mailbox, noise | Open info; D9-6 and D9-7 are conditions C2 and C3 | |

## New observations

- **S1 (low, A06): lockfile advisories, not reachable at runtime.** See Dependencies.
- **O1 (info, A01): `GET /system/legal-entities[/{entity}]` binds the scope but no `sub` allowlist.** `auth/src/legalEntities/system.routes.ts:137-165`
  accepts any service JWT with scope `legal-entities:read` and a `system:` sub. Only crm-api and letterhead-api hold the scope
  (`auth/src/system/serviceClients.ts`, `DOCUMENTED_CLIENT_SCOPES`); every verification failure is one frozen 401, verified before any count.
  The data is readable by every signed-in person (AC-3.1), so no exposure; only configuration stops a wrongly granted scope.
- **O2 (info, A05): working-tree drift.** At review time `crm-api/src/offer-templates/` held uncommitted changes and two untracked
  wizard-seed files, outside the committed revision and not reviewed. The verdict binds to the committed sha only.
- **O3 (info, A02): the CRM's legacy legal columns still exist** in `entity_profile` (`vatNumber`, `iban`, `legalName`, `addressLines`).
  `crm-api/src/entity-profiles/entityProfiles.routes.ts:65-66` accepts the legacy keys as `legacyKey` (silently dropped) and reads none:
  the planned expand-then-contract state. The old IBAN stays in the CRM database until the contract release removes the columns.

## What was checked and found sound

- **Authorization.** `authorize` (`write.routes.ts:330-341`) fails closed for no grant, a soft-deleted person and an uncovered entity;
  coverage through one function, `entityGrantFor` (unconditioned covers both entities, `{entity: user}` the person's own, any other
  condition nothing); refusal order 401, 403, 404, 403, 429, 413, 422, then the transaction; only `admin` is seeded with
  `legal-entity:manage` (`auth/src/authz/seed.ts:1052-1067`), untouched by the accounting grants; the derived `admin` app
  (`derivedApps.ts`) is presentation only, every admin API keeps `requireAdmin`, `/authz/resolve` derives nothing; save, restore and
  check POSTs are registered per exact path, pinned by `routerTable.test.ts`.
- **Mass assignment and injection.** `z.strictObject` at every level, 16 KiB cap before parse, JSON-only; what is stored is
  `normalise(details)`; version rows through the typed client or parameterised tagged templates; the dispatcher's claim is one
  `UPDATE … FOR UPDATE SKIP LOCKED` with bound values; no `sql.raw`, string-built SQL, `child_process` or `$queryRawUnsafe` in the
  feature's non-test code.
- **Tier 1 integrity.** `BEFORE UPDATE OR DELETE` and `BEFORE TRUNCATE` triggers on `legal_entity_version`; the import pinned to version 1
  by CHECK; a restore must point back; version FKs RESTRICT; actor columns carry no FK.
- **Value leaks.** 4xx bodies are constants and repeat nothing submitted; 500s log class and database code only (`safeErrorText`); notice
  rows hold ids and closed reasons, the IBAN at most as its last four characters; the author address stored once, cleared at a terminal
  status, absent from logs, audit, keys and links; the check route returns only changed field names and, for the three protected
  fields, stored forms the person may already read.
- **Outbox and idempotency.** Row written in the version's transaction; retries +1, +3, +5, +10, +20 min, then 30 min, hard stop at 24 h;
  `sameClaim` stops a slow claimer overwriting a newer outcome; receiver idempotency keyed by the verified `sub` plus
  `legal-entity-notice:<row id>`; `EMAIL_TEMPLATE_POLICY` binds `legal_entity_change` to `system:auth` only
  (`notify-api/src/system/emails.routes.ts:77-79`); `data` a strict closed shape, every dynamic fragment HTML-escaped, the link from
  notify-api's own `APP_BASE_URL`, the author address plain text, never a `mailto:`.
- **Cache and staleness.** crm-api and letterhead-api: one entry per process, send-time stamped on a monotonic clock, fresh 30 s, usable
  60 s only when the refresh fails, else 503 `legal_entities_unavailable`; redirects refused, answer capped at 64 KiB, refresh 5 s at
  most; crm-api waits 1 100 ms before its single pin retry; forced refresh spaced and budgeted; a lower or equal pin gets 409 with no call.
- **SSRF.** No user-supplied URL reaches an HTTP client in the feature; service URLs come from env.
- **Import script.** Both DB URLs from the environment, never arguments (exit 64 otherwise); CRM session read only; inserts version 1
  only where none exists, never overwrites; the report names no value besides the IBAN tail.
- **Better Auth.** `update-user` and `change-email` cannot change `user.email` (test-pinned); the new `advanced.ipAddress` and
  `withInternalClientAddress` (`auth/src/auth/clientAddress.ts`) affect only Better Auth's rate limiter.
- **Front ends.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.open` or web storage with registry values; the dialog is a
  sibling of the form (ADR 20261118); the restore dialog fails closed.
- **Secrets.** No credential shapes on the feature surfaces; fixture IBANs are the public ISO and SIX examples.

## Dependencies

| Package | Result | Reachable at runtime? |
|---|---|---|
| auth `bun audit` | 18: 12 high, 4 moderate, 2 low (`prisma > @prisma/dev` / `@prisma/config`, `better-auth > mysql2`, direct `effect` ≤3.22) | No: Prisma CLI and dev tooling; `mysql2` not loaded (pg adapter only); the `effect` advisory is in `Schema.TemplateLiteral`, unused |
| notify-api `bun audit` | 21: **1 critical** (`cross-spawn` GHSA-ghv9-86vm-4v8m, via `prisma > @prisma/dev > foreground-child`), 13 high, 5 moderate, 2 low | No: Windows-only, in the `prisma dev` server path no service invokes; images run Linux |
| crm-api `bun audit` | 6: 4 high, 2 moderate (`deepmerge-ts`, `effect`, `mysql2`, `valibot`, via `prisma`) | No |
| crm-ui `pnpm audit --prod` | 1 high (`parse5` via `better-auth>vitest>jsdom`) | No: test tooling, not bundled |
| admin-ui, shell `pnpm audit --prod` | 2 high (`parse5`, `source-map-js`), 1 moderate (`semver`) | No: same path |
| letterheads-ui, operai-ui | none | n/a |
| letterhead-api `cargo audit` 0.23.0, CI ignores | 0 vulnerabilities; 7 unmaintained warnings | Ignores hold (`cargo tree -i libsqlite3-sys` empty; `quick-xml 0.38.4` only via `citationberg`) |

**S1 (low, A06):** the lockfiles of auth, notify-api and crm-api still resolve vulnerable transitive versions (`cross-spawn`, `fast-uri`,
`effect`, `mysql2`, `deepmerge-ts`, `valibot`). Fix: `bun update` or overrides for `cross-spawn` ≥ 7.1.1 and `fast-uri` ≥ 3.1.9, then
`bun audit` again. Not reachable at runtime, so it does not block the feature. osv-scanner was not run; these audits stand in for it.

## Release conditions (not findings; the code is correct)

- **C1 (N4, T71):** set `LEGAL_ENTITY_NOTICE_EMAIL` at release step 7 (the production template leaves it unset,
  `tools/env-doctor/templates/production/auth.env:77`). Unset, the notice to the outside mailbox is silenced, which matters most against a
  stolen administrator session. Record that it is set and that the first notice was read there; grant `legal-entity:manage` to nobody
  outside `admin` before this; with `EMAIL_ENABLED=false` notify-api records `sent` with a stub id, so a real notice must be read.
- **C2 (D9-6, T87):** count production `user` rows whose email fails the notice rule (`z.string().email().max(320)`), expected 0; record
  Resend's processing region.
- **C3 (D9-7):** confirm the outside mailbox is under company control.
- **C4 (N5):** read `LEGAL_ENTITY_WRITE_RATE_LIMIT` in the production dashboard (default 10, must not exceed 10).
- **C5 (T76-2):** record the letterhead-api replica count (the budget holds up to about six).
- **C6:** push order unchanged: notify-api first, then auth; grant new scopes in production `SERVICE_CLIENTS` only after the auth that
  knows them is live.
- **C7 (O3):** plan the contract release that removes the CRM's legacy legal columns.
- T48 and T49 (release steps 4 to 5) are owner steps, not security conditions.

## What was not checked

- No server, database, test or end-to-end run; Better Auth's runtime behaviour taken from the repo's test and the code.
- Production Postgres role and version, production `SERVICE_CLIENTS` / `SERVICE_AUDIENCE`, replica counts, Railway variables.
- Parts the T70 and delta reviews covered and unchanged since `536e45dd` (`read.routes.ts`, `history.routes.ts`, `repo.ts`, `rules.ts`,
  `serialize.ts`, the `import.ts` body, admin-ui components other than `LegalEntityForm.tsx`, crm-ui, letterheads-ui, shell) were checked
  by `git diff`, not re-read in full.
- The letterhead engine, worker pool and Typst layouts; Resend's data residency; the uncommitted working-tree changes (O2); the unrelated
  modules on main (teams, accounting, hours, meeting scheduling).

## Summary

0 critical · 0 high · 0 medium · 1 low · 12 info.

## Round 2 — 2026-12-22, at f93e14d3 (diff 88a6348d..f93e14d3)

Revision `f93e14d36d93584ea540d3be5656a423b20358a9` (= origin/main). Read-only static review plus dependency audits, on committed
revisions (`git show`, `git diff`, a `git archive` for the audits). Read: round 1 above, `b1c077ba` (`.betterleaksignore`), `f93e14d3`,
and `git diff 88a6348d f93e14d3 -- crm-api crm-ui` (the owner's five CRM commits).

**Verdict: PASS WITH NOTES. `trace_verdict`: `"PASS"`.** Nothing new at medium or above; S1 unchanged, its one critical dev tooling only.

**Counts:** 0 critical · 0 high · 0 medium · 1 low (S1) · 14 info (round 1's 12, plus O4 and O5).

### Round-1 findings at this revision

No code under `auth/`, `letterhead-api/`, `notify-api/`, `admin-ui/` or `shell/src` changed since `88a6348d` (`git diff --stat` empty);
the one `shell/` change is the e2e spec. Lockfiles of auth, notify-api, crm-api, crm-ui, admin-ui, shell and letterhead-api are
byte-identical. Every status is unchanged: F1–F3, F5–F7, N1, N2, T76-1, T76-2, D9-1 to D9-3 fixed; F4 fixed with residual N3; F8, F10,
F12, F13, N5, N6, N7, T76-3, D3-1, D3-2, D9-4 to D9-9 open or accepted info; F9 sound; F11 accepted by ADR; F14 superseded by S1; F15
open, latent; N4 = C1; S1 low, open; O1 open info; O3 open info (C7: none of the five CRM commits reads or writes the legacy columns).
**O2 is closed for the committed tree:** the offer-template work uncommitted at round 1 is now committed and reviewed here.

### `b1c077ba`: the six allowlisted placeholder URLs

Exact `file:rule:line` fingerprints for rule `generic-credential-uri`, not patterns; each line checked at `f93e14d3` and matching.
All six values are synthetic: `postgresql://u:s3cr3tpw@h/d` (import.test.ts:765), a name-shaped sentinel on host `x.railway.internal`
(write.routes.test.ts:1170), the compose-host redaction sentinel `SECRET_DB` and its wrong-scheme variant (env.rs:573, :1004), and the
compose test default `postgresql://test:test@localhost:5435/test` (serviceJwt.isolation.test.ts:24, jwt.middleware.test.ts:78). No real
host or credential. A line-keyed entry stops matching when the line moves, which fails safe (the scan flags it again). Info only.

### `f93e14d3`

A one-line e2e spec change (the Admin strip includes Teams) and an empty changeset. No runtime code, no finding.

### The owner's CRM commits against the feature

- **Feature surfaces untouched.** No added line mentions `iban`, `vatNumber`, `legalName`, `addressLines`, `legal-entit` or
  `entityProfile`; the registry client, the `legalEntityVersion` pin and retry, and the entity-profile routes are not in the diff; the
  issuer is still read only through the registry (the one match is a test call of the existing pinned `draftToBlocks` path).
- **Authorization:** `category` goes through the existing create, update and list routes, so `deal:manage` entity scope and the
  `If-Match` CAS apply; the query value is a zod enum (unknown = 422).
- **Injection and mass assignment:** a Prisma enum with typed filters, no raw SQL; migration `20261222100000_deal_category` is one
  additive enum and column with a default; the update schema is still strict.
- **Value leaks:** `category` only in the deal view; the seeds hold template text, no secret or personal value.
- **Seeding:** `seedProductTemplates` inserts only a `seedKey` with no row, under the template transaction lock, with `SEED_AUTHOR`,
  never overwriting an edit.
- **O4 (info, A04): `category` softens the estimate gate.** Setting `training` or `licence` removes the estimate gate and the override
  requirement, for any `deal:manage` holder of the deal's entity, while the override itself is restricted (ADR 20261105
  estimai-closes). Refused while an estimate is linked (409 `estimate_linked`), under the CAS. An owner-decided business rule with no
  effect on this feature; revisit if the override restriction is meant to bind.
- **O5 (info, A04):** `wordSafeColumns` is a bounded loop (each pass fixes at least one column) over cell text already capped by the
  offer-body limits. No finding.

### Dependencies (re-run at f93e14d3)

Same as round 1: auth 18 (12 high), notify-api 21 (**1 critical**, `cross-spawn` GHSA-ghv9-86vm-4v8m, Windows-only, Prisma dev server),
crm-api 6 (4 high) — none reachable at runtime; `pnpm audit --prod`: crm-ui 1 high, admin-ui and shell 2 high / 1 moderate, all via
`better-auth > vitest` test tooling; letterheads-ui and operai-ui none; `cargo audit` 0.23.0 with the CI ignores: 0 vulnerabilities, 7
allowed unmaintained (run with `--no-fetch`, the locally cached advisory database; `Cargo.lock` identical to round 1). S1 stays low.

### Release conditions still standing

C1 to C7 as in round 1, all open.

### Not checked

No server, database, test or e2e run; production configuration; Resend's residency; the two large seed files line by line (template
data, no legal-entity key); osv-scanner; modules unrelated to the feature.

## Round 3 — 2026-12-22, at ab4d071f (diff f93e14d3..ab4d071f)

Revision `ab4d071f7c4615bb05560921b2e3fa9937ae001a` (= origin/main). Read-only static review plus dependency audits on a `git archive`
of the revision. Read: rounds 1 and 2, `git diff f93e14d3 ab4d071f` (crm-api, crm-ui, estimai-ui), `crm-api/scripts/seed-digests.ts`
at the revision, and the git history of the seven wizard seed files.

**Verdict: PASS WITH NOTES. `trace_verdict`: `"PASS"`.** Nothing new at medium or above; nothing in the diff touches the feature's
surfaces; S1 unchanged, its one critical dev tooling only.

**Counts:** 0 critical · 0 high · 0 medium · 1 low (S1) · 17 info (round 2's 14, plus O6, O7, O8).

### Round 1 and 2 findings at this revision

No change under `auth/`, `letterhead-api/`, `notify-api/`, `admin-ui/` or `shell/src`, and no lockfile changed. Every status is
unchanged (as listed in round 2); O2 stays closed; O3 still holds (no added line reads or writes the legacy legal keys, the registry
client or the `legalEntityVersion` pin).

### `98d90d05`: `crm-api/scripts/seed-digests.ts`

- **No new evaluation path.** `exportedLiteral` takes the literal from the source; `isV2Literal` skips one containing `@@field EMITTENTE`
  unevaluated; only the rest reach `v1Text`, which refuses `${` and then evaluates with `new Function`. The evaluated set is a subset of
  the old one; a literal with both `${` and the marker is now skipped instead of refused, which is safer.
- **Regex capture.** `^export const \w+ = (`[\s\S]*`);\s*$` (m flag) is greedy; trailing statements sit behind the `;` of `return` and
  are unreachable, unbalanced captures fail to parse. Without `${`, code could run only if a committed seed source were itself hostile
  (e.g. a tagged-template call), which the old code allowed too.
- **Can the substring skip hide a v1 text?** Only in narrow cases that fail toward "no rewrite" (a v1 revision mentioning the marker gets
  no digest, so T63 keeps that row) or are harmless (an escaped marker is evaluated as v1).
- **State today:** all 12 reachable revisions of the seven seed files carry the marker (2 with `${`), so `new Function` is not reached;
  `--check` takes the "no v1 revision in reachable history" branch and exits 0; the script runs by hand or in a test, not in the image.
- **O6 (info, A08):** the greedy capture and the substring test are code-execution-safe as above; accepting a literal only with no
  unescaped backtick inside, and matching the marker at a line start, would tighten both.

### `ab4d071f`: the owner's CRM work

- **Surfaces:** `DealCategory`, the pipeline `category` filter, two migrations, the UI filter. Registry read, legacy legal keys, issuer
  lines and entity profiles untouched.
- **Authorization:** `category` through the existing create, update and list routes (`deal:manage` entity scope, `If-Match` CAS,
  strict schemas); `/pipeline?category=` a zod enum (unknown = 422, tested).
- **Injection and mass assignment:** typed Prisma filter, `z.enum(DEAL_CATEGORIES)`, no raw SQL, update schema `.strict()`.
- **Migration** `20261222110000_deal_category_fixed_price_sla`: two enum values, no data change and no same-transaction use.
- **Value leaks:** a closed enum label in the deal view. **UI:** `?category=` accepted only when in `DEAL_CATEGORIES`, sent through
  `query()` encoding, no HTML sink. **estimai-ui `useImportOffer`:** local-only, no request, no sink, no new storage key.
- **O4 revisited (info, A04):** `needsEstimate` is `consulting` or `fixed_price`; `training`, `licence` and the new `sla` skip the gate,
  server and crm-ui copies agree, a missing `category` reads as consulting. Fixed price keeps the gate. A `deal:manage` holder of the
  entity can set `sla` and move the deal to proposal or won with no estimate and no admin override; refused while an estimate is linked
  (409 `estimate_linked`), under the CAS. An owner-decided business rule, unrelated to this feature.
- **O7 (info, A04):** `GET /pipeline?category=` and `GET /deals?category=` are open to every `crm:access` holder like the other filters;
  pipeline money still needs `deal:financials`.
- **O8 (info):** the changesets and spec edits are text only.

### Dependencies (re-run at ab4d071f)

Identical to round 2, every lockfile unchanged: auth 18 (12 high), notify-api 21 (1 critical `cross-spawn`, dev tooling), crm-api 6
(4 high) — none reachable at runtime; crm-ui 1 high, admin-ui and shell 2 high / 1 moderate, via `better-auth > vitest`;
letterheads-ui and operai-ui none; `cargo audit` 0 vulnerabilities, 7 allowed unmaintained (`--no-fetch`, cached database: the index
request failed offline). S1 stays low.

### Release conditions

C1 to C7 as in round 1, all open.

### Not checked

No server, database, test or e2e run (the `new Function` analysis and the history scan are by reading); production configuration;
the crm test files and the two large seed files line by line; the Prisma enum migration on a real Postgres; the uncommitted working
tree (`crm-api/src/deals/deals.routes.ts`, `crm-api/src/deals/reassign.test.ts`): the verdict binds to ab4d071f only; osv-scanner.
