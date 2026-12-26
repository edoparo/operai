
## T2 · frontend-dev · 2026-12-23
- default: `Loading` and `LoadFailure` take `testId` and related ids as optional props with no default, so the library emits no `data-testid` of its own — why: the plan says apps bind test ids in adapters — where: `LoadState.tsx`
- default: exported prop types `LoadingProps`, `PermissionDeniedProps`, `LoadFailureProps`, `SavedProps` and `LoadFailureCopy` — why: the plan asked for the types to be exported; these names are my choice — where: `index.ts`
- default: routine — the story title `Components/Feedback/LoadState`, the story copy, and the doc wording (3)

## T1 · backend-dev · 2026-12-23
- default: `social-editor` is created inside `seedSocialGrants()` with `isSystem: true` and a description, following the `ops-manager` precedent, not added to `SYSTEM_ROLE_NAMES` (which stays the four baseline roles) — why: keeps the baseline-role tests unchanged; the role still exists after `seed()` — where: `auth/src/authz/seed.ts`
- default: `social` is in `ALL_APP_IDS`, so admin's `social:access` comes from `seedAdminRoleGrants`, and `seedSocialGrants` grants only `content:manage` and `account:manage` to admin — why: matches the letterheads/projects pattern, and the plan puts `social` in `ALL_APP_IDS` — where: `auth/src/authz/seed.ts`
- default: resource labels "Postforge", "Content", "Social accounts" and the action labels in `catalogs/social.ts` — why: the spec fixes the keys, not the labels — where: `auth/src/authz/catalogs/social.ts`
- default: routine — README table, changeset text, extra roles-GUI tests (grantable unconditioned, 422 on a condition) (3)

## T3 · backend-dev · 2026-12-23
- assumption: `/health` also reports `service`, `version`, `timestamp` and `db` (hours-api's shape), a superset of the plan's `{status}` — why: scaffold reuse, nothing consumes it yet — where: social-api/src/health/health.routes.ts
- reinterpretation: every Problem carries a `code` (401 `unauthorized`, 404 `not_found`, 413 `payload_too_large`, 500 `internal_error`, other framework refusals `request_refused`), added to the shared hours-api error module — why: AC-8.10 says every refusal has a stable code and hours-api's framework answers had none — where: social-api/src/lib/errors.ts, src/auth/jwt.middleware.ts, src/lib/problemCodes.ts
- default: CORS omits `credentials` and `DELETE` (methods GET POST PATCH OPTIONS, headers incl. `If-Match`) — why: Bearer in a header, nothing deleted; hours-api sends credentials true — where: social-api/src/index.ts
- default: `Cache-Control: no-store` on every authenticated answer, refusals included, not only account, connect and thumbnail answers — why: superset of the plan's rule, one middleware — where: social-api/src/index.ts
- assumption: `INSTAGRAM_REDIRECT_URI` must be `https` in production and its origin in `ALLOWED_ORIGINS` (plan rule); blank values are read as unset — why: dotenv files with `KEY=` should mean "none" — where: social-api/src/lib/env.ts
- default: `SOCIAL_FAKE_INSTAGRAM_URL` defaults to `http://127.0.0.1:4999` in fake mode, and is accepted only as a bare loopback origin — why: plan says loopback only; 4999 is the fake server's port — where: social-api/src/lib/env.ts
- scope: key parsing lives in a pure `src/lib/tokenKeys.ts` (strict 44-char base64, canonical version, highest current) and returns bytes unwrapped; T4 wraps them in `Secret` — why: env validation needed the rules now, `secret.ts` belongs to T4 — where: social-api/src/lib/tokenKeys.ts
- assumption: any grant of a social `(resource, action)` pair counts, conditions are never read, and `account:manage` is required by `requireAccountManage` for M routes only — why: the catalog declares no conditions (plan) — where: social-api/src/authz/socialAuthz.ts
- reinterpretation: the test preload and harness live in `social-api/test-support/` (not `src/test-support/`) and tsconfig includes it — why: the task's touch list and plan name that directory — where: social-api/bunfig.toml, tsconfig.json
- reinterpretation: Prisma `updatedAt` uses `@updatedAt` (client-set), and the optional FKs are ON DELETE RESTRICT, not Prisma's default SET NULL — why: SET NULL is an UPDATE the append-only trigger would abort — where: social-api/prisma/schema.prisma
- scope: `social-api/.envrc` not created (hook-protected; a person creates it); `.env.example` committed — why: the plugin hook blocks agents from writing it — where: social-api/
- default: routine — file layout, test names, fixtures, README sections (6)

## T4 · backend-dev · 2026-12-23
- reinterpretation: `Secret.scrub(text, secrets)` is a static on `Secret`, and `redactText` calls it instead of `reveal()` — why: keeps the plan's rule that `reveal()` has exactly two call sites (cipher, T5's request builder) — where: social-api/src/lib/secret.ts, redact.ts
- assumption: `redactText` also scrubs the JSON form (`"access_token":"…"`) and the URL-encoded form of each known secret, beyond the plan's list — why: an upstream error body echoes JSON and a query value can be percent-encoded — where: social-api/src/lib/redact.ts
- assumption: the cipher reports failure as a value with two reasons: `key_unavailable` (version not configured) and one undifferentiated `undecryptable` — why: AC-3.5 needs the first, and the ADR says a failed decrypt must not reveal which part failed — where: social-api/src/crypto/credentialCipher.ts
- assumption: a ciphertext of 16 bytes or fewer (a tag alone) is refused as `undecryptable` — why: a token is never empty and `Secret` cannot hold an empty value — where: social-api/src/crypto/credentialCipher.ts
- assumption: `tokenState` takes `{ now, credential: {keyVersion, expiresAt} | null, disconnectCode, configuredKeyVersions }` and returns `{ state, reason }`; an unknown `disconnectCode` reads as `not_connected`; a present credential wins over a stale `disconnectCode` — why: the plan fixes the rules, not the signature; T6 builds `TokenView` on it — where: social-api/src/accounts/tokenState.ts
- scope: the key-versions report logic is `src/crypto/keyVersions.ts` with a DB test, and the script is a thin wrapper; it lists configured versions holding zero credentials and prints "configured: unknown" when `SOCIAL_TOKEN_KEYS` is unreadable — why: a zero row is the signal that an old version can go — where: social-api/src/crypto/keyVersions.ts, scripts/credential-key-versions.ts
- default: `CredentialCipher` takes `TokenKey[]` from `parseTokenKeys` and keeps each key as a `Secret` of its base64 in a `#private` map; not wired to `env` yet, T7 and T8 construct it from the parsed env keys — where: social-api/src/crypto/credentialCipher.ts
- default: routine — test names, fixtures, report wording, the throwaway test key (5)

## T14 · frontend-dev · 2026-12-23
- default: `errorMessage` never shows a Problem `detail`, only the catalog sentence of its `code` (generic when unknown) — why: AC-10.1/10.2 want every message in both languages and AC-8.10 forbids leaking record text; `accounting-ui` shows `detail`, which would be English-only here — where: social-ui/src/lib/errors.ts
- assumption: `problem` is typed `Record<string,string>` in the catalog rather than a literal-keyed object — why: `problemText` looks up by a runtime code, and T17 appends codes; en/it key parity is enforced by `catalogGaps` and `problemText.test.ts` — where: social-ui/src/strings.ts
- scope: placeholder `MetricsPage` and `AccountsPage`, and no `/connect/instagram` route — why: the frame, not-found and router need real routes to test, but the pages belong to T15 to T17 — where: social-ui/src/pages, social-ui/src/router.tsx
- default: `?account=` is the only search parameter the router validates; `?period=` is left to T16 — why: T16 owns the period rules (R-D18) — where: social-ui/src/router.tsx
- default: a failed accounts re-read after load replaces the page with the failure ladder, the same as the first read — why: reuses `useLoadedResource` as `accounting-ui` does; the page returns on Retry — where: social-ui/src/components/SocialShell.tsx
- default: routine — copied `accounting-ui`'s config files, dotfiles, `axe` helper, `useLoadedResource` and lockfile; test names; the `social-*` test-id set; `README.md`; extra copy keys with Italian wording (6)
- note: RENDERED: no — the shell has no social route until T18; QE should check the frame first once T18 lands

## T18 · frontend-dev · 2026-12-23
- scope: edited `shell/src/components/Sidebar.tsx`, which was not in the task's `touch:` list — why: `TOOL_ICONS` is a `Record<ToolId, ReactNode>`, so a new tool id does not compile without an entry — where: `shell/src/components/Sidebar.tsx` (orchestrator added it to T18's touch list)
- default: sidebar icon is `image` — why: no social or Instagram icon exists in `@operai/ui` and the task did not name one — where: `shell/src/components/Sidebar.tsx`
- reinterpretation: no separate shell-owned OAuth return route; the return `/social/connect/instagram` is served by the `/social/$` splat, behind the same access gate — why: the plan places it inside social-ui's router and the shell's sign-in redirect already keeps the full href — where: `shell/src/router.tsx`
- default: `VITE_SOCIAL_API_URL` example is `http://localhost:8091` — why: social-api's default port in `env.ts` — where: shell env example
- default: routine — updated four existing tests that enumerate remotes or tools, the `noHardcodedStrings.test.ts` allowlists, and the integration test's remote list (6)
- note: RENDERED: no — `/social` needs a signed-in session in a running stack

## T5 · backend-dev · 2026-12-23
- reinterpretation: `classifyIgError` reads an optional `message` only for code 10; code 10 with a message that does not mention "viewers" is `client_error`, not `not_enough_viewers`; a bare code 10 is still `not_enough_viewers` — why: otherwise a permission error would silently skip every media forever — where: src/instagram/errors.ts
- reinterpretation: a metric is remembered as refused only when code 100 named it, naming is a strict subset of what was asked and the request without it then succeeded; or it was refused alone with code 100 while at least one other metric answered. Naming all asked metrics (an echo), a narrowed request that fails again, or a single remaining metric never remembers on message text alone — why: the plan's wording "names that metric" would also match an echoed URL or a list of valid metrics, and would lose metrics for good — where: src/instagram/measure.ts
- assumption: when only one metric remains to ask and it is refused, the media is skipped as `unmeasurable` and nothing is remembered (one call each run) — why: the message cannot be told from an echo — where: src/instagram/measure.ts
- assumption: the likes/comments counter fallback applies to FEED and unknown product types only, only when the insight is absent, and still applies when `likes` is a remembered refusal — why: the plan names FEED, and the counter is the true value — where: src/instagram/measure.ts
- assumption: the client is stateless and takes the token per call; the app (`appId`, `appSecret`, `redirectUri`) is a constructor option needed only by `exchangeCode` and `upgradeToken`; `tokenPlacement` is `"header"` by default with `"query"` as the R-1 fallback — where: src/instagram/client.ts
- assumption: `exchangeCode` returns the token and the granted scopes only, and `account()` refuses a numeric `user_id` past 2^53 instead of rounding it — why: the id must never be another account's — where: src/instagram/client.ts
- assumption: `listMedia` returns `{ media, pages, malformed, truncated }` and skips items with no id or readable time, counting them; an off-host, userinfo-bearing or non-URL `paging.next` fails the listing as `instagram_unavailable` — where: src/instagram/client.ts
- assumption: `insights()` refuses a media id outside `[A-Za-z0-9_]+` before sending, as `invalid_parameter` — why: the id is part of the URL path — where: src/instagram/client.ts
- assumption: an error body on HTTP 2xx with no readable code is `client_error`; a 2xx body that is not a JSON object is `instagram_unavailable` — why: neither matches the plan's list and the token state must not change on them (AC-2.12) — where: src/instagram/request.ts
- scope: `src/instagram/reveal.sites.test.ts` pins the two `reveal()` call sites (the cipher and `request.ts`) — where: src/instagram/reveal.sites.test.ts
- default: the fake binds 127.0.0.1 only, ships `/__fake/calls`, `/__fake/failure`, `/__fake/reset` control routes, sentinel tokens for two accounts, and records query parameter names but not values — where: test-support/fakeInstagram.ts
- default: routine — file layout and names, test names and fixtures, the fake's HTML and CDN stub bytes, comment wording (5)
- note: Graph API v27.0 verified (introduced 2026-11-04, latest; developers.facebook.com/docs/graph-api/changelog). T-live items: header auth on graph.instagram.com, watch-time units, `navigation` breakdown, the non-tester refusal text, `reach` still returned

## T15 · frontend-dev · 2026-12-23
- reinterpretation: the OAuth return reads the query from a stash filled in `App.tsx` before the router exists, falling back to `window.location.search`, then `history.replaceState`s the path — why: TanStack's Transitioner rewrites the address to the validated search (`{}`) on mount, which could strip `code`/`state` before the page reads them; design F4 says the page reads it on first render — where: social-ui/src/lib/returnQuery.ts, App.tsx
- reinterpretation: `window.history.replaceState` (the task's done-when) replaces design F4's `navigate({replace:true})` for clearing the query — why: the done-when names it and the plan says "first removes the query with history.replaceState" — where: social-ui/src/lib/returnQuery.ts
- assumption: the in-flight request memo is one slot keyed by the state value, not a map — why: a state is single-use — where: social-ui/src/lib/returnQuery.ts
- assumption: any error that is not a recognised refusal (network, unreadable answer, unknown code, 5xx) reads as "Could not confirm the result", and the frame re-reads the accounts — why: the state may already be consumed and the account may exist — where: returnQuery.ts, ConnectReturnPage.tsx
- scope: `reloadMe` added to `SocialContext` and `SocialShell` (T14's files), and `router.test.tsx`/`strings.test.ts` adapted — why: S1 says a 403 makes the frame re-read `/v1/me` — where: hooks/useSocial.ts, components/SocialShell.tsx
- scope: `runError.*` sentences (10 codes) and `runs.outcome.*` added now — why: the Last error and Last sync facts of S1 need them; T17's cross-package check will verify them — where: strings.ts
- default: while no accounts exist, the New brand/Connect action lives in the empty panel and the header carries none; with accounts it lives in the header — why: one primary per view, no duplicate accessible names — where: pages/AccountsPage.tsx
- default: Disconnect is hidden for an already-disconnected account; Connect preselects the first active brand; the brands DataTable caption is "List of brands" — why: nothing to disconnect; axe `landmark-unique` — where: AccountCard.tsx, ConnectDialogs.tsx, BrandsCard.tsx
- default: `src/strings.ts` is 546 lines, past its own "split near 500" note; the split is left to T16 — where: strings.ts
- default: routine — file layout, test names and fixtures, extra copy keys with Italian wording (6)
- note: contract notes checked by the orchestrator against plan.md: `If-Match: "<version>"` is quoted in the plan; `brandKept` accompanies outcome `connected` (plan §API, AC-2.3) — no drift. RENDERED: no

## T19 · devops · 2026-12-23
- default: social-api's production template leaves `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` and `INSTAGRAM_REDIRECT_URI` out as comments, so Connect is off until a person sets all three — why: all-or-none in `env.ts` (AC-2.9); a reference to a value that doesn't exist yet would reach `env.ts` as a malformed one — where: tools/env-doctor/templates/production/social-api.env
- default: `SOCIAL_TOKEN_KEYS` is a Railway Shared Variable referenced from the template, and is required in `REQUIRED_KEYS` — why: AC-3.6 makes the service refuse to start without it — where: manifest.ts, social-api.env
- default: `SOCIAL_INSTAGRAM_MODE=live` and `SOCIAL_SYNC=on` are stated explicitly in the production template — why: no implicit default for a switch — where: social-api.env
- assumption: the `social-api` block in `railway.ts` has no `domains` and no `source` — why: `railway config plan` refuses to register a custom domain from config (accounting-api and hours-api precedent), and the repo is connected last — where: .railway/railway.ts, infra/README.md
- scope: social-api is not added to `scripts/check-single-replica.ts` or the `shared-copies.yml` paths — why: outside T19's `touch:`; the claim, not the replica count, makes two instances safe (plan R-4) — where: scope note (follow-up candidate)
- default: `mise run dev` always starts the fake Instagram but never forces `SOCIAL_INSTAGRAM_MODE=fake`; the person selects it in social-api's env file — why: an exported default would override a deliberate `live` — where: mise.toml
- default: runbook step 3 follows the real `provision-tool.sh` flow, whose `--apply` also creates the Vercel project, domains, DNS and shell variables — where: infra/README.md
- default: AGENTS.md says "Eleven tools ship today" and "Those ten (every row but Hours)" — where: AGENTS.md
- default: routine — comment wording, test names, runbook section layout, the placeholder clipboard command for key generation (5)
- note: `mise run dev` not run by the agent; `changeset:check` re-run by the orchestrator against the feature base ff0e3620: OK, five changesets matched. The `fake:instagram` script T19 flagged as missing was already added by T5

## T6 · backend-dev · 2026-12-23
- reinterpretation: ids of brands are `crypto.randomUUID()` text, not cuids — why: the schema has no `@default(cuid())`, `schema.prisma` is outside T6's touch list, and ids are opaque to every consumer — where: src/brands/brands.routes.ts
- reinterpretation: `nameKey` is computed by asking the database (`SELECT lower($name)`) before the insert or rename, not with JavaScript's `toLowerCase` — why: the CHECK `nameKey = lower(name)` and the unique index use the database's `lower()`, which differs for some letters — where: src/brands/brands.routes.ts
- reinterpretation: the R-D19 brand order is one `ORDER BY nameKey, id` read split into active and then archived groups in code — why: same total order in the same collation, typed Prisma instead of a raw cast — where: src/brands/brands.routes.ts
- assumption: a PATCH that changes nothing answers 200 with the current record and does not bump `version`, but a stale `If-Match` is still a 409 — why: an idempotent repeat must not turn another administrator's `If-Match` stale — where: brands.routes.ts, accounts.routes.ts
- assumption: a malformed `If-Match` (weak, unquoted, list, non-integer) is 428 `precondition_required`, checked after body validation and before the record lookup, as in projects-api — where: src/accounts/ifMatch.ts
- assumption: moving an account to its own brand when that brand is archived is 422 `brand_archived`; disconnecting an already disconnected account is allowed and sets `disconnected_by_user` — why: the plan names no refusal for either — where: src/accounts/accounts.routes.ts
- scope: the `If-Match` helper, route guard and row-hash test helper live under `src/accounts/`, and `src/openapi/problemSchema.ts` is new — why: `src/lib/http.ts` and `test-support/**` are outside T6's touch list — where: src/accounts/ifMatch.ts, manageGuard.ts, testRowHash.ts
- assumption: `AccountView` takes configured key versions from `parseTokenKeys(env.SOCIAL_TOKEN_KEYS)` (memoised per value) rather than from a `CredentialCipher` — why: only the version set is needed for `key_unavailable` — where: src/accounts/accountView.ts
- assumption: `AccountView.sync.nextManualAt` = newest run's `startedAt` + 5 min while still ahead, else null (any run, any trigger); T9 owns the manual-sync refusal and may refine it — where: src/accounts/runView.ts
- default: routine — names, fixtures, OpenAPI descriptions, test names (4)

## T7 · backend-dev · 2026-12-23
- reinterpretation: a transport failure, 5xx or rate limit on any of the three Instagram calls (exchange, upgrade, identity read) is 503 `instagram_unavailable`; the plan lists that mapping only under the exchange and says "upgrade failure → 502" — why: AC-2.8 treats a server fault the same wherever it happens, and the token state must not change on it — where: src/connections/completeConnection.ts
- assumption: a failed identity read (`GET me`) uses 502 `instagram_exchange_failed`, since the plan gives it no code — where: completeConnection.ts
- assumption: both scopes must be granted, not only `instagram_business_manage_insights`; a missing one gives 422 `scope_missing` — why: without `basic` the identity read fails anyway — where: completeConnection.ts
- assumption: on Reconnect or an existing account, `username` is refreshed to what Instagram reports, `version` is bumped, and `brand`, `connectedBy` and history are kept; a Connect of an existing account answers `outcome: "connected"` with `brandKept: true` — why: AC-2.3; the bump keeps a stale `If-Match` from applying — where: completeConnection.ts
- assumption: the 503 `oauth_not_configured` check on complete runs after the attempt is consumed, and only on the code path — why: an attempt is single-use whatever follows — where: completeConnection.ts
- assumption: a trailing `#_` on the code is stripped before the exchange — why: Instagram's redirect ends with it — where: completeConnection.ts
- assumption: a state that is not 43 base64url characters is 400 `invalid_request` from the body schema; all other bad states are the 409 — where: connections.routes.ts
- assumption: on start, the platform check comes first, then app credentials, then the exactly-one-of check, then the brand or account lookup — why: a `{platform:"linkedin"}` body must be 422 with no attempt row — where: connections.routes.ts
- assumption: new account ids are `crypto.randomUUID()`; two concurrent connects of the same new Instagram account are resolved by the unique index, the loser retries once as the existing account — where: completeConnection.ts
- reinterpretation: tests point the app at the fake by mutating `env.SOCIAL_INSTAGRAM_MODE` and `env.fakeInstagramUrl`, the seam `env.ts` documents — where: matrix.test.ts, connections.routes.test.ts
- default: routine — file names, test names and fixtures, the `Connections` OpenAPI tag, logged lines with a call kind and status only (4)
- note (open for T8): `lastErrorCode` is not cleared on Reconnect; a credential recreated after a disconnect restarts at `generation` 1, so T8's lease fence must cover a run in flight across a disconnect

## T16 · frontend-dev · 2026-12-23
- scope: media rows' date is a button only when `onOpen` is passed; T16 passes none, so it is plain text — why: the detail drawer is T17's — where: social-ui/src/components/MediaCard.tsx
- scope: minimal `MediaThumb` (link or placeholder, placeholder on image error); T17 adds the re-read — where: social-ui/src/components/MediaThumb.tsx
- reinterpretation: KPI views and saves+shares figures show a dash when `mediaCount` is 0 (not "0") — why: nothing is behind the sum; AC-7.3 only says an unmeasured media counts as 0 inside a non-empty set — where: social-ui/src/components/KpiCards.tsx
- reinterpretation: the router validator keeps `period` raw (`unknown`) and the page corrects it with one `replace`, rather than normalising in `validateSearch` — why: the page must know the address was wrong — where: social-ui/src/router.tsx, pages/MetricsPage.tsx, lib/period.ts
- assumption: an absent `?account=` is not written into the address (the first account is used), unlike an unknown id, which is rewritten — why: design F7 — where: social-ui/src/pages/MetricsPage.tsx
- assumption: the Sync card reads the frame's account (re-read after every sync and write), the banners use the `/metrics` answer's account for the chosen one — why: R-D20 — where: components/MetricsContent.tsx
- assumption: the duration column and the 25-minute and 3 s bounds use the browser clock and the two server timestamps only for presentation and polling, never for a figure — where: hooks/useSync.ts, components/RunsDrawer.tsx
- assumption: a failed read of the period already on screen keeps the rows under the same warning banner; a failed read of another period shows the banner only — why: old rows never sit under the new label — where: components/MediaCard.tsx
- assumption: a 404 `account_not_found` on `/metrics` re-reads the accounts once and shows the ladder with Retry — why: design F7 — where: components/MetricsContent.tsx
- default: the Metrics copy lives in `src/strings/metrics.ts` spread into `strings.ts`, plus `runs.*` keys — where: social-ui/src/strings*
- default: `RUN_STATUS` extracted to `lib/runStatus.ts` and reused by AccountCard — where: lib/runStatus.ts, components/AccountCard.tsx
- default: routine — test ids, file layout, test names, Italian wording, fixture shapes, tile classes (8)
- note: RENDERED: no — QE to check the KPI grid, table sideways scroll, header picker at 360 px and the drawer first

## T8 · backend-dev · 2026-12-23
- reinterpretation: a successful run clears `lastErrorCode` and `lastErrorAt`; a failed run sets them only for account-access codes (`token_invalid`, `refresh_failed`, `rate_limited`, `instagram_unavailable`, `run_timeout`, `internal`), and the run's own fate (`lease_lost`, `credential_replaced`, `account_disconnected`) leaves them alone; both writes only while the run holds the lease — why: design shows "Last error" as a current fact — where: src/sync/run.ts `finishRun`
- assumption: the fence is the lease on the run id, not the credential generation; refresh and token-invalid credential writes also compare `generation` and `obtainedAt` and run under the fence; a credential replaced while the lease is held ends the run `credential_replaced` with no write — why: a credential recreated after a disconnect restarts at generation 1 — where: src/sync/fence.ts, run.ts
- assumption: `assertLease` (an unlocked lease check) runs before each media's Instagram call, beyond the plan's fence-at-write — why: "no further Instagram call" once the lease is gone — where: src/sync/run.ts
- assumption: an Instagram 4xx other than 190 or 100-on-a-metric on `me`, a listing or the refresh path ends the run as `instagram_unavailable`, and `refresh_failed` covers every non-190 refresh failure (rate limit included) — why: the closed code list has no client-error code — where: src/sync/runErrors.ts
- assumption: a story that is listed is online, so a re-listed story has `storyEndedAt` cleared and is measured — where: src/sync/run.ts `observeMedia`
- assumption: `mediaType` and `productType` outside `^[A-Z_]{1,32}$` are stored as `UNKNOWN`, captions lose NUL characters, and types are not updated on later runs — why: the table CHECK would otherwise fail the media write forever — where: src/sync/run.ts
- assumption: a run refuses `me.userId` different from the stored `platformAccountId` (ends `internal`, writes nothing) — why: never record another account's counts under this one — where: src/sync/run.ts `snapshotAccount`
- assumption: `errorMessage` holds Instagram's redacted text for an Instagram failure, and only `internal error (<name>)` for our own faults — where: src/sync/run.ts
- assumption: `snapshotsWritten` counts media snapshots only, `mediaSeen` counts media inside the window, `thumbnailsStored` is 0 until T10 — why: spec wording ambiguous; the prototype counted media snapshots only — where: src/sync/run.ts
- assumption: the tick claims no more accounts than free slots (max 4 per process); a failed stories listing stops the run only for `token_invalid` — where: src/sync/scheduler.ts, run.ts
- scope: `claimManual` is exported now, although T9 owns the manual route — why: T9's `touch:` excludes `src/sync/**` — where: src/sync/claim.ts
- scope: the fake Instagram gained a per-token failure option — why: AC-4.11 needs one account's calls to hang while another's succeed — where: test-support/fakeInstagram.ts
- default: routine — file names, test names, fixtures, log wording (4)
- note: the pre-call `assertLease` is not isolated by a run-level test (the fence rejects the earlier write first); unit-tested on its own

## T9 · backend-dev · 2026-12-23
- reinterpretation: refusal order is disconnected, then in progress, then throttled, and a refused claim is retried up to 3 times before a final 429 `sync_throttled` (1 s wait) — why: the plan lists the three refusals but no order; a claim that lost to a run that has since ended should retry rather than invent a refusal — where: src/runs/manualSync.ts
- assumption: "no usable credential" is judged by the claim's own rule (expiresAt in the future and a readable key version), so an expired or unreadable-key token is 409 `account_disconnected` — why: it must mirror the claim's `EXISTS` clause — where: src/runs/manualSync.ts
- assumption: Retry-After and `nextPossibleAt` are computed from the database's `now()` and the newest run's stored `startedAt` — why: the claim compares with `now()` too — where: src/runs/manualSync.ts
- scope: `ThrottledError` subclasses the shared `ProblemError` to add the `Retry-After` header, because `problem.ts` is a shared copy — where: src/runs/manualSync.ts
- scope: a `setRunStarter` seam lets tests replace the background run; the default is the real `executeRun`, ended `failed` `internal` if it throws — where: src/runs/runStarter.ts
- assumption: manual runs are outside the scheduler's 4-per-process concurrency cap — why: the counter is private to `src/sync/scheduler.ts`; the 5-minute per-account gap bounds them — where: src/runs/runStarter.ts
- default: `limit` accepts only canonical `1`..`20`, otherwise 400 `invalid_request` — where: src/runs/runs.routes.ts
- default: matrix rows for the sync route are marked `fresh` and compared on status and code only — where: src/matrix.test.ts
- default: routine — file layout, test names and fixtures, OpenAPI descriptions and the "Runs" tag (4)
- note: the whole suite was 655 pass / 44 fail; all 44 are T8's `src/sync/**` tests, reproduced on main by the orchestrator (≈40/59 failing): fixtures set `nextSyncAt: new Date()` from the process clock while the claim compares with the database's `now()`, which trails by ≈12 ms. Routed to a T8 fix (test fixture defect), not a QE fix round

## T8 (rework) · backend-dev · 2026-12-23
- root cause: fixtures stamped `nextSyncAt` from the process clock (`makeAccount` in `test-support/world.ts`) while the claim compares with Postgres `now()`, which differs by ~6–12 ms locally, so a just-created account was not yet due; `fence.test.ts`'s reconnect case hit the same pattern through `completeConnection`'s process-clock `nextSyncAt`
- default: routine — fixtures use a clear past instant (`dueAt()`, 1 minute) rather than reading the database clock, to keep `makeAccount` synchronous (1)
- assumption: the process-clock `nextSyncAt` (and credential `expiresAt`) written by `completeConnection.ts` is left as is, as benign skew of a few ms the next tick absorbs — why: outside T8's touch scope — where: src/connections/completeConnection.ts (follow-up candidate: write `now()` in SQL)
- note: `src/sync/**` production code already uses the database clock for every lease, due and fence comparison; `bun test src/sync` 59/59 on 6 consecutive runs; orchestrator re-ran the whole suite on main: 699 pass, 0 fail

## T10 · backend-dev · 2026-12-23
- scope: added `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (3.1088.0 exact, as activities-api and as plan.md names) to `social-api/package.json` and `bun.lock` — why: storage cannot exist without them; the touch list had no package files (orchestrator added them, with `src/lib/env.test.ts`, to T10's touch list) — where: social-api/package.json
- scope: changed `social-api/src/lib/env.test.ts` (an `S3_OK` constant with `SOCIAL_S3_EU_ENDPOINT_HOSTS: "localhost"`) — why: the new startup residency check made its "bucket accepted" cases fail — where: src/lib/env.test.ts
- reinterpretation: social-api's `checkEuResidency` messages never echo the endpoint, unlike activities-api's (the function sits outside the shared-copy markers) — why: env.ts promises never to echo a received value, and an endpoint may carry credentials — where: src/lib/s3Residency.ts
- assumption: with no bucket configured a run copies no thumbnail and records nothing on the media, so they are tried again once a bucket exists — where: src/sync/run.ts, src/thumbnails/store.ts
- assumption: a media's source is `thumbnail_url`, else `media_url` only for IMAGE and CAROUSEL_ALBUM; neither records `no_source` — where: src/thumbnails/copy.ts
- assumption: thumbnails are tried only for media the run listed (fresh address needed), so imported media get theirs when listed — where: src/thumbnails/store.ts
- assumption: `thumbnailLastError` codes are `no_source`, `host_not_allowed`, `fetch_failed`, `type_not_allowed`, `too_large`, `storage_failed`; a successful copy clears the error — where: src/thumbnails/copy.ts
- assumption: "at most 30 fetches" counts requests actually made; order is never-tried first, then oldest attempt, then newest published — why: stops permanent failures starving the rest — where: src/thumbnails/store.ts
- assumption: a non-200 CDN answer is `fetch_failed`; a wrong or unlisted announced type is refused before download as `type_not_allowed`; a short uncompressed body is `fetch_failed` — where: src/thumbnails/copy.ts
- assumption: the thumbnail route checks media exists (404 `media_not_found`), then a copy (404 `thumbnail_not_stored`), then storage (503 `storage_unconfigured`); any `social:access` holder, no per-account scoping — where: src/thumbnails/thumbnail.routes.ts
- scope: three problem codes and a "Media" OpenAPI tag added; the in-memory `fakeStorage.ts` lives in `src/thumbnails/`, imported by nothing in the service — where: src/lib/problemCodes.ts, src/thumbnails/fakeStorage.ts
- default: routine — file and test names, fixture shapes, log wording (5)
- note: the agent created the private `social` bucket in local MinIO with one CreateBucket (the container predates the compose change); MinIO tests skip silently if MinIO is down

## T11 · backend-dev · 2026-12-23
- assumption: followers `change7d` and `baselineAt` are null when the only snapshot at or before `asOf − 7 d` is the latest itself; the page then says the trend is available after 7 days, not a change of 0 — why: a 0 would claim a trend nobody measured — where: src/metrics/kpis.ts
- assumption: the followers KPI uses the newest account snapshot holding a `followersCount`, the baseline the newest such snapshot at or before `asOf − 7 d` — why: the column is nullable — where: src/metrics/metricsView.ts
- assumption: the views-change baseline is the latest snapshot taken at least 20 h before the latest one; if either lacks `views` the change is null — why: plan wording; never difference a measurement against a guess — where: src/metrics/viewsChange.ts
- assumption: diagnosis peers are matched on stored `productType`; a peer needs a usable measurement (latest snapshot has `views` or `reach`); rule values that are not non-negative safe integers are absent — where: src/metrics/diagnosis.ts
- default: two flagged rules with an equal ratio show the earlier in the order views, saved, comments, likes, shares — why: the spec leaves ties open — where: src/metrics/diagnosis.ts
- assumption: `notes.story.final` means the story ended and has a last snapshot; `endedUnread` means ended with none; never both — why: AC-5.4 — where: src/metrics/notes.ts
- default: no snapshot is excluded for being taken after `asOf` — where: src/metrics/metricsView.ts
- scope: `GET /v1/media/{id}` has no period, no peer diagnosis and no views change, and its thumbnail is `null` rather than a 503 without a bucket — why: plan says media routes take no period — where: src/media/media.routes.ts
- scope: one assertion edited in `src/accounts/openapi.test.ts`, outside `touch:` (it pins the exact `/v1/accounts*` path list and the metrics path joins it) — where: src/accounts/openapi.test.ts
- default: the caption's first line is the first non-empty trimmed line; the permalink is shown only if it starts with `https://www.instagram.com/` (second check beside the DB CHECK) — why: stored-XSS defence — where: src/metrics/notes.ts
- default: routine — fixtures by offsets from a frozen `asOf`, the `Metrics` OpenAPI tag, the `invalid_cursor` code (4)
- note: exact BigInt arithmetic for `< 0.6 × median`; 44 diagnosis vectors incl. the D21/D22 partition; /metrics?periodDays=365 over 100 000 snapshots 24–27 ms locally; social-ui (T17) needs a sentence for `invalid_cursor`

## T12 · backend-dev · 2026-12-23
- scope: edited `test-support/fakeInstagram.ts` (distinctive token tails; `echo400` also echoes method, form body and bearer) — why: zero-ending tokens collided with the account id the API legitimately returns, and a POST echo could not reach the code or app secret — where: test-support/fakeInstagram.ts
- reinterpretation: the "key" sentinel is the encryption key as the environment spells it (base64), plus its hex and base64url — why: the key never travels in a request, so what can leak is its text — where: src/secrets.sentinel.test.ts
- reinterpretation: the "first or last 8 characters" check applies to all four sentinels, not only the token — why: stronger at no cost — where: src/secrets.sentinel.test.ts
- assumption: the sentinel test reads the whole database (ciphertext included) as stored output, besides responses and logs — why: AC-3.3; a plaintext column would otherwise go unseen — where: src/secrets.sentinel.test.ts
- assumption: the sentinel test sets `env.instagramApp`, `env.SOCIAL_TOKEN_KEYS`, `SOCIAL_INSTAGRAM_MODE` and `fakeInstagramUrl` directly and restores them in `afterAll` — where: src/secrets.sentinel.test.ts
- default: the AC-8.10 byte comparison normalises the id out of `instance` — why: the id in the path is the caller's own input — where: src/matrix.test.ts
- default: routine — fixtures, labels and test names, helper functions (6)
- note: no defect found; `PLAN_ROUTES` in matrix.test.ts is a literal copy of the plan's API table (a new route goes in both); 1040 tests pass twice

## T13 · backend-dev · 2026-12-23
- reinterpretation: any refused source row aborts the whole run with nothing written, and the dry run reports refusals too (exit 4), rather than "nothing of that table written" — why: the operator learns before applying and no partial history exists — where: scripts/import-prototype.ts (plan amendment routed to the architect)
- scope: added exit 5 (Operai database read or write failed, rolled back) and a post-apply check that exits 4 when a source row is not on the account because another account holds its source id — why: the plan's exit list (0–4) has no code for these — where: scripts/import-prototype.ts (plan amendment routed to the architect)
- assumption: a finished sync_run with `ok` not true is imported as `failed` / `imported_failure`; `finished_at` null stays open, read as `interrupted` — why: never claim success the prototype did not state — where: scripts/import-prototype.ts
- assumption: metric names must match `^[A-Za-z][A-Za-z0-9_]{0,63}$` (so `__proto__` is dropped), at most 64 per snapshot; a snapshot keeping no metric is still imported as `{}` — where: scripts/import-prototype.ts
- assumption: unknown media types become `UNKNOWN`, a non-Instagram permalink becomes null, a username not matching `^[A-Za-z0-9._]{1,30}$` is stored as null — why: same coercions as the sync — where: scripts/import-prototype.ts
- assumption: media_seen, stories_seen and snapshots map to mediaSeen, storiesSeen and snapshotsWritten — where: scripts/import-prototype.ts
- assumption: imported STORY media have `storyEndedAt = null`; the next run that no longer lists the story sets it — where: scripts/import-prototype.ts
- scope: the fixture database `postforge_proto_test` is created by the test if missing and also added to compose's `social-createdb` loop — where: scripts/import-prototype.test.ts, compose.yaml
- default: routine — error-message wording, report layout, helper names, fixture shapes (4)
- note: the Dockerfile's `COPY scripts` also ships the test and fixtures into the image (outside T13's touch; follow-up candidate)

## T17 · frontend-dev · 2026-12-23
- reinterpretation: thumbnail "re-read on `expiresAt` or a failed image" is implemented as a re-read on a failed image only, with no timer and no mount-time expiry check — why: `loading="lazy"` makes an expired link fail exactly when a picture is wanted; a timer or mount check would fire one request per row on a stale page — where: social-ui/src/components/MediaThumb.tsx
- reinterpretation: the chart's text alternative is a visually hidden table beside the `role="img"` wrapper, with no "Show measurements" disclosure (design S4 described one) — why: plan and done-when say a hidden table; a table inside `role="img"` is not exposed; no AC requires the disclosure — where: social-ui/src/components/ViewsChart.tsx (design deviation; QE to judge)
- assumption: watch-time metrics arrive in milliseconds (average shown as s with one decimal, total as whole minutes) — why: design S4, pending T-live — where: social-ui/src/lib/metricFormat.ts
- scope: `MediaThumb` takes `mediaId`, `link` and `size` instead of `url`, and `MediaCard` keys it by the link's url — where: social-ui/src/components/MediaThumb.tsx, MediaCard.tsx
- scope: `notMeasuredSentence` extracted into `lib/rowFormat.ts` and reused by `DiagnosisCell` and the drawer — where: social-ui/src/lib/rowFormat.ts
- default: routine — test ids, Italian wording, fixture shapes, file layout, the `detail` namespace file, `social-detail-*` test ids (6)
- note: RENDERED: yes in a throwaway harness at 1280 and 360 px, dark theme; light theme and Italian not checked

## T20 (attempt 2) · frontend-dev · 2026-12-23
- scope: `social-api/test-support/fakeInstagram.ts` gained a `http404` CDN mode and now serves real decodable 4×4 JPEG/PNG pictures — why: the 22/43-byte stubs are refused by Chromium, so "a thumbnail still shows" was unobservable — where: social-api/test-support/fakeInstagram.ts
- reinterpretation: the connect journeys intercept the authorize URL in the browser (ledger D25, user decision) — where: shell/e2e/social-connect.spec.ts
- assumption: the access and metrics journeys set accounts up through the REST API (start, the fake page's "allow" link, complete) instead of the UI — where: shell/e2e/helpers/socialFixtures.ts
- assumption: accounts and brands are reused across runs (`E2E Postforge`, the fake's `welldsagl` and `other_account`) — why: the API has no delete route — where: all three specs
- default: the "non-holder" is a person with no role (`/no-access`) plus an `employee` sent to another tool — where: shell/e2e/social-access.spec.ts
- default: routine — test names, helper names, timeouts (4)
- note: blocked by the stack (Meta app variables unset, `social` dev DB unmigrated, fake on old code); the person fixed all three. Only AC-8.3 journeys ran (3/3 pass). Whole-suite e2e runs used: 0 of 3

## T3 (rework) · backend-dev · 2026-12-23
- root cause: the start-up tests spawn `bun -e` with cwd social-api, and Bun auto-loads a local env file there, filling in variables the test leaves out on purpose (so the "missing SOCIAL_TOKEN_KEYS" child exited 0)
- default: routine — the child gets `--no-env-file` (verified in Bun 1.4.5) through the single `start()` helper, covering all child-process start-up tests (1)
- note: passes with and without a local env file; orchestrator re-ran it in the main tree: 6 pass

## T3 (rework 2, CORS) · backend-dev · 2026-12-23
- reinterpretation: REVERSES T3's "CORS omits `credentials`": social-api now sends `credentials: true` with the exact `ALLOWED_ORIGINS` allowlist (no wildcard) — why: the shell's `apiFetch` always sends `credentials: 'include'`, so every browser call was blocked (found by the T20 e2e run) — where: social-api/src/index.ts
- scope: the existing preflight assertion in `src/matrix.test.ts` that encoded the defect (no credentials header) was flipped — where: social-api/src/matrix.test.ts
- assumption: Hono also sends `Allow-Credentials` to a disallowed origin; left as is, since no allow-origin is sent there and a browser refuses the answer — where: social-api/src/app.test.ts
- note: new CORS tests in `src/app.test.ts` fail with `credentials` removed; suite 1070 pass

## T20 · frontend-dev · 2026-12-23 (pass 2, commit bb48effe)
- scope: the fake's default dataset gains `mid` (45 days) and 9 test expectations in 3 social-api test files (outside `touch:`) are updated, all pure counts or the dataset's own id list — why: the dataset change was asked for and pure-count updates allowed; the alternative was a fake-only dataset needing `scripts/fake-instagram.ts`, also outside `touch:` — where: social-api/test-support/fakeInstagram.ts, src/sync/run.test.ts, src/instagram/client.test.ts, src/thumbnails/store.test.ts
- reinterpretation: AC-7.12's "a media older than the period only comes back with a longer period" is asserted with `mid`, absent at 30 and present at 60 and 90, instead of the never-stored `old` at 365 — why: `old` is outside the 60-day tracking window — where: shell/e2e/social-metrics.spec.ts
- assumption: an account an earlier run read before the dataset changed is brought up to date by a manual setup sync (`syncViaApi`), not by waiting for the hourly scheduled run — why: the scheduled run is hourly, so a wait would time out — where: shell/e2e/helpers/socialFixtures.ts, social-metrics.spec.ts
- default: routine — `mid`'s caption, picture path and permalink, `alertdialog` selector, `beforeAll` timeout 600 s, prettier on the two spec files (4)

## T20 · frontend-dev · 2026-12-23 (pass 3, commit a7dd5f1a)
- default: routine — spec expectation aligned to the app's designed `@handle (Brand)` label, design F8 (1) — where: shell/e2e/social-access.spec.ts

## QE D3 · devops · 2026-12-24 (fix round 1, commit 5d2d741b)
- scope: allowlisted only the 5 named Postforge findings and left the 72 pre-existing full-history findings of other features alone — why: the task says "exactly those fingerprints", and the other findings are unreviewed and outside the feature — where: `.betterleaksignore`
- reinterpretation: "zero findings on the full-history scan" was checked as zero Postforge findings (0 `social-api` entries, 0 for `compose.yaml:577`, 0 for the allowlist file); the scan total is 72, not zero — why: zero overall is unreachable without allowlisting other features' history — where: `.betterleaksignore`
- default: wrote each fingerprint in both forms, commit-prefixed for history and commit-less for the working tree — why: it matches the meetings and projects-api entries, and the commit-prefixed form breaks on a squash or rebase, which the comment states — where: `.betterleaksignore`
- default: amended the commit once to reword a comment that the scanner flagged — why: the commit is local and unpushed, and the leak was in my own comment — where: `.betterleaksignore`

## QE D1, D2, D4, D5 · frontend-dev · 2026-12-24 (fix round 1, commits cb2c2eac..77e8446b)
- scope: fixed D2 by wrapping the cell content in a `relative` span (the views-change line too), not by editing `@operai/ui` — why: the cause is the library's absolute `.visually-hidden` placed where social-ui gives it no positioned ancestor, and the brief forbids library edits — where: social-ui/src/components/MediaCard.tsx
- assumption: the D1 wording is "Change brand of X" / "Cambia marchio di X", as the QE report suggested, and the dialog titles stay unchanged — why: the aria-label must contain the visible text, and the dialog title is a different control — where: social-ui/src/strings.ts
- reinterpretation: the "Show measurements" table is mounted only while open, with `aria-controls` pointing at an always-present empty container div — why: design.md S4 says to mount it on open, to avoid a hidden table with about 1,400 rows; the always-present container keeps `aria-controls` valid when closed — where: social-ui/src/components/ViewsChart.tsx
- assumption: the singular "media item" is used for one media (en), "contenuto" (it), following the existing `kpi.fromMedia` convention; Italian verbs agree ("Mostrato 1 …") — why: "1 media" is wrong in English, and the neighbouring strings already say "1 media item" — where: social-ui/src/strings/metrics.ts
- default: routine — `filter.singular` and `filter.noun` helpers, `filter.shown(count, type)` kept; pluralisation is `count === 1`, no `Intl.PluralRules` (3)
- scope: the worktree e2e ran with the accounting, refund-release and legal-entities setup skipped and `E2E_SHELL_PORT=5190`; it stopped at the auth fixture (direnv not allowed in the worktree, ENV-FAULT) — where: shell/e2e (no files changed)

## QE D6 + security LOW · frontend-dev · 2026-12-24 (fix round 2, commits 1f74e1c1, 0addea9f)
- default: routine — an inline `relative` span at each of the two BrandsCard placements, as D2 did, rather than a new shared helper (2)
- default: the class-wide guarantee is two DOM assertions (MetricsPage, AccountsPage tests), no source-scanning lint rule; a future table with hidden cell text and no test would not be caught — why: matches D2 and the library-change budget is spent — where: social-ui/src/pages/AccountsPage.test.tsx
- default: the new test excludes the library's hidden table `<caption>`, not a cell; QE measured it harmless — where: social-ui/src/pages/AccountsPage.test.tsx
- scope: only the one stale working-tree entry (577 → 579) changed in `.betterleaksignore`; other stale entries of earlier features left alone — where: .betterleaksignore
- assumption: Postforge-named `betterleaks dir` hits in untracked or gitignored files (`.env`, `dist`, a stale agent worktree) count as zero Postforge findings; the feature git range is clean — where: working tree
- default: the e2e ran against the preview Playwright builds; the D6 repro going red → green is the evidence — where: shell/e2e

## R-E1 test · backend-dev · 2026-12-24 (eval round, commit fa515a4f)
- default: routine — the two scope cases merged into one parameterised loop replacing the old single test; the insights-missing assertions are a superset of the old ones (1) — where: social-api/src/connections/connections.routes.test.ts

## Eval round (D29) · frontend-dev · 2026-12-24 (commits 8b16bfa5..c5d4ca09)
- scope: fixed `MediaCard.tsx`'s opener label for an empty first caption line (`captionOf()`), although no AC names it — why: the caption cell already reads "" as no caption and the opener's name should agree — where: social-ui/src/components/MediaCard.tsx
- assumption: accepted `BrandDialogs.tsx:73` (refocus after name-taken) as unobservable in jsdom, since the field keeps focus with or without the call — why: removing the call left a test that asserts focus green — where: /private/tmp/claude-501/s/817595992243/scratchpad/mutation-eval-round.json
- default: routine — new test files named after the unit (`useSync.test.tsx`, `MediaCard.test.tsx`, `WriteDialogs.test.tsx`), in the repo's existing style (4)
- default: mutation measured with per-test coverage off for all nine files, not only `useSync.ts` — why: one consistent before/after — where: scratch Stryker config

## D30 · backend-dev · 2026-12-24 (tests-only round after the re-eval)
- default: the shared constant lives in a new `sync/manualGap.ts` rather than in `claim.ts` or `runView.ts` — why: `runView.ts` is pure and importing `claim.ts` would pull the database client into it — where: `src/sync/manualGap.ts`
- default: `MANUAL_SYNC_GAP_MS` is no longer exported from `runView.ts` and is imported from `manualGap.ts` by its users — why: one authority for the rule, no re-export that could drift — where: `runView.ts`, `manualSync.ts`, `runView.test.ts`
- assumption: AC-4.12's "no run started in the last 5 minutes" is a strict gap, so a run started exactly 5 minutes ago allows a new one (`startedAt > now() - 5 min` refuses). The DB tests use ±2 s margins and the exact edge is asserted only in pure code — why: the AC does not say what happens at exactly 5 minutes; this matches the existing code — where: `claim.test.ts`, `runView.test.ts`
- assumption: AC-2.13's "more than 7 days old" is a strict `>`, so exactly 7 days is not refreshed, and a `>=` mutant fails a test — why: the AC wording — where: `sync/run.test.ts`
- default: routine — test names and fixture shapes (3)

## D30 · frontend-dev · 2026-12-25 (tests-only round after the re-eval)
- scope: fixed the `AccountsPage.tsx` `showNew` defect in the product code, though the round is tests-only. It is a one-line fix to an existing stated contract (design F3b, the prop doc), found by the triage — where: `social-ui/src/pages/AccountsPage.tsx`, commit 4923bc23 before the rebase, 005a557b on main. (Orchestrator: kept — it enforces a stated design contract, no AC or contract change; QE renders it first.)
- scope: fixed the type error in `TokenBanners.test.tsx:98` (`as never` cast on the unknown reason) because `pnpm build` was red at HEAD — where: `social-ui/src/components/TokenBanners.test.tsx`.
- assumption: killed `MetricsEmpty.tsx:60` with two behaviors: no warning for a non-manager (AC-7.1 empty state) and none for a manager before a press (the component's documented "after a press") — where: `MetricsEmpty.test.tsx`.
- reinterpretation: did not credit the shell e2e for `AccountsPage.tsx:23`; killed it with a unit case instead — where: `AccountsPage.test.tsx`.
- default: accepted router-history and listener-cleanup survivors in `App.tsx` and `useConnectStart.ts` as unobservable under jsdom, with the e2e as the real-browser cover — where: `mutation.json`.
- default: routine — test names, helper shapes and fixture values (about 20 tests); one new scratch Stryker copy.

## D31 · frontend-dev · 2026-12-25 (last tests-only round, package-wide survivor list)
- default: routine — test file names and placement for the new unit tests (5 new files).
- assumption: the hand-applied mutant per kill was run with a scratch script that restores the file after each run — why: ensure no mutation leaks into the commit — where: `git status` clean of product changes before commit e6516a33.
- reinterpretation: `router.tsx:44` and `:64` are accepted as equivalent, not killed — why: probed on the installed TanStack build; the redirect forces `replace: true` and `_strictSearch`, `match.search` and built links are identical under both `validateSearch` variants — where: `mutation.json` D31 entries; the `router.test.tsx` AC-2.8 links test stays as a pin.
- scope: `signedNumber(0)` is killed with a unit test although no caller passes 0 — why: the unit contract (no sign on zero) is cheap and true — where: `src/lib/rowFormat.test.ts`.
- default: Stryker ran on tests before a formatting-only prettier pass on 3 test files — why: formatting only, suite re-run green afterwards — where: commit e6516a33.
