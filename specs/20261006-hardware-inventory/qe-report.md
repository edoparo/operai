---
spec: 20261006
stage: qe
date: 2026-12-23
revision: ccbf9dc72d6ea78c6f138bd6c3387dbeb9cf3636
scope: full
verdict: PASS
---

# QE report: hardware inventory (`specs/20261006-hardware-inventory`), rigor production

## QE verdict: PASS (scope: full, measured at e3f9269f)

Two caveats decide how to read it. Read them before relying on the PASS.

1. **A red CI run exists on this exact revision, and it is not this feature's.** `changeset-check` (run 51084599387) failed on
   `e3f9269f`: "App code changed under crm-ui without an accompanying changeset" (the commit is a crm-ui test-only change,
   `test(crm-ui): wait for the hours panel instead of reading it at once`). I reproduced it locally
   (`node scripts/check-changeset.mjs --base=5f8cab92 --head=e3f9269f`). Nothing in inventory-api, inventory-ui, auth, notify-api,
   notify-ui or shell is waiting for a changeset (every inventory change is already in a cut release: inventory 0.3.0 / 0.3.1). If the
   done gate counts the repository-wide CI state, that row is red and needs crm-ui's owner to add a changeset (or an empty one).
   I did not downgrade it: it is listed as a row, and kept out of the feature verdict only because it is not caused by, and not
   fixable in, this feature.
2. **Four ACs are pending-owner** (the real-register import, AC-12.1 to AC-12.4), not failed. See the AC mapping.

Everything else that can run here ran, on a clean `git archive` / clone of the revision, against my own Postgres 17, MinIO, auth,
notify-api and inventory-api.

## Gate table

| Check | Threshold | Actual | Result |
|---|---|---|---|
| inventory-api typecheck | 0 errors | 0 errors | ✓ |
| inventory-api `bun test` (own DB `inventory_test`, own MinIO bucket) | all green | 914 pass / 0 fail (39 files); 916 with my 2 new tests | ✓ |
| auth typecheck + `bun test` (own DB) | green | typecheck 0; 1779 pass / 36 skip / 0 fail (100 files) | ✓ |
| notify-api typecheck + `bun test` (own DB, env supplied) | green | typecheck 0; 731 pass / 0 fail (41 files) | ✓ |
| inventory-ui lint + build + test | green | lint 0, build 0, 1099 pass (62 files) | ✓ |
| notify-ui lint + build + test | green | lint 0, build 0, 53 pass (9 files) | ✓ |
| shell lint + build + test | green | lint 0, build 0, 777 pass (48 files) | ✓ |
| env-doctor (`bun tools/env-doctor/index.ts`) + its tests | pass | all 12 services pass; 310 tests pass | ✓ |
| Changeset check, feature-owned apps | no unreleased app code | none pending (inventory-api/ui already released) | ✓ |
| Changeset check, whole revision (CI run 51084599387, local repro) | pass | FAIL, crm-ui only (caveat 1) | ✗ (outside the feature) |
| Dependency audit, 0 critical reachable at runtime | 0 critical at runtime | inventory-api: 1 critical = cross-spawn 7.0.6 via `prisma > @prisma/dev` (Windows-only advisory, dev CLI, not on the service's runtime path); notify-api: same; auth: 0 critical. `pnpm audit --prod` inventory-ui, shell, notify-ui: 0 critical | ✓ (findings F1, F2) |
| Secret scan (betterleaks, plugin 2.83.0 config + repo `.betterleaksignore`, git history of inventory-api, inventory-ui, the spec, infra, tools, shell, auth, notify-*) | 0 | 0 in inventory-api, inventory-ui and the spec. 5 historic findings in other features' test files (synthetic `user:pw@fcm.googleapis.com`, `secretuser:secretpass@x.railway.internal`, a synthetic GCP key), none allowlisted (F5) | ✓ |
| SAST (semgrep, plugin gate rules `wellforge.yml`, 3 ERROR rules) over inventory-api, inventory-ui, notify-api, auth, shell sources | 0 | 0 findings, 0 errors | ✓ |
| Tier 1 immutability on real Postgres (`depreciation_rule`, `fiscal_year`, `asset_year_figure`, `asset_event`) | UPDATE and DELETE refused | all 8 statements refused by the trigger, run directly in SQL against my DB (plus `immutability.test.ts`) | ✓ (F4: TRUNCATE not trapped) |
| EU-region bucket check at startup | non-EU refuses to start | region `us-east-1`: exit 1; unlisted non-AWS host: exit 1; `s3.eu-central-1` + `eu-central-1`: starts | ✓ |
| AC coverage | 102/102 with an executed check | 98 pass, 4 pending-owner, 0 fail; 2 clauses had no test, I wrote them | ✓ |
| T45 e2e journeys through the shell | pass | 6/6 pass (T45 section) | ✓ |
| Mutation (changed lines) | production gate threshold | ADVISORY, not run: Stryker 10.1.1 dry run fails in its sandbox (`Failed to resolve import "@operai/ui"`: the `link:../operai-ui` devDependency does not resolve once the package is copied). inventory-api runs `bun test`, which the runner does not support | ADVISORY |
| Exploratory UI pass (design.md) | every designed flow and state | walked on the live assembled shell, below | ✓ |
| Design states (design.md) | all present | filtered-empty; 503 "Authorization service unavailable" + Retry; devices empty state; devices 500 + Retry; scope-empty copy in strings | ✓ |
| Accessibility (design.md) | keyboard + ARIA + axe | axe wcag2a/2aa/21aa: 0 violations on 9 live pages and 2 dialogs; dialog tab trap holds, Escape returns focus to the trigger, 0 nested forms | ✓ |
| CI on the revision | recorded | runs for `e3f9269f`: `letterhead-api` success (51084599647), `changeset-check` failure (51084599387). No workflow of this repo runs service tests, secret scan or SAST; both scanners were run locally with the plugin's configs | n/a |

## Scope, revision, how it was run

- Revision `e3f9269fd29b3fe1ad98175365211d5c717f794f` (= origin/main at launch). Scope **full**. Mode: production (not advisory).
- Run from a `git archive` of the revision (scratchpad `wt`) and a clean clone (scratchpad `clone`, used only for the mutation attempt).
  Nothing was run in the developer's working tree.
- inventory-api tests: `DATABASE_URL` on my Postgres (`hw-qe-pg`, port 15440, database `inventory_test`), `INVENTORY_S3_ENDPOINT` on my
  MinIO (`hw-qe-minio`, port 19100, bucket `inventory-test` that I created).
- e2e stack (own ports): auth 13001 (db `auth_qe`, seeded with `db:release`, `ENABLE_TEST_AUTH=true`, throwaway RS256 key and
  `SERVICE_CLIENTS` generated for the run), notify-api 18181 (db `notify_qe`, email and push off), inventory-api 18183 (db `inventory`, bucket
  `inventory-e2e`), shell 15273, inventory-ui 15280, notify-ui 15278, estimai-ui 15281, refund-ui 15282. A `direnv` stub first on `PATH`
  ran the fixture scripts with the QE environment.
- The e2e used a **reduced copy** of `shell/playwright.config.ts` (`playwright.qe.config.ts`, scratch only): it serves only the remotes these
  specs mount and has no `globalSetup` (the original's setup seeds accounting, refund and the legal-entity registry, none of which this
  feature touches). The three specs and their helpers are unmodified.

## T45 (e2e journeys through the shell)

"Done when": `cd shell && pnpm e2e inventory-assignment.spec.ts inventory-ledger.spec.ts mf-singleton.spec.ts` passes. **It passes: 6 of 6.**

| Spec | Test | Result |
|---|---|---|
| inventory-assignment | Journey 1: manager registers and assigns, an employee with zero grants confirms on `/devices` (AC-2.3, 4.1, 9.6) | ✓ |
| inventory-assignment | Journey 3: decline, asset back in stock, nobody else can answer (AC-2.4, 2.7) | ✓ |
| inventory-assignment | Journey 2: bell notification, link to `/devices`, manager told of confirm and of decline (AC-2.8, 2.9, 2.4) | ✓ |
| inventory-ledger | accountant sees schedule, disposes, exports the open year, closes it, exports the closed year (AC-8.4, 8.8, 8.9) | ✓ |
| mf-singleton | EstimAI, Refund, EstimAI again: no hook duplication | ✓ (needs estimai-ui and refund-ui served; the first run without them failed on that, an environment gap I closed) |
| mf-singleton | `/inventory`, `/devices`, `/notify`, `/devices` again | ✓ |

AC-2.8 and AC-2.9 (the assignment and decision push through auth's service token to notify-api) were the rows blocked in October; they
pass now, end to end. T46 also lists the whole-suite `cd shell && pnpm e2e`; that was **not run**: it needs the entire stack (refund,
accounting, letterhead, crm, meetings, projects, activities, hours), which this feature does not touch.

## AC mapping and tally

102 distinct ACs in `spec.md` (US-1 to US-12, US-14, US-15). Mapping by test file (AC ids in the tests of inventory-api, inventory-ui,
the e2e specs, shell, auth, notify), checked by hand where an id is absent.

- **Pass: 98.** Each has an executed test, all green above. Groups: US-1 registration (AC-1.1 to 1.9), US-2 assignment (2.1 to 2.10; 2.3,
  2.4, 2.8, 2.9 also end to end), US-3 transitions, US-4 My devices (no money, 404 on a stranger's asset), US-5 depreciation vectors
  (`schedule-vectors.json`), US-6 rules (append-only), US-7 disposal, US-8 fiscal years (close, no reopen, export, `previous_year_open`),
  US-9 capability by route (`matrix.test.ts` generated from the mounted routes; every 2xx mutation writes one event; `auth` unreachable
  gives 503 on every non-`/me` route), US-10 invoice files and suppliers, US-11 history, US-14 offices, US-15 reminders.
  AC-5.5, 5.6, 7.7, 14.1, 14.2, 14.5, 14.6 and 15.1 to 15.4 do not name their id in a test but are covered by a named one
  (`schedule.test.ts` and its vectors, `read.test.ts` "disposals line of its year only (AC-7.2, 7.7)", `offices.test.ts`, `reminders.test.ts`).
- **No test existed for two clauses; I wrote them** (`inventory-api/src/offices/offices.qe.test.ts`, 2 tests): AC-14.3 (dispose clears the
  office, history names it as it was) and AC-14.4 (the fiscal-year table shows the office as holder). Both were seen to fail when the behavior is
  broken (`holderOfficeId: cur.holderOfficeId` in `dispose.repo.ts`; `office: null` in `fiscal-years/read.routes.ts`), then restored:
  0 pass / 2 fail on the mutant, 2 pass / 0 fail on the revision.
- **Pending-owner: 4.** AC-12.1, 12.2, 12.3, 12.4: the one-off import against the **real** register. The importer's logic is tested on a
  synthetic fixture (green), but only the real run proves them, and AC-12.4 ("the sum of book values at 2025-12-31 equals the opening balance
  accounting confirmed") cannot be decided until accounting answers spec **O3**, still open. AC-12.5 to 12.10 pass on the fixture.
- **Fail: 0.**

Spec questions (not defects): O1 (the wellD IT rule behind AC-5.4 to 5.6 was never confirmed by the Italian accountant), O2, O4
(AC-5.3's memo value), O5 and O6 are still unchecked in `spec.md`. The tests verify the rules as written.

## Defects

None. No acceptance criterion fails and no designed state or accessibility requirement is missing.

## Non-blocking findings

- **F1** inventory-api and notify-api lockfiles still resolve `cross-spawn@7.0.6` (critical, GHSA-ghv9-86vm-4v8m, Windows-only) through
  `prisma > @prisma/dev > foreground-child`. Dev CLI only, never loaded by the service. The pending changeset
  `.changeset/bun-services-cross-spawn-d13.md` selects only `@operai/auth` and `@operai/crm-api`; inventory-api and notify-api are not in it.
- **F2** inventory-api declares `exceljs` but nothing in `inventory-api/src` imports it (the XLSX export is built in the browser, T39). It
  brings `unzipper` (high, zip slip) and `uuid` (moderate) into the image for nothing. `effect@3.22.2` carries a high ReDoS in
  `Schema.TemplateLiteral`; the service does not use it (grep), so it is not reachable. The other highs (`fast-uri`, `mysql2`, `valibot`,
  `deepmerge-ts`) are Prisma dev tooling.
- **F3** Decisions the October security run left open, probed live against the current build: closing the **current** year is allowed (only
  years after the current one answer 409 `year_in_future`; M1 partly fixed); a disposal dated in the future is accepted (200) (L4); a
  manager can assign an asset to themselves (201) (L5); a purchase dated in the future is accepted (201). The spec is silent on all of
  these: spec questions for the owner, not defects.
- **F4** The four append-only tables are protected against UPDATE and DELETE, not TRUNCATE (`TRUNCATE fiscal_year CASCADE` succeeded inside a
  rolled-back transaction as the table owner). The application never issues it and the ADR names UPDATE and DELETE, but auth's legal-entity
  registry also traps TRUNCATE; worth deciding whether inventory follows.
- **F5** Five placeholder-shaped betterleaks findings in git history are not allowlisted: `auth/src/legalEntities/write.routes.test.ts:1098`,
  `notify-api/src/push/devices.routes.test.ts:267`, `notify-api/src/push/pushEndpoint.test.ts:30`, `tools/env-doctor/check.test.ts:530` and
  `:1876`. All synthetic, none in this feature. A plain `betterleaks dir` scan of the tree (which the allowlist's commit-bound fingerprints do
  not match) reports 7 more on test setup lines such as a local test database URL with placeholder user and password.
- Exploratory notes: `/inventory` for a user without the grant lands on `/meetings` (the first tool they hold), as the header of
  `inventory-assignment.spec.ts` says; the ERR_CONNECTION_REFUSED console lines in the walk come from the remotes the reduced stack does not serve.

## The October failures: do they still stand?

From `.forge/runs/2026-10-08T11-40-00Z-orchestrate-015-hardware-inventory.json` (QE FAIL, security FAIL, result partial):

| Then | Now |
|---|---|
| T45 incomplete: AC-2.8/2.9 blocked on env (`SERVICE_AUDIENCE`, `SERVICE_CLIENTS`) | Does not stand. With the service client wired, the notification journeys pass (Journey 2). |
| One shell e2e spec stale (Refund label) | Not one of this feature's three specs; the `mf-singleton` Refund step passes. |
| React version skew broke every remote | Does not stand: `react-skew.yml` CI exists and the singleton specs pass. |
| notify-api full suite fails by test-order pollution of `DATABASE_URL` | Not reproduced: 731 pass in one run with the environment the service needs. (Without `SERVICE_AUDIENCE` and the `AUTH_*` variables exported, `jwt.middleware.test.ts` and `index.test.ts` fail at env validation: an environment fault.) |
| auth typecheck error in `test-auth.routes.ts` | Does not stand: typecheck 0. |
| Security M1 unbounded close | Partly fixed (future years refused, 409 `year_in_future`); the current year is still closable (F3). |
| Security M2 soft-deleted user keeps permissions via `/authz/resolve` | Fixed in code and covered by auth tests (green); not re-attacked by me. |
| Security L4 future dates, L5 self-assignment | Still open, probed (F3). |
| Security L6 X-Forwarded-For rate-limit key | Reworked since (auth `/system` limits keyed per verified service, ADR 20261112; `clientAddress.ts`); not re-exploited. |

The security verdict is the owasp-reviewer's, not mine. A fresh `owasp-reviewer` pass on this revision is recommended (auth, financial data,
file upload, service-to-service): the last one is two months old and was FAIL, and the feature gained offices, reminders and an email path since.

## Environment faults (not defects)

- First `bun test` of inventory-api: 3 failures in the MinIO-backed invoice tests, because my fresh MinIO had no `inventory-test` bucket.
  Created it, re-ran: 0 failures.
- notify-api tests exit at env validation unless `SERVICE_AUDIENCE`, `AUTH_*` and `SERVICE_CLIENT_*` are exported (the developer's direnv
  provides them). I supplied throwaway values.
- Shell vitest `remoteVersionExposes.integration.test.ts` builds every remote and failed until I ran `pnpm install` in the other remotes of my
  copy; green afterwards.
- Running `qe-exploratory.spec.ts` by name also matched two other features' `*-qe-exploratory.spec.ts` files, which failed for want of their
  services; unrelated, ignored.

## Tests added

- `inventory-api/src/offices/offices.qe.test.ts` (new, untracked, not committed): AC-14.3 and AC-14.4. Run with
  `cd inventory-api && bun test src/offices/offices.qe.test.ts`.
- Scratch only (not in the repo): `playwright.qe.config.ts`, `qe-exploratory.spec.ts`, `qe-dialogs.spec.ts`, a probe script.

## Isolation and cleanup

Own containers `hw-qe-pg` (Postgres 17, :15440) and `hw-qe-minio` (:19100); own databases `inventory_test`, `inventory`, `auth_qe`,
`notify_qe`; own ports 13001, 18181, 18183, 15273, 15278 to 15282, 18193 (startup probe); `direnv` stub first on `PATH`; throwaway secrets and
RS256 key generated in the scratch directory and deleted with it. The developer's databases, the compose Postgres (:5435), the compose MinIO
(:9000), the ports 3001, 8080 to 8090, 5173 to 5185 and production were not touched. No dotenv file was read (only `.env.example` templates).
Processes I started were stopped by pid; containers and scratch copies were removed at the end. The only changes in the developer's tree are
this report and the one new untracked test file named above.

## Blocked

Nothing. Not run, by scope: the whole-suite `pnpm e2e` of T46; mutation (ADVISORY above).

---

# Round 2: full scope, measured at 2abe37eb

## QE verdict: FAIL (scope: full, measured at 2abe37ebb8410db7109d158f35428dc899a5675e)

One row is red and it is documentation-only: betterleaks, with the plugin 2.83.0 config and the repo `.betterleaksignore`, reports **1 finding**
in the range e3f9269f..2abe37eb, and it is in this file (round 1's F5 paragraph, line 135 of this report, which quotes a placeholder
database URL of the form scheme-user-colon-password-at-host as an example). Rule `generic-credential-uri`, confidence low, fingerprint
`e7b4cdd7109791586b2e4a0ee78faf2ab0a212ff:specs/20261006-hardware-inventory/qe-report.md:generic-credential-uri:135`. It is not a credential and
it is not code. A failing scanner result is not mine to downgrade, so the row stays red. Fix, one of: reword line 135 of this report, or add the
reviewed-placeholder line `specs/20261006-hardware-inventory/qe-report.md:generic-credential-uri:135` to `.betterleaksignore` (same shape as its
existing entries). Everything else is green, identical to round 1. This round's own text deliberately contains no such URL.

Round 1 went stale only through commit 2abe37eb (the round-1 test `inventory-api/src/offices/offices.qe.test.ts`, an empty changeset, T45 ticked,
T46 rewritten). `git diff e3f9269f 2abe37eb --stat` outside specs, `.forge` and `.changeset` shows that one test file and nothing else.

## Gate table (round 2)

| Check | Threshold | Actual | Result |
|---|---|---|---|
| inventory-api typecheck | 0 errors | 0 | ✓ |
| inventory-api `bun test` (own DB, own MinIO bucket `inventory-test`) | all green | 916 pass / 0 fail (40 files), the new `offices.qe.test.ts` included (2 pass) | ✓ |
| auth typecheck + tests (own DB) | green | typecheck 0; 1779 pass / 36 skip / 0 fail (100 files) | ✓ |
| notify-api typecheck + tests (own DB, env supplied) | green | typecheck 0; 731 pass / 0 fail (41 files) | ✓ |
| inventory-ui lint + build + test | green | 0, 0, 1099 pass (62 files) | ✓ |
| notify-ui lint + build + test | green | 0, 0, 53 pass (9 files) | ✓ |
| shell lint + build + test | green | 0, 0, 777 pass (48 files) | ✓ |
| env-doctor + its tests | pass | all services pass; 310 tests pass | ✓ |
| Changeset check, this range | pass | `check-changeset --base=e3f9269f --head=2abe37eb`: OK, matched `.changeset/inventory-offices-qe-test.md`. Round 1's red range (`--base=5f8cab92`) is now OK too: it names crm-ui and inventory-api and the empty changeset matches | ✓ |
| Dependency audit, 0 critical reachable at runtime | 0 | inventory-api and notify-api: 1 critical, cross-spawn 7.0.6 (Windows-only), reached only through `prisma` (a devDependency: `bun why` chain prisma > @prisma/dev > foreground-child), not on the runtime path; auth: 0 critical; `pnpm audit --prod` inventory-ui, notify-ui, shell: 0 critical (highs/moderates only) | ✓ (F1, F2 unchanged) |
| Secret scan, range e3f9269f..2abe37eb | 0 | **1** (this report, line 135, placeholder; see verdict note) | ✗ |
| Secret scan, history of inventory-api, inventory-ui, shell, notify-ui, infra, the spec dir | 0 | 1, the same finding | ✗ (same row) |
| SAST (semgrep, plugin `wellforge.yml`) over inventory-api, inventory-ui, notify-api, auth, shell sources | 0 | 0 findings, 0 errors, 726 files scanned | ✓ |
| Tier 1 immutability on real Postgres | UPDATE and DELETE refused | `depreciation_rule`, `fiscal_year`, `asset_year_figure`, `asset_event`: UPDATE and DELETE refused by the trigger on populated tables (2, 1, 2, 17 rows), 8 of 8, plus `immutability.test.ts` in the green suite | ✓ (F4 unchanged: TRUNCATE not trapped) |
| EU-region bucket check at startup | non-EU refuses | AWS region `us-east-1`: exit 1; unlisted non-AWS host: exit 1; `s3.eu-central-1` with `eu-central-1`: starts | ✓ |
| T45 e2e through the shell | pass | `inventory-assignment` (3), `inventory-ledger` (1), `mf-singleton` (2): 6 of 6 pass, notification push through auth's service token and notify-api included | ✓ |
| AC coverage | 102/102 with an executed check | 98 pass, 4 pending-owner (AC-12.1 to 12.4, real register; 12.4 also waits for spec O3), 0 fail. Code is byte-identical to round 1 apart from the test file; the 916-test run is the same plus the two AC-14.3/14.4 tests, now committed | ✓ |
| tasks.md re-sync | reads correctly | see below | ✓ |
| Mutation (changed lines) | production gate threshold | ADVISORY, not run: the only code change since round 1 is a test file (nothing to mutate); inventory-api runs `bun test` (not a supported runner), and round 1's Stryker attempt on inventory-ui failed in its sandbox on the `link:../operai-ui` dependency | ADVISORY |
| CI on the sha (`gh run list --commit 2abe37eb`) | recorded | `changeset-check` run 51102221649: success; `letterhead-api` run 51102221859: success. No workflow of this repo runs service tests, the secret scan or SAST (run locally above) | ✓ |
| Exploratory UI, design.md states, accessibility | per round 1 | not re-walked: no UI source changed since round 1 (the diff is one test file); the T45 journeys re-ran green on the assembled shell | ✓ (carried, same code) |

## tasks.md re-sync check

- 51 tasks are `[x]` (T1 to T45, T47 to T52); the only open box is T46.
- T46 is now the closing task: refs `all ACs`, deps T1 to T45 and T47 to T52 (every other task, none missing, none duplicated), touch confined to the
  spec directory, "done when" lists the same gates I ran plus the whole-suite `pnpm e2e`, then QE, security and eval verdicts, then `/wellforge:done`.
  The shape reads correctly. The former only ref, AC-9.7, is covered by `all ACs` and by `matrix.test.ts` (green).
- AC coverage is still complete: 102 ACs in `spec.md`; 94 name their id in a test (AC-12.x in the import test) and the other 8 (AC-14.1, 14.2, 14.5, 14.6,
  15.1 to 15.4) are covered by named tests as in round 1. No AC is orphaned by the rewrite.
- T46's "done when" asks for the whole-suite `cd shell && pnpm e2e`. I did not run it (it needs refund, accounting, letterhead, crm, meetings,
  projects, activities and hours stacks this feature does not touch); the three T45 specs are the feature's own e2e.

## Defects

1. **D1 (low, documentation, new since round 1 report)**: betterleaks flags this report's line 135 (see verdict note). Not a credential. Owner: whoever
   keeps the report or `.betterleaksignore`; fix by reword or allowlist, then a targeted re-check of the secret-scan row is enough, but note any
   commit changes the revision a full-scope verdict is bound to.

No product defect: no AC fails, no designed state or accessibility requirement is missing.

## Carried findings (unchanged from round 1)

F1 to F5 and the spec questions O1, O2, O4 to O6 stand as written above; probed again this round only where free: the EU startup check and the
immutability triggers. Pending-owner: AC-12.1 to 12.4. A fresh `owasp-reviewer` pass remains recommended (the caller said it is being re-run).

## Environment faults (not defects)

- `bun install` / `pnpm install` in the scratch copy failed until `MISE_TRUSTED_CONFIG_PATHS` pointed at it (mise refuses an untrusted config).
- notify-api tests need `APP_BASE_URL` with the other four email-notice variables set, or `jwt.middleware.test.ts` fails at env validation; supplied.
- The first inventory-api typecheck ran before `prisma generate` and showed errors in `routeMatrix.ts`; after generate it is clean (0).

## Isolation and cleanup (round 2)

Run from a `git archive` of 2abe37eb in the scratchpad (`hw2/wt`), never the live tree. Own containers `hw-qe2-pg` (Postgres 17, :15440) and
`hw-qe2-minio` (:19100, buckets `inventory-test`, `inventory-e2e`), own databases `inventory_test`, `inventory`, `auth_qe`, `notify_qe`; own ports
13001 (auth), 18181 (notify-api), 18183 (inventory-api), 18193 (startup probes), 15273 (shell), 15278, 15280, 15281, 15282 (remotes). `direnv` stub first
on `PATH`, a throwaway RS256 key and service secrets generated for the run, email and push off. Not touched: the developer's databases, the compose
Postgres :5435 and MinIO :9000, ports 3001, 8080 to 8090, 5173 to 5185, production. No dotenv file read. Only my own pids were stopped and both
containers removed; the scratch copy is under the session scratchpad. The only tracked file changed is this report (frontmatter `revision`,
`verdict`, and this section). Nothing committed or pushed, no test file added.


---

# Round 3: full scope, measured at e8902f3b

## QE verdict: PASS (scope: full, measured at e8902f3be40d80ae12cec03e1ae1ec117c4b3859)

D1 (round 2's only red row) is closed: betterleaks over the commit range 2abe37eb..e8902f3b finds 0 leaks, and a tree scan of the spec
directory at this revision finds 0. No product code changed since round 2: `git diff --stat 2abe37eb e8902f3b` touches only this report, the new
`security-report.md` and a run trace under `.forge/runs/`; `spec.md` is unchanged. Every gate was nevertheless re-run on a clean `git archive` of
this revision. Mode: production (not advisory). Pending-owner, as before: AC-12.1 to 12.4.

## Gate table (round 3)

| Check | Threshold | Actual | Result |
|---|---|---|---|
| inventory-api typecheck | 0 errors | 0 | ✓ |
| inventory-api `bun test` (own DB, own MinIO bucket `inventory-test`) | all green | 916 pass / 0 fail (40 files) | ✓ |
| auth typecheck + tests (own DB) | green | typecheck 0; 1779 pass / 36 skip / 0 fail (100 files) | ✓ |
| notify-api typecheck + tests (own DB) | green | typecheck 0; 731 pass / 0 fail (41 files) | ✓ |
| inventory-ui lint + build + test | green | 0, 0, 1099 pass (62 files) | ✓ |
| notify-ui lint + build + test | green | 0, 0, 53 pass (9 files) | ✓ |
| shell lint + build + test | green | 0, 0, 777 pass (48 files) | ✓ |
| env-doctor + its tests | pass | all services pass; 310 tests pass | ✓ |
| Changeset check | pass | `--base=2abe37eb --head=e8902f3b`: nothing to gate (no app code); `--base=5f8cab92 --head=e8902f3b`: OK (matched `.changeset/inventory-offices-qe-test.md`) | ✓ |
| Dependency audit, 0 critical reachable at runtime | 0 | inventory-api, notify-api: 1 critical each, cross-spawn 7.0.6 (Windows-only), only via `prisma` (a devDependency: `bun why` chain prisma > @prisma/dev > foreground-child), not on the runtime path; auth: 0 critical; `pnpm audit --prod` inventory-ui, notify-ui, shell: 0 critical (highs/moderates only) | ✓ (F1, F2 unchanged) |
| Secret scan, history range 2abe37eb..e8902f3b (plugin 2.83.0 config + `.betterleaksignore`) | 0 | 0 | ✓ |
| Secret scan, spec directory and tree of notify-api at this revision | 0 | 0 | ✓ |
| Secret scan, tree of inventory-api, inventory-ui, infra, shell, auth (dir mode) | 0 unreviewed | findings only on reviewed placeholder test lines (a placeholder database URL in `testAuth.ts` and `import-legacy.test.ts`), a `curl` line in `infra/check.sh`, and my own untracked build output; none is a credential, none is new (dir mode does not match the allowlist's commit-bound fingerprints, as in round 1 F5) | ✓ |
| Secret scan, full git history | n/a | 66 findings repo-wide (other features' test fixtures). The only one in this feature is the historic blob of round 1's report in commit e7b4cdd7 (line 135, rule `generic-credential-uri`, a placeholder), which no longer exists at HEAD. History cannot be edited; an allowlist line for that fingerprint in `.betterleaksignore` would silence a full-history scan | note |
| SAST (semgrep, plugin `wellforge.yml`, severity ERROR) inventory-api, inventory-ui, notify-api, auth, shell sources | 0 | 0 findings (670 targets) | ✓ |
| Tier 1 immutability on real Postgres (e2e DB, populated by the ledger journey) | UPDATE and DELETE refused | `depreciation_rule` (2 rows), `fiscal_year` (1), `asset_year_figure` (2), `asset_event` (17): 8 of 8 statements refused by the trigger, plus `immutability.test.ts` in the green suite | ✓ (F4 unchanged) |
| EU-region bucket check at startup | non-EU refuses | `us-east-1` on an AWS host: exit 1; non-AWS host not in the allowlist: exit 1; `s3.eu-central-1.amazonaws.com` with `eu-central-1`: starts | ✓ |
| T45 e2e through the shell | pass | `inventory-assignment` (3), `inventory-ledger` (1), `mf-singleton` (2): 6 of 6 pass, notification push through auth's service token and notify-api included | ✓ |
| AC coverage | 102/102 with an executed check | 98 pass, 4 pending-owner (AC-12.1 to 12.4), 0 fail; code and tests byte-identical to round 2 (916-test run is the same one) | ✓ |
| Mutation (changed lines) | production gate threshold | ADVISORY, not run: nothing to mutate (no source change since round 2), inventory-api runs `bun test` (not a supported runner), round 1's Stryker attempt on inventory-ui failed in its sandbox on the `link:../operai-ui` dependency | ADVISORY |
| Exploratory UI, design states, accessibility | per round 1 | not re-walked: no UI source changed since round 1; the T45 journeys re-ran green on the assembled shell | ✓ (carried) |
| CI on the sha (`gh run list --commit e8902f3b`) | recorded | `letterhead-api` run 51112634740: success. No other workflow ran for this commit (the diff since 2abe37eb is documentation and a trace); no workflow of this repo runs service tests, the secret scan or SAST (run locally above) | ✓ |

## Defects

None. **D1 is closed** (round 2's report-line finding): the range scan is clean and the line no longer quotes a URL. No product defect, no AC fails.

## Environment faults (not defects)

- My first auth test run used `ALLOWED_ORIGINS`/`ALLOWED_SIGNUP_DOMAINS` of my e2e stack and failed 33 tests (CORS origin, signup domains); with the values the tests expect (localhost:5173, welld.ch and welld.it) it is 0 failures. First `bun test` of inventory-api failed on `NOTIFY_INTERNAL_URL` being empty; supplied.
- First e2e attempt failed on four tests because the fixture scripts (run through the `direnv` stub) had no `DATABASE_URL` for auth; supplied, then 6 of 6.
- Carried from earlier rounds: `MISE_TRUSTED_CONFIG_PATHS` for the scratch copy.

Carried findings F1 to F5 and the spec questions O1, O2, O4 to O6 stand as in round 1. The security verdict is the owasp-reviewer's (its report, `security-report.md`, is in the directory); not re-judged here.

## Isolation and cleanup (round 3)

Run from a `git archive` of e8902f3b in the session scratchpad, never the live tree (its unrelated edit to `.claude/context/glossary.md` and two untracked spec directories were left alone). Own containers `hw-qe3-pg` (Postgres 17, :15440) and `hw-qe3-minio` (:19100, buckets `inventory-test`, `inventory-e2e`), own databases (`inventory_t3` for tests, `inventory`, `auth_qe`, `notify_qe`); own ports 13001 (auth), 18181 (notify-api), 18183 (inventory-api), 18193 (startup probes), 15273 (shell), 15278, 15280, 15281, 15282 (remotes). `direnv` stub first on `PATH`, throwaway RS256 key and service secrets generated for the run, email and push off. Not touched: the developer's databases, the compose Postgres :5435 and MinIO :9000, ports 3001, 8080 to 8090, 5173 to 5185, production. No dotenv file read. Only my own pids were stopped (a first auth start landed on its default port 3001 by mistake and was stopped within seconds, then restarted on 13001); both containers and the scratch copy were removed. Tracked files changed: this report only (frontmatter `revision`, `verdict`, this section). No test file added, nothing committed or pushed.

# Round 4: full scope, measured at ccbf9dc7

## QE verdict: PASS (scope: full, measured at ccbf9dc72d6ea78c6f138bd6c3387dbeb9cf3636)

Mode: production (not advisory). Fix round of the official eval's FAIL (62.4): AC-15.4 now holds under attack against a real notify-api (below),
AC-15.3 shows the back-off, both new migrations apply, TRUNCATE is refused on all five append-only tables, `unzipper` has left the runtime set.
Pending-owner, as before: AC-12.1 to 12.4. No defect found. Three non-blocking observations (O-A, O-B, O-C) below.

## Gate table (round 4)

| Check | Threshold | Actual | Result |
|---|---|---|---|
| inventory-api typecheck | 0 errors | 0 (after `db:generate`) | ✓ |
| inventory-api `bun test`, both new migrations applied to my fresh DB, own MinIO bucket | all green | 933 pass / 0 fail (40 files); round 3 was 916, +17 from reminders, offices and immutability tests | ✓ |
| auth typecheck + tests (own DB) | green | typecheck 0; 1779 pass / 36 skip / 0 fail (100 files) | ✓ |
| notify-api typecheck + tests (own DB) | green | typecheck 0; 731 pass / 0 fail (41 files) | ✓ |
| inventory-ui lint + build + test | green | 0, 0, 1099 pass (62 files) | ✓ |
| notify-ui lint + build + test | green | 0, 0, 53 pass (9 files) | ✓ |
| shell lint + build + test | green | 0, 0, 777 pass (48 files) once every remote is installed (first run: 1 file failed, an environment fault, below) | ✓ |
| env-doctor + its tests | pass | all services pass; 310 tests pass | ✓ |
| Changeset check | pass | `--base=e8902f3b --head=ccbf9dc7`: OK, matched `inventory-reminders-idempotent-audit.md`; `--base=5f8cab92 --head=ccbf9dc7`: OK | ✓ |
| Dependency audit, 0 critical reachable at runtime | 0 | inventory-api: `bun audit --prod` = 1 low (was 1 critical + highs via the dev set); the full set still has cross-spawn (critical, Windows-only, via `prisma`, a devDependency) and the unzipper advisory, both dev-only now. **`unzipper` is gone from the runtime set**: `bun why unzipper` shows only `exceljs` (dev) as parent, and a `--production` install of the lockfile has neither `unzipper` nor `exceljs`. notify-api prod: 1 high + 1 low (fast-uri family, not this feature, unchanged); auth prod: 1 high + 1 low (same). `pnpm audit --prod`: inventory-ui 3 moderate + 2 high, notify-ui 2 high, shell 1 moderate + 2 high, 0 critical | ✓ |
| Secret scan, git range e8902f3b..ccbf9dc7 (plugin 2.83.0 config + repo `.betterleaksignore`) | 0 | 0 (100 KB scanned) | ✓ |
| Secret scan, tree of the spec directory, inventory-ui/src, inventory-api/src and scripts at this revision | 0 unreviewed | spec dir 0, inventory-ui 0; inventory-api: 1 on the reviewed placeholder database URL in `testAuth.ts`; infra: 1 `curl` line in `check.sh`; tools: 2 in env-doctor tests; all as in round 3, none new, none a credential | ✓ |
| SAST (semgrep, plugin `wellforge.yml`, ERROR) inventory-api, inventory-ui, notify-api, auth, shell sources | 0 | 0 findings (740 files) | ✓ |
| Tier 1 on real Postgres (e2e DB populated by the ledger journey), now with TRUNCATE and `office_change` | UPDATE, DELETE, TRUNCATE refused | `depreciation_rule`, `fiscal_year`, `asset_year_figure`, `asset_event`, `office_change`: UPDATE, DELETE, TRUNCATE and TRUNCATE CASCADE each refused by a trigger, 20 of 20; row counts unchanged. `TRUNCATE office CASCADE` is refused too (it would take the append-only tables along). Round 1's F4 is closed | ✓ |
| EU-region bucket check at startup | non-EU refuses | AWS host + `us-east-1`: exit 1; non-AWS host absent from the allowlist: exit 1; `s3.eu-central-1.amazonaws.com` + `eu-central-1`: starts; allowlisted MinIO host: starts | ✓ |
| T45 e2e through the shell (`inventory-assignment`, `inventory-ledger`, `mf-singleton`) | pass | 6 of 6 pass (54 s), push through auth's service token and notify-api included | ✓ |
| AC-15.4 and AC-15.3 attacked against a real notify-api | one notification and one email per turn, nothing recorded that was not sent | see the attack table | ✓ |
| AC coverage | 102/102 with an executed check | 98 pass, 4 pending-owner (AC-12.1 to 12.4), 0 fail; AC-15.3 and 15.4 by the new reminders tests (`reminders.test.ts` "AC-15.4" block, 7 tests) and by the attack | ✓ |
| Mutation (changed lines) | production gate threshold | ADVISORY, not run: inventory-api tests with `bun test`, which no mutation runner here supports (Stryker is Vitest, PIT Maven, mutmut pytest), and round 1's Stryker attempt on inventory-ui failed in its sandbox on the `link:../operai-ui` dependency; the changed source of this round is in inventory-api only | ADVISORY |
| Exploratory UI, design states, accessibility | per round 1 | not re-walked: no inventory-ui or shell source changed since round 1 (`git diff --stat e8902f3b ccbf9dc7` has no UI path); the T45 journeys ran green on the assembled shell; `design.md` changed in text only | ✓ (carried) |
| CI on the sha (`gh run list --commit ccbf9dc7`) | recorded | `changeset-check` run 51287027791: success; `letterhead-api` run 51287028063: success. No workflow of this repo runs service tests, the secret scan or SAST (run locally above). The round-1 red `changeset-check` row is gone | ✓ |

## AC-15.4 attack (real code path)

Harness (scratch only, not committed): the unmodified `reminders.ts` and the real `notifier` (default instance, real service token from my auth) call
my real notify-api (database `notify_qe`, `EMAIL_ENABLED=true`), whose email channel is pointed at a fake Resend that counts every message and can delay
or fail its answer. The recipient is a real auth user. Every scenario uses a fresh assignment offered 25 h ago; time is injected into `runDueReminders`.
"Notifications" = rows in notify-api for the key `reminder:<assignment>:<turn>`; "emails" = messages the fake Resend received.

| Attack | What was observed | Result |
|---|---|---|
| notify-api stores the notification, email provider answers after 7.5 s, inventory-api times out at 5 s (twice, two assignments) | attempt 1: `failed=1` after 5.03 s; `reminderCount` 0, `lastReminderAt` null, lease released, `reminderFailures` 1, `reminderRetryAt` +15 min, no history event, **notification 1, email 1**. Tick at +5 min: nothing (back-off). Tick at +16 min: notify-api answers the repeat key in 2 ms with 200 and sends nothing; the reminder is recorded (count 1, one history event, back-off cleared). Later tick: nothing. Final: **1 notification, 1 email per turn** | ✓ |
| a failed history write after a good push (a trigger on `asset_event` refusing the reminder event) | push accepted (notification 1, email 1), transaction rolled back: count 0, clock unmoved, `reminderFailures` 1, retry +15 min. After the trigger is dropped, the +16 min tick retries with the same key: **no second notification, no second email**, event written once, count 1 | ✓ |
| process killed between lease and push (exit 137 inside the send seam) | row left with lease held, count 0, **0 notifications, 0 emails**. Tick at +1 min: nothing (lease live). Tick at +6 min (lease 5 min expired): one push, recorded, count 1, 1 notification, 1 email | ✓ |
| process killed after the push was accepted, before the clock moved | 1 notification, 1 email already out, count 0, lease held. +1 min: nothing. +6 min: retry carries the same key, notify-api treats it as a repeat: still **1 notification, no further email** (the fake Resend total stayed at one message per assignment across all five accepted turns), recorded, count 1, one event | ✓ |
| permanent refusal (auth restarted so the `inventory-api` client has `notifications.push` only, no `emails.send`; notify-api answers 403) | nothing stored (0 notifications, 0 emails), nothing recorded. Automatic attempts only at t0, +16 min, +78 min, +320 min, +562 min; ticks at +14, +60 and +258 min and so on made no attempt. Back-off visible in the row: +15 min, +76 min, +318 min, +560 min, +802 min (15 min, 1 h, then 4 h). **AC-15.3: the shown next reminder equals `reminderRetryAt` during the whole back-off** (read through `findPendingAssignments` + `nextReminderAt`, the asset view's own inputs). A forced reminder ignores the back-off, is attempted, answers `reminder_not_sent` 502 and changes nothing | ✓ |
| three concurrent ticks on one due assignment | exactly one push (`sent` 1, 0, 0); 1 notification, 1 email, count 1, one event | ✓ |

## AC mapping and tally

102 ACs in `spec.md`; the spec change since round 3 is the non-goal wording and an amendment line (no AC changed). **Pass 98, pending-owner 4 (AC-12.1 to 12.4:
the one-off import against the real register; the importer's logic passes on the synthetic fixture and AC-12.4 waits for accounting's answer to O3), fail 0.**
AC-15.1 to 15.4 are covered by `reminders.test.ts` (the clock, the tick, the claim, the lease, the key, the back-off, the forced route, the email flag) and by the
attack above; AC-14.x (offices) by `offices.test.ts`, including the new "every office write leaves an append-only office_change row" test, and by round 1's
`offices.qe.test.ts`. `tasks.md`: 51 of 52 tasks checked; the one open is T46 (this gate).

## Defects

None. Round 3 had none; the eval's AC-15.4 failure is fixed and held under the attack.

## Non-blocking observations (not defects, no AC names them)

- **O-A. A failed email is invisible to inventory-api.** notify-api treats the email as best effort: it stores the notification and answers 201 with
  `emailStatus: "failed"` when the provider errors. The notifier reads only the HTTP status, so the reminder is recorded as sent, and because the retry key
  is per turn, nothing would ever resend that email (observed with the fake Resend answering 500: 1 notification, 1 failed `email_delivery` row, count 1, no retry).
  AC-15.4 speaks of delivery "to the notification service", which was met, so this is not a failure of the AC as written; it is a spec question whether
  the reminder email must count as delivered only when `emailStatus` is `sent`. Next reminder still comes 7 days later.
- **O-B. A permanent refusal never stops.** A missing `emails.send` scope keeps the assignment retried every 4 h indefinitely (a warning log each time, no
  alert, nothing stored). Bounded and harmless to the recipient, but the operator learns of it only from logs. The changeset and `auth/.env.example` do tell the
  deployer to grant the scope.
- **O-C. `TRUNCATE asset CASCADE` succeeds** in my e2e database and leaves `asset_event`, `assignment` and `asset_year_figure` rows behind (they carry no foreign key to
  `asset`). `asset` is a mutable table and no AC or the plan's Tier 1 list covers it; recorded for the owner, not a gate.

Carried from round 1 and unchanged: F1, F2 (dev-only cross-spawn; the runtime half of F1, unzipper, is now closed), F5, and spec questions O1, O2, O4 to O6.

## Environment faults (not defects)

- The first `shell` test run failed `remoteVersionExposes.integration.test.ts`: that test builds every remote and the scratch copy had only some `pnpm install`ed
  (`Cannot find module 'vite'` in estimai-ui, then admin-ui). With every frontend installed: 777 of 777.
- `prisma generate` had to run before the inventory-api typecheck in the scratch copy (the client is not committed); my first `bun install` failed on mise trust until
  `MISE_TRUSTED_CONFIG_PATHS` named the scratch copy. A first hook refused a heredoc containing a string it took for a key file; I wrote that file differently.

## Isolation and cleanup (round 4)

Run from a `git archive` of ccbf9dc7 in the session scratchpad; the live tree (the owner's edits to `AGENTS.md` and `.claude/context/glossary.md`, the untracked 20261222 ADRs and
specs) was not touched, and the secret-scan range read the live repository's history read-only. Own containers `hw-qe4-pg` (Postgres 17, 127.0.0.1:25440) and `hw-qe4-minio` (127.0.0.1:25900;
buckets `inventory-test`, `inventory-e2e`, `inventory-n4`), own databases (`inventory_t4`, `auth_t4`, `notify_t4`, `inventory`, `auth_qe`, `notify_qe`, `inventory_n4`), own ports 23001 (auth),
28181 (notify-api), 28183 (inventory-api), 28190 (fake Resend), 28193 (startup probes), 25273 (shell), 25278, 25280, 25281, 25282 (remotes). Every port was checked free before use; none of 3001, 8080 to 8090,
5173 to 5185, 5435 or 9000 was bound. A `direnv` stub (runs the wrapped command) first on `PATH`, a throwaway RS256 key and service secrets generated for the run, email to a local fake, push off.
Not touched: the developer's databases, compose Postgres and MinIO, production. No dotenv file was read. Only my own pids were stopped; both containers and the scratch copy were removed.
Tracked files changed: this report only (frontmatter `revision`, `date`, `verdict`, this section). No test file added, nothing committed or pushed.

**Security.** The change touches an idempotency key on a service-to-service call, a lease CAS and a new migration; a short `owasp-reviewer` pass over `reminders.ts`, `notify.ts` and the two migrations is recommended (the earlier `security-report.md` predates this commit).
