---
spec: 20261222-postforge
status: approved
approved: 2026-12-22
---

# Plan: Postforge — social accounts and Instagram metrics

Spec: `specs/20261222-postforge/spec.md` (approved 2026-12-22, rigor `production`). Decisions: `ledger.md` D1–D16 (inputs, not
reopened). **(R-D17–R-D20)** The design-stage decisions D17–D20 (2026-12-22) are applied where each change is marked, against the spec
re-approved the same day with 88 ACs (AC-7.12 new; AC-2.4, AC-5.3, AC-5.4 and AC-7.6 changed). **(R-D21)** Ledger D21 (2026-12-22) is
applied to the diagnosis rule, `MetricsView`, the diagnosis cell and the AC-5.4 and AC-7.6 rows, against AC-7.6 as reworded for it (88 ACs
still). **(R-D22)** Ledger D22 and D23 (2026-12-22) are applied: D22 widens AC-7.6's case (2) `no_platform_data` to every media no run will
measure again (§ Metrics page figures, Diagnosis; the `MetricsView` comments; the AC-7.6 row), which settles the residual cases R-D21 had
left `awaiting` and raised as a proposed amendment; D23 keeps media past the tracking window unmarked in the table (§ social-ui; the
AC-7.12 row). No AC is added or removed (88), no `reason` is added and no response member changes. **(R-E1, R-E2)** Ledger D29
(2026-12-24, after the official eval) brings two rules the code already followed (decisions T7, T17) into this plan: `scope_missing` for
either missing scope (§ Connect an Instagram account, step 4; the contract row; the AC-2.8 row) and the thumbnail re-read on a failed image only, as
design F10 says (§ Thumbnails; the AC-6.5 row). No AC, route or response member changes. Spec B
(`specs/20261222-editorial-calendar`, draft) is not planned here; § Data model says only how A's model serves it.

## Architecture

### Shape

Postforge is the suite's tenth gated tool: a new Bun backend **`social-api`** (port **8091**, logical DB **`social`**, its own EU
bucket **`social`**) and a new federated remote **`social-ui`** (dev port **5188**, e2e preview slot **5189**) mounted by the shell at the
access-gated splat route **`/social/$`**. The tool's name is **Postforge** in both languages (D15). Auth gains one catalog, `social`,
and one system role, `social-editor` (D12).

```
 browser (shell + social-ui) ──Bearer JWT──▶ social-api ──forwarded JWT──▶ auth GET /authz/resolve (live, every request, fail closed)
        │   ▲                                   │  │
        │   │ presigned GET (thumbnails)        │  └──own credential per account──▶ graph.instagram.com / api.instagram.com (constants)
        │   └──────────── bucket `social` ◀─────┤
        │                                       └──server-side copy──▶ *.cdninstagram.com / *.fbcdn.net (thumbnails only)
        └── top-level navigation only ──▶ www.instagram.com/oauth/authorize ──redirect──▶ shell /social/connect/instagram
```

social-api calls **no other Operai service except `auth`** (`/authz/resolve` with the caller's JWT). It holds no service client in
auth's `SERVICE_CLIENTS`, sends no notification (spec non-goal) and exposes no `/system/*` route. Its scheduler needs no user at all:
it reads the database and Instagram with the account's own stored credential.

Components touched (`groma/` does not exist in this repo, so no component ids; the paths below are the owners):

| Where | What changes |
|---|---|
| `social-api/` (new) | the service: brands, accounts, connect (OAuth), credential cipher, Instagram client, sync runner + scheduler, thumbnails, metrics, media, the prototype import script |
| `social-ui/` (new) | the remote: Metrics page, Accounts page, the OAuth return route, local `ViewsChart` |
| `auth/src/authz/catalogs/social.ts` (new), `auth/src/authz/seed.ts` | the `social` catalog (3 permissions), `seedSocialCatalog`, `seedSocialGrants`, role `social-editor`, `social` in `ALL_APP_IDS` and `DECLARED_CATALOGS` |
| `auth/src/authz/catalogs/uniqueResourceKeys.test.ts` | the expected catalog list gains `social` (keys `social`, `content`, `account` are unused today; verified) |
| `shell/` | `src/lib/tools.ts` (`'social'` ToolId + TOOLS entry), `src/router.tsx` (`loadSocialApp`, `socialRoute` with `createToolAccessBeforeLoad('social')`), `src/strings.ts` (`tools.social`), `vite.config.ts` (`social` remote, `SOCIAL_REMOTE_URL`), `src/lib/runtimeRemotes.ts` (name union), `src/federation/remotes.d.ts`, `src/hooks/useRemoteVersions.ts`, `src/lib/session.ts` (`getSocialApiBaseUrl()`, `VITE_SOCIAL_API_URL` trusted origin, only when set), `src/vite-env.d.ts`, `vercel.json` (CSP). **(R-B1)** `src/index.css` gains `@source "../../social-ui/src";` beside the other remotes' lines: the shell emits the suite's one Tailwind sheet and sees a remote's utilities only through that scan (`shell/src/index.css:4-25`, ADR 20260709 addendum; hours did the same, `specs/20261112-time-tracking/plan.md:241`), so without it social-ui renders with every utility no other source happens to use missing. The runtime key `social` also goes into `public/runtime-config.example.json` (the template every remote is listed in, its `_comment` naming the spec), `RuntimeRemoteConfig` (`social?: string`) and its `resolveRuntimeRemotes` branch with a case in `src/lib/runtimeRemotes.test.ts`, and the federation test stubs `src/federation/__stubs__/socialApp.tsx` and `socialVersion.ts` with their `social/App` and `social/version` aliases in `vitest.config.ts` (the `hours/*` precedent), so the router and About-modal tests resolve the specifiers |
| `shell/playwright.config.ts`, `shell/e2e/` | social-ui preview on `E2E_SOCIAL_REMOTE_PORT` (default 5189), the fake Instagram server on 4999, three journeys |
| `operai-ui/` **(R-D17)** | the four page helpers `Loading`, `LoadFailure`, `PermissionDenied`, `Saved` in `src/components/LoadState.tsx`, with `LoadState.stories.tsx` and `LoadState.test.tsx`, exported with their prop types from `src/index.ts`; `docs/building-pages.md` (the states table) and `docs/design-system.md` (§ Feedback) name them; a changeset for `@operai/ui`. The envelope's one library change (§ The page helpers in `@operai/ui`) |
| `compose.yaml` | `social-createdb` one-shot, `social-api` service, `minio-createbucket` makes the private `social` bucket |
| `mise.toml` | `dev` (social-api, fake Instagram, social-ui), `db:migrate` (createdb + `db:deploy`), `ui:check` consumers: **(R-D17)** `(cd social-ui && pnpm build && pnpm lint && pnpm test)` joins the list after hours-ui |
| `lerna.json`, `.github/workflows/changeset-check.yml` | `social-api`, `social-ui` |
| `tools/env-doctor/manifest.ts`, `tools/env-doctor/templates/production/social-api.env` | the env contract (below) |
| `.railway/railway.ts` | `bucket("social", { region: "ams" })`, service `social-api` (declared first without `source`, provision-tool rule), both in `resources` |
| `scripts/check-shared-copies.ts` | social-api joins `problem`, `logger`, `nulDatabaseError`, `s3ResidencyAllowlist`, `s3ResidencyAddressing` |
| `infra/check.sh`, `infra/README.md` | social lines; § Postforge release runbook |

Not touched: notify-api, every other backend, every other remote. **(R-D17)** `operai-ui` gains only the four page helpers (§ The page
helpers in `@operai/ui`); accounting-ui's and letterheads-ui's copies stay until a later migration. No other new library component — the
chart is social-ui's own, as the consumption bar is projects-ui's; KPI tiles are `Card` + `FactList`; the detail panel is the existing `Drawer`.

### social-api skeleton (copied from the real code, not idealised)

`src/index.ts` follows `hours-api/src/index.ts` exactly: `OpenAPIHono({ defaultHook: invalidRequestHook })` → `cors` (origins
`ALLOWED_ORIGINS`, headers `Content-Type, Authorization, If-Match`, methods `GET POST PATCH OPTIONS`) → `requestLogger()` (method + path
only, never the query: the OAuth return carries `code` and `state` in a body, never a query, but the rule stays) → `bodyLimit` 16 KiB as
a 413 Problem → public `healthRouter` + `setupOpenAPI` → **`app.use("*", jwtMiddleware)` (default deny)** → **`app.use("*",
socialAuthz)`** → area routers → `onError(handleError)` / `notFound(handleNotFound)`. `src/lib/problem.ts` and `src/lib/logger.ts` are
byte-identical members of the `problem` / `logger` shared-copy groups; `errors.ts` is hours-api's (400 `invalid_request` for a body
that fails its schema, 500 detail only in development, logs name + code only). Env is a zod schema in `src/lib/env.ts` with a pure
`parseEnv` that names keys and never values (hours-api `env.ts:67-84`). Prisma 7 + `@prisma/adapter-pg`, generator output
`src/lib/generated/prisma`, raw SQL for CHECKs, partial indexes and triggers (hours-api `schema.prisma:17-20` convention). Dockerfile is
hours-api's two-stage `oven/bun:1.4-alpine`, `USER bun`, `EXPOSE 8091`; `scripts/` is copied into the image (the import runs there).
Dependency versions are the ones hours-api and activities-api already pin (hono 4.13.16, zod 4.6.7, jose 6.2.3, prisma 7.7.0,
@hono/zod-openapi 1.6.3, `@aws-sdk/client-s3` + `s3-request-presigner` 3.1088.0).

**Authorization (AC-8.4–8.10).** `socialAuthz` resolves the caller's permissions from `auth GET /authz/resolve` on **every request,
with no cache** (hours-api's `resolveClient.ts` shape: 2 s timeout, `redirect: "error"`, throws on non-2xx or an unreadable body). It is
NOT accounting-api's `(sub, perm_epoch)` 30 s cache: AC-8.9 says no grant is remembered across requests, and the traffic is a handful of
people (auth's `/authz/resolve` has no limiter; verified in `auth/src/authz/resolve.routes.ts`). A failed resolve is **503
`authz_unavailable`**, never an allow. The middleware then requires `social:access` for every route (403 `forbidden`), before any
record is looked up, so a person without it learns nothing about which ids exist (AC-8.10). Routes that write call
`requireAccountManage(c)` (403 `account_manage_required`). `content:manage` is read by no route (AC-8.7). All three are global, so
there is no condition to evaluate and no per-brand filter anywhere (AC-8.11). `GET /v1/me` reports `{ manageAccounts }` for the UI's
controls; the UI never decides from `usePermissions()` (accounting's rule).

### Connect an Instagram account (US-2; ADR candidate R2)

Instagram API with Instagram Login (verified 2026-12-22 against Meta's "Business Login for Instagram" page): authorize at
`https://www.instagram.com/oauth/authorize`, exchange the code with a **POST** to `https://api.instagram.com/oauth/access_token`
(form body: `client_id`, `client_secret`, `grant_type=authorization_code`, `redirect_uri`, `code`; answer `{ data: [{ access_token,
user_id, permissions }] }`, a 1-hour token), upgrade it with `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token&
client_secret=…&access_token=…` (60-day token, `expires_in`), refresh with `GET https://graph.instagram.com/refresh_access_token?
grant_type=ig_refresh_token&access_token=…` (only a token at least 24 h old and not expired; a token not refreshed for 60 days dies).
The authorization code is valid 1 hour and arrives with a `#_` suffix in the fragment, which the browser never sends anywhere.

The flow:

1. **Start** — `POST /v1/connections` (account:manage). Checks the platform (`instagram` only, else 422 `platform_not_supported`,
   AC-1.4), the app credentials (else 503 `oauth_not_configured`, AC-2.9), the brand (non-archived, AC-1.2) or the account to reconnect.
   Creates a `connect_attempt` row: `stateHash = sha256(state)` where `state` is 32 random bytes base64url, `userId = sub`, purpose
   `connect` (+ `brandId`) or `reconnect` (+ `accountId`), `expiresAt = now + 10 min` (P6). Answers `{ authorizeUrl, expiresAt }` with
   `Cache-Control: no-store`. The URL is built server-side from constants: `client_id`, `redirect_uri = INSTAGRAM_REDIRECT_URI`
   (configured, never from the client — no open redirect), `response_type=code`, `scope=instagram_business_basic,
   instagram_business_manage_insights` (exactly those two, AC-2.1), `state`, `force_reauth=true` (so the person picks the Instagram
   account on purpose; it reduces, not replaces, the AC-2.4 check). Expired attempts older than a day are deleted in the same request
   (a write inside a request, not a sweep).
2. **Instagram** — social-ui sends the browser there with `window.location.assign` (a top-level navigation; a form would be blocked by
   the shell CSP's `form-action 'self'`).
3. **Return** — Instagram redirects to the shell route `https://operai.welld.io/social/connect/instagram?code=…&state=…` (or
   `?error=…&error_reason=…&state=…`). social-ui's route **first** removes the query with `history.replaceState`, then POSTs
   `{ state, code?, error?, errorReason? }` to `POST /v1/connections/complete` with the signed-in person's Bearer JWT. The shell's
   sign-in redirect preserves the full href (`shell/src/lib/session.ts:885`), so an expired session still comes back with the query.
4. **Complete** — account:manage required (live). One statement consumes the attempt:
   `UPDATE connect_attempt SET "usedAt" = now() WHERE "stateHash" = $h AND "usedAt" IS NULL AND "expiresAt" > now() AND "userId" = $sub
   RETURNING …`. No row → **409 `oauth_state_invalid`**, one identical answer for unknown, expired, already used or started by another
   person, and **no call to Instagram's token endpoint** (AC-2.7). An attempt is consumed whatever follows (single use), including a
   cancel or a refusal. Then:
   - `error=access_denied` (with `error_reason=user_denied`) → 422 `connect_cancelled` (AC-2.5);
   - any other `error` → 422 `instagram_refused` (AC-2.6; the UI adds the tester sentence);
   - **(R-I1)** one rule for the three Instagram calls of this step — the code exchange, the upgrade and the identity read: a transport
     fault (timeout, network failure, an answer that cannot be read), a 5xx or a rate limit (HTTP 429 or codes 4, 17, 32, 613, 80002: the
     client's `instagram_unavailable` and `rate_limited` kinds) → **503 `instagram_unavailable`** (AC-2.8: a server fault is answered the
     same wherever it happens; nothing is stored). Every other failure of a call keeps that call's own code, below;
   - code exchange: an OAuthException naming the developer role or tester (classified in `classifyExchangeError`, vectors) → 422
     `instagram_refused` (AC-2.6); any other failure → 502 `instagram_exchange_failed` (AC-2.8). **(R-E1)** Either of the two
     scopes of AC-2.1 (`instagram_business_basic`, `instagram_business_manage_insights`) missing from the exchange's granted
     `permissions` → 422 `scope_missing` (AC-2.8 generic failure), checked right after the exchange and before the upgrade: no upgrade
     or identity call is made and nothing is stored. A grant without `basic` is refused here rather than left to fail at the identity
     read as a 502 `instagram_exchange_failed`, so the person is told to connect again and allow both (the code's rule since T7, ledger D29);
   - upgrade to the long-lived token: any other failure (a 4xx, a dead token) → 502 `instagram_token_upgrade_failed` (AC-2.8);
     **(R-I1)** a transport fault, 5xx or rate limit on the upgrade is the 503 above, not this 502;
   - `GET /v27.0/me?fields=user_id,username` with the new token gives the professional account id and the username; **(R-I1)** any other
     failure of this read is mapped as the exchange's: `classifyExchangeError`'s tester refusal → 422 `instagram_refused`, else 502
     `instagram_exchange_failed`;
   - **reconnect** and `user_id` differs from the account's `platformAccountId` → **409 `account_mismatch`**; the tokens are dropped
     from memory, X is untouched, nothing is created (AC-2.4). **(R-D19)** The problem carries `expectedUsername`: X's
     `social_account.username`, read from the account the consumed attempt names (the username Instagram last reported for X, which
     every run follows), so the page can say which account to sign in as. The username of the Instagram account the person actually
     signed in as is neither returned nor stored. Only an `account:manage` holder can receive it: the route is **M** (403 before any
     lookup) and the attempt is bound to the person who started Reconnect; it discloses nothing new, since every `social:access`
     holder reads X's username in `GET /v1/accounts`;
   - one transaction: upsert `social_account` on `(platform, platformAccountId)` (a new account takes the attempt's brand, re-checked
     non-archived, else 422 `brand_archived`; an existing one keeps its brand, `brandKept: true`, AC-2.3), replace the credential
     (`generation + 1`, encrypted under the current key version with the account id in the AAD), delete the account's `refused_metric`
     rows when the account already existed (AC-5.6, D16), clear `disconnectCode`, set `nextSyncAt = now()` so the first run follows within
     a tick. The `(platform, platformAccountId)` unique index arbitrates two concurrent connects of the same Instagram account.
   - Answer 200 `{ outcome: "connected" | "reconnected", account: AccountView, brandKept }`. The UI navigates to `/social/accounts` and
     shows the confirmation (AC-2.2).
   No part of the code, a token or Instagram's message reaches an answer or a log (AC-2.8, AC-3.1).

Why the return lands on the shell, not on social-api: the JWT lives in the shell's memory (ADR 20260607), so a top-level navigation to
social-api would arrive unauthenticated and need a cookie of its own to bind the person (a second, cookie-based auth path on a JWKS
resource server, with its own CSRF surface). Landing on the shell lets the completion run as the signed-in person with the ordinary
Bearer JWT, and the state row binds the attempt to that person. Rejected: a callback on social-api with a cookie; a pasted token or one
environment variable per account (D3); PKCE as the only binding (Instagram Login documents no PKCE, and PKCE binds a browser, not a
person). The cost accepted: the code appears briefly in the shell's address bar and in Vercel's access log of the page request; it is
single-use, valid 1 hour, and useless without the app secret.

**Versions.** `brand.version` and `social_account.version` are bumped only by a person's write (rename, archive, brand change, disconnect,
connect or reconnect), never by a run's bookkeeping (lease, `nextSyncAt`, username, last error), so an hourly run never turns an admin's
`If-Match` stale. Rejected: last write wins on brand and account writes — cheap here, but the suite's rule since ADR 20260807 / 20261103 is
that a shared record is never written from a stale picture, and two admins renaming one brand is exactly that.

**Disconnect** (AC-2.15) — `POST /v1/accounts/{id}/disconnect` deletes the `social_credential` row, sets `disconnectCode =
'disconnected_by_user'`, clears any lease (a run in flight loses its fence, below). **(R-B2)** From the moment the disconnect commits, the account shows no run
in progress (`sync.runningRunId` is read from the live lease, never from an open run row); the run in flight is refused at its next data
write (the fence's `FOR SHARE` makes the disconnect wait for a data write already under way, so nothing is written after it), stops at once
and ends itself `failed` `lease_lost` through the one unfenced write, its end (§ The sync runner). A quick Reconnect can therefore start a
new run while the old one is still ending, and at no read do two runs of the account read `running`. Instagram Login offers no revoke endpoint, so the
token stays valid at Meta until it expires (≤ 60 days) unless the account owner removes the app in Instagram's settings; the runbook says so.

### The credential (US-3; ADR candidate R1)

There is no encryption helper in the repo (verified: no `aes-256-gcm`, `createCipheriv` or `subtle.encrypt` in any service; notify-api's
Web Push uses the `web-push` library). social-api adds three small modules:

- **`src/lib/secret.ts`** — `class Secret` wrapping a string: `toString()`, `toJSON()`, `util.inspect.custom` and `Bun.inspect.custom`
  return `"[redacted]"`; `reveal()` is called in exactly two places (the Instagram client's request builder and the cipher). Every
  token, code, the app secret and every key is a `Secret` from the moment it is read.
- **`src/lib/redact.ts`** — `redactText(text, secrets)`: replaces every known secret value, then scrubs `access_token=`, `client_secret=`,
  `code=` query parameters and `Bearer …`, then truncates to 300 characters. Used on the one piece of foreign text kept (Instagram's
  `error.message`, stored sanitised on the run, AC-3.3, and never returned).
- **`src/crypto/credentialCipher.ts`** — AES-256-GCM with node:crypto (`createCipheriv("aes-256-gcm", key, iv)`): a fresh 12-byte random
  IV per encryption, the 16-byte tag appended to the ciphertext, AAD = `social-credential|<accountId>|<keyVersion>` so a ciphertext copied
  onto another account's row does not decrypt.

**Keys.** `SOCIAL_TOKEN_KEYS` = comma-separated `<version>:<base64 of exactly 32 bytes>`, versions distinct positive integers, required in
every environment; the **highest version is current** (one variable, no "current" that can disagree with the list). Missing or malformed
→ exit 1 naming `SOCIAL_TOKEN_KEYS`, never its value (AC-3.6). Rotation (AC-3.5): add `N+1` beside `N`; new encryptions use `N+1`; a
credential under `N` still decrypts and is re-encrypted under `N+1` at its next refresh (at most 7 days later, the refresh rule); then
`bun run credentials:key-versions` (an operator script that prints a count per version, no value) shows when `N` can be removed. A
credential whose version is not configured reads `disconnected` with reason `key_unavailable` (derived on read, no crash), and is not
synced. The key and the app secret are Railway variables (D4); the key is generated by a person (`openssl rand -base64 32`) and kept in
1Password; it never passes through a conversation or a commit.

**Where the plaintext exists.** Only in a `Secret` in memory between a decrypt and the outbound call, and between an exchange/refresh
answer and its encryption. It is never a Prisma parameter, never in a log, an answer, an error body, the OpenAPI document or a URL a log
can see — for data reads the Instagram client sends it as `Authorization: Bearer` (**to verify, T-live**: Meta's Instagram Login pages
document `access_token` as a query parameter; if `graph.instagram.com` does not accept the header for `me`, `me/media`, `me/stories` and
`insights`, the client falls back to the query parameter, which D4 allows "where the API accepts" no header, and redaction covers it). The
token upgrade and the refresh are documented only with the token (and, for the upgrade, the app secret) in the query: those two URLs exist
only inside the client and are redacted before anything could log them. The Instagram client never lets a foreign error escape: every
failure becomes `IgError { kind, code, subcode?, status? }` with **no message from fetch or Bun** (the meetings `GoogleApiError` rule);
Instagram's own `error.message` is carried only as a redacted `detail` used for metric classification and the sanitised run message.

### The Instagram client (`src/instagram/`)

Ported from the prototype's `src/instagram.ts`, with these changes:

- **Version pinned in code: `GRAPH_API_VERSION = "v27.0"`** (verified 2026-12-22: Graph API v27.0 was released 2026-11-04 and is the
  latest; v25.0 is available until 2028-07-29, v24.0 — the prototype's default — until 2028-02-18; v27.0's end date is not yet
  published). A version is a code constant like a model id, not an environment variable; a bump is a commit that reruns the client tests
  and the live probe.
- **Hosts are constants** — `graph.instagram.com`, `api.instagram.com`, `www.instagram.com` — `https`, `redirect: "error"`, 10 s per call
  (`AbortSignal.any` with the run's deadline), JSON answers read with a 1 MiB cap (the BAZG `readCapped` shape), `retry` none. In
  `SOCIAL_INSTAGRAM_MODE=fake` the three become the loopback fake (`http://localhost:4999` by default); fake is **refused when
  `NODE_ENV=production`** (exit 1), as `MEETINGS_AI_PROVIDER=fake` is.
- **Pagination** — `me/media?fields=…&limit=50`, newest first, stopping at the first media older than 60 days (P7). `paging.next` is
  followed only when its host is exactly `graph.instagram.com` over https; its `access_token` parameter is removed and the token is sent
  as the header. At most 20 pages (1 000 media) per run. **(R-D18)** This 60-day **tracking window** (`TRACKING_DAYS`, a constant of
  `src/sync/`) is not the metrics page's period: a longer period chosen on the page never widens what a run lists, measures or copies
  (AC-5.3, AC-7.12).
- **Metrics per product type** (checked against the Instagram Media Insights reference, 2026-12-22): REELS `views, reach, likes,
  comments, saved, shares, total_interactions, ig_reels_avg_watch_time, ig_reels_video_view_total_time`; FEED `views, reach, likes,
  comments, saved, shares, total_interactions`; STORY `views, reach, replies, shares, total_interactions, navigation, follows,
  profile_visits` (the prototype's sets; every name is in the current table). `plays` and `impressions` are not requested (`views`
  replaced `plays`; `impressions` is deprecated for media after 2024-07-02). `viewers` is **not** requested: Meta recommends it over
  `reach`, but the changelog entry introducing it says "Not available for the Instagram API with Instagram Login" — so `reach` stays the
  base of the rates (risk R-1). An unknown product type is measured with FEED's set (prototype).
- **Values** — a metric absent from the answer is "no value" (Meta: "returns an empty data set instead of 0"), shown as a dash, never 0.
  `total_value.value ?? values[0].value`; an object value (`navigation` broken down) is flattened to `navigation_<part>` plus the sum, as
  the prototype does. Each value must be a finite number ≥ 0; anything else is dropped and counted.
- **Refused metrics (AC-5.1)** — the prototype's "drop the named metric, else drop the last one, and remember it" would, on any 4xx that
  is not about a metric (a story archived early, a deleted media), drop and remember every metric of that product type for good. The
  port only remembers a metric when Instagram answers **code 100 and names that metric**; a 4xx that names none is answered by asking each
  remaining metric alone: a metric refused alone with code 100 is remembered, and if every single-metric request fails the same way the
  **media is skipped** (AC-4.8) and nothing is remembered. Code 10 "Not enough viewers" (story values under 5) skips the media without
  remembering anything. Remembered refusals are `refused_metric (accountId, productType, metric)`, cleared on reconnect (AC-5.6).
- **Error classification** (`classifyIgError`, a pure function with vectors): code 190 (any subcode) or HTTP 401 → `token_invalid`
  (account disconnected, AC-2.11); codes 4, 17, 32, 613, 80002 or HTTP 429 → `rate_limited`; 5xx, timeout, network → `instagram_unavailable`
  (AC-2.12, token state unchanged); code 100 → `invalid_parameter` (metric handling); 10 → `not_enough_viewers`; other 4xx → `client_error`.
- **Carousels** — one row with the album's own figures; `children` are never requested (AC-5.5; Meta: insights are not available for
  media inside an album). Where a FEED media gets no `likes`/`comments` insight, its `like_count`/`comments_count` are recorded under those
  names (AC-4.4).
- **Units (to verify, T-live)**: the reference does not state the unit of `ig_reels_avg_watch_time` and `ig_reels_video_view_total_time`;
  the prototype treats both as milliseconds (s = /1000 with one decimal; min = /60 000 rounded, AC-7.8). The live probe confirms it.

### The sync runner and its scheduler (US-4; ADR candidate R3)

**One run** (`src/sync/run.ts`), for one claimed account, under a **20-minute deadline** (an `AbortSignal` every call shares):
1. Decrypt the credential (`key_unavailable` → the account is not claimable at all, see below).
2. If `refreshedAt` is more than 7 days old, refresh first (AC-2.13): new expiry and `refreshedAt`, re-encrypt under the current key
   version (AC-3.5), written with a CAS on `generation` (a reconnect in between wins; the run then ends `failed` `credential_replaced`).
   Refresh `token_invalid` → disconnect (credential deleted, `disconnectCode = 'token_invalid'`); any other failure → run `failed`
   `refresh_failed`, `lastErrorCode` recorded, the still-valid token untouched, the next run retries.
3. `me?fields=user_id,username,followers_count,follows_count,media_count` → one `account_snapshot`; the account's `username` follows.
4. `me/media` (60 days) and `me/stories`. A failed stories listing leaves the run `ok` with `warningCode = 'stories_unavailable'` and 0
   stories (AC-4.9). A successful listing marks every known story of the account not in it, without `storyEndedAt`, as ended now.
5. Each media: upsert (type, product type, caption, permalink — accepted only as `https://www.instagram.com/…`, else stored null —,
   publish time; caption and permalink follow edits, `firstSeenAt` kept, `lastSeenAt` set), measure, and when at least one value came back
   insert one `media_snapshot` (AC-4.2). One media's 4xx skips it (AC-4.8); `token_invalid` or `rate_limited` stops the run.
6. Thumbnails for media that have none (below), at most 30 fetches per run.
7. End: `UPDATE sync_run SET "endedAt", outcome, counts … WHERE id = $run AND "endedAt" IS NULL`, release the lease only if it is still
   this run's (`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = $id AND "leaseRunId" = $run`), both in one
   transaction. **(R-B2)** This is the one write with no lease condition (§ The fence); every exit of a run — `ok`, each `failed` code, the
   deadline's `run_timeout`, a failed fence's `lease_lost` — goes through it.

What a run wrote before failing stays (AC-4.7): each media is its own short transaction, never one transaction across HTTP calls.

**The claim.** On `social_account`: `nextSyncAt`, `leaseUntil`, `leaseRunId`. A scheduled claim is one statement:

```sql
UPDATE social_account SET "leaseUntil" = now() + interval '30 minutes', "leaseRunId" = $run, "nextSyncAt" = now() + interval '60 minutes'
WHERE id = $id AND "nextSyncAt" <= now() AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
  AND EXISTS (SELECT 1 FROM social_credential c WHERE c."accountId" = social_account.id
              AND c."expiresAt" > now() AND c."keyVersion" = ANY($configuredVersions))
RETURNING id
```

The `sync_run` row is inserted in the same transaction. Only the instance whose statement returns the row runs; moving `nextSyncAt`
in the same statement makes the account read **once per scheduled period** even with two instances (AC-4.5). A manual claim (AC-4.12)
has the same lease condition, no `nextSyncAt` condition, and `NOT EXISTS (a run of this account started in the last 5 minutes)`; it does
not move `nextSyncAt`. A refused manual claim answers by reading why: a run in progress (409 `sync_in_progress` with its id — the live
lease's `leaseRunId`, the same id `sync.runningRunId` shows, R-B2), a run
started less than 5 minutes ago (429 `sync_throttled`, `Retry-After` and `nextPossibleAt`), no usable credential (409
`account_disconnected`) (AC-4.13).

**The fence.** Every **data** write a run makes — media upsert + snapshot, account snapshot, refused metrics, thumbnail record — runs in a
transaction that first checks `SELECT 1 FROM social_account WHERE id = $id AND "leaseRunId" = $run AND "leaseUntil" > now() FOR SHARE`.
A run whose lease expired (its instance paused) or was cleared (a disconnect) can therefore write no data, so "at most one run in progress"
holds for writes, not only for starts. The 20-minute deadline is below the 30-minute lease, so a healthy run never outlives its lease.
**(R-B2)** A run whose fence fails stops at once — no further Instagram call, no further data write — and ends itself `failed` `lease_lost`.
Its end (step 7) is the **one write without the fence**: it touches only the run's own row (`WHERE id = $run AND "endedAt" IS NULL`, no
lease condition) and releases the lease only if it is still this run's, so it can neither write account data nor free another run's
lease, and it must succeed precisely when the fence has just failed — fenced too, a fenced-out run could never record `lease_lost` and would
stay open. If the end write itself fails (the database is unreachable), the row stays open and reads `interrupted` (below).

**Running and interrupted** (AC-4.10) are derived on read **from the account's live lease, never from open run rows (R-B2)**: an open run
(`endedAt IS NULL`) reads `running` exactly while it holds the lease (`social_account."leaseRunId" = run.id AND "leaseUntil" > now()`) and
`interrupted` otherwise; an ended run reads its outcome. One pure `runOutcome(run, lease, now)` decides it for every `RunView`, and
`AccountView.sync.runningRunId` is `leaseRunId` while `leaseUntil > now()`, else `null`. Because the lease is one column pair on the account,
at most one run of an account reads `running` at any read, whatever rows are open (AC-4.5, AC-2.15). A run older than 30 minutes without an
end reads `interrupted` — its lease, taken by the statement that inserted it, lapsed at `startedAt + 30 minutes` — and does not stop the next
claim (AC-4.10); a run whose instance died is still `running` until then, as the spec's 30-minute rule says. A run whose lease a disconnect
cleared reads `interrupted` until it reaches its next fence and ends `lease_lost` (bounded by one Instagram call's timeout),
or for good if its process is gone. Nothing sweeps it (AGENTS.md: derived lifecycle state is computed on read).

**The tick** (`src/sync/scheduler.ts`): every 60 s, per process, `SELECT id FROM social_account WHERE "nextSyncAt" <= now() …`, then a
claim per account; claimed runs start without awaiting each other (at most 4 concurrent per process), each with its own deadline and its
own error boundary, so one account's failure or slowness does not delay another's (AC-4.11). `setInterval` + `unref`, a per-process
`running` flag for the select only, off under `NODE_ENV=test` and with `SOCIAL_SYNC=off` (activities-api `dueReminders.ts:153-168`
shape). A newly connected account has `nextSyncAt = now()`.

Why a claim even with one replica: a Railway deploy runs the old and the new instance side by side for a while, which is exactly the
prototype's "two copies sync twice" (`src/sync.ts:9`). social-api is therefore **not** added to `scripts/check-single-replica.ts`: its
correctness does not depend on one process, and the claim test proves it with two instances. Railway still runs it with `replicas: 1`.

Rejected: an advisory lock (a session lock is unsafe with Prisma's pool; a transaction lock would hold a transaction across every
Instagram call); meetings-api's SKIP LOCKED job queue (built for asked-for work in a single replica; a recurring observation is not a
queue of requests); a Railway cron service (a second deploy unit with the same credentials, and still needing the claim); the prototype's
unclaimed interval (F4); on-demand only (below).

**Why ADR 20261118 (exchange rates "never by a scheduler") does not apply.** That ADR is about *reference data*: a figure other numbers
are computed from, published once by its source and readable from it later, so fetching it when someone needs it loses nothing and a
scheduler would only add a writer nobody decided. Instagram's insights are an *observation of a changing state*: each answer is the
lifetime value **now**; the value an hour ago can never be read later, and a story's insights cease to exist 24 hours after it was posted
(Meta: "Story media metrics are only available for 24 hours"; the `story_insights` webhook is not supported with Instagram Login). On
demand cannot collect a series whose past the source deletes. The tick is also not "an action toward a person" (ADR 20261118 reminders),
so it needs its own ADR (R3). Everything else in the rates ADR **does** apply and is followed: constant hosts, `redirect: "error"`,
timeouts, size caps, codes instead of echoed bodies, a refused or failed fetch recorded as an attempt (the run), never a default value.

### Thumbnails (US-6; ADR candidate R4, thumbnail half)

During a run, for a media with no stored thumbnail: the source is `thumbnail_url` (video, reel), else `media_url` for IMAGE and
CAROUSEL_ALBUM (prototype rule). Meta now omits `media_url` for video with copyrighted audio (changelog, "Download and copyright
protections"); `thumbnail_url` is the documented fallback, and a media with neither records `no_source` and shows the placeholder. The
fetch (`src/thumbnails/copy.ts`):

- URL: `https`, no userinfo, default port, host equal to or ending in `.cdninstagram.com` or `.fbcdn.net` (label boundary checked, a
  constant list; in fake mode exactly the fake's origin). Anything else → `host_not_allowed`, no request.
- `redirect: "error"`, 10 s, `Content-Length` precheck and a streamed cap of **10 MiB** (P5), `Content-Type` in `image/png`, `image/jpeg`,
  `image/gif`, `image/webp` **and** the first bytes match that type's signature (no decoder runs; SVG is never accepted) → else
  `type_not_allowed` / `too_large` / `fetch_failed`.
- Stored with `PutObject` under `thumbnails/<mediaId>/<uuid>` (key fixed by the server) with its content type; then the media row records
  `thumbnailKey`, `thumbnailType`, `thumbnailBytes`, `thumbnailStoredAt`. A failure records `thumbnailLastError` and
  `thumbnailLastAttemptAt` and never fails the run (AC-6.2). A media without a stored copy is tried again by every run that lists it,
  imported media included; one with a copy is never fetched again (AC-6.3).
- Delivery (AC-6.5): the metrics answer carries `thumbnail: { url, expiresAt }` — a presigned GET minted by social-api for a
  `social:access` holder, `ResponseContentType` pinned to the stored type, `Content-Disposition: inline`, valid **15 minutes** (a page of
  images loads lazily over minutes; activities-api's 60 s is for a click). `GET /v1/media/{id}/thumbnail` re-issues one. **(R-E2)**
  social-ui re-reads on a failed image only, as design F10 says: `MediaThumb`'s `onError` asks the route **once** per mount for a new
  link (the placeholder shows while it is read), and a second failure, a 404 `thumbnail_not_stored` or a failed read leaves the
  placeholder for the rest of the mount, never a loop. `loading="lazy"` makes an expired link fail exactly when its picture comes on
  screen, so the re-reads are as many as the pictures wanted; an image already drawn stays drawn after its link expires. `expiresAt`
  stays in the answer as information and nothing schedules on it. Rejected for the re-read: a timer on `expiresAt` or a check of it at
  mount (one request per row of a page left open, whether or not the row is ever looked at; decisions T17, ledger D29). Rejected: an `<img src>` pointing at a social-api route that redirects to a fresh link
  (an `<img>` cannot send the in-memory Bearer JWT, ADR 20260607, so the route would need a cookie or a token in its URL). The browser fetches only the bucket host (`https://t3.storageapi.dev`, already in
  the shell CSP's `img-src`); no Meta host is in any CSP directive, so the CSP is a second guard behind the e2e check (AC-6.4).

Storage is activities-api's `src/lib/storage.ts` shape reduced to `putObject`, `mintPresignedGet`, `deleteObject` (spec B adds the
presigned POST for previews), with the EU residency check copied from `activities-api/src/lib/s3Residency.ts` (joining the
`s3ResidencyAllowlist` / `s3ResidencyAddressing` shared-copy groups) and run at startup. `SOCIAL_S3_*` is required in production; locally
it points at MinIO, and when it is unset outside production the run skips thumbnails (`storage_unconfigured`) and the page shows
placeholders.

### Metrics page figures: computed by social-api, not in the browser

Every figure on the page — the three KPIs, each row's views change, rates and diagnosis, the "may still change" and story marks — is
computed by social-api (`src/metrics/`, pure functions over one read) and returned by `GET /v1/accounts/{id}/metrics`; the browser
formats and selects, and sums nothing. Reasons: (1) the windows ("last 7 days", "less than 48 hours", "at least 7 days old", "≥ 20 hours
before the latest") read a clock, and the suite's rule since ADR 20261126 (amended 2026-11-27) is that a figure derived for a moment
states it and is judged on the owner's clock (`asOf` in the answer), never the browser's; (2) the diagnosis is a domain rule that spec B
(a content's linked metrics) and any later consumer must read identically, so it has one implementation with golden vectors
(`src/metrics/diagnosis-vectors.json`); (3) the data has one owner, so there is nothing to compose across owners. ADR 20261116 would
*allow* the browser to fold a complete bounded read, but allowing is not a reason to: it would put the rule and the clock in the browser.
The type filter (AC-7.4) is a selection in the browser over the complete answer, which is why the KPIs and the diagnosis cannot move with it.

**(R-D18) The period (AC-7.12) is a server parameter, not a browser selection.** `GET /v1/accounts/{id}/metrics?periodDays=30|60|90|365`
(default 60, P7) decides which media the answer carries and therefore which media are the diagnosis peers; the medians are the server's,
so the browser cannot narrow a longer answer without recomputing them. The answer states `periodDays` and `periodFrom = asOf −
periodDays × 24 h` (instants counted back from `asOf`, as the 7-day KPIs are; not Europe/Zurich calendar days), and a media belongs to the
period when `publishedAt > periodFrom`, the same strict bound as the 7-day rule. The type filter stays a browser selection over that
answer, so it only ever selects within the period. The three KPIs are computed over their own sets — followers from `account_snapshot`,
the 7-day sums from the media with `publishedAt > asOf − 7 days` — never from the period's rows, so they are identical for every period
(7 ≤ 30, but the rule does not lean on it). A media outside the period is only left out of the answer: nothing is deleted, flagged or
hidden in storage, and a longer period shows it again. A media past the tracking window that the period reaches is read with its last
snapshot like any other; no run adds one, so its figures (latest values, views change, rates) are the same at every read (AC-5.3); its
diagnosis can still change, because its peers move with the period and with time. Rejected: always answering 365 days and selecting in
the browser (the diagnosis would move into the browser, or each row would carry four diagnoses); a free number of days (the spec names
four values, each a tested case, and a free value is an unbounded read).

Rules (`src/metrics/`), with the prototype's differences stated:
- **Followers (AC-7.2)**: latest `account_snapshot`; the baseline is the latest snapshot taken at or before `asOf − 7 days`; `change =
  latest − baseline` or `null` (UI: "available after 7 days").
- **Views and saves + shares of the last 7 days (AC-7.3)**: media with `publishedAt > asOf − 7 days`, all types; each contributes its
  latest `views` (resp. `saved + shares`), absent = 0; `mediaCount` counts every such media, measured or not.
- **Views change (AC-7.5)**: latest `views` minus the `views` of the latest snapshot taken at least 20 h before the latest one (the
  prototype's lateral join), or `null`.
- **Rates (AC-7.5)**: base = `reach` when the latest measurement has it, else `views`, else none; `rate = round_half_up(n × 1000 /
  max(1, base))` in tenths of a percent (rounded once, on the server; the UI prints `x / 10` with one decimal through `formatNumber`).
  The prototype's `reach || views` also used views when reach was 0; the spec says "when reach is absent", so a reach of 0 is a base (of 1).
- **Diagnosis (AC-7.6, AC-7.7)**: **(R-D18)** peers = media of the same account and product type published within the chosen period
  (`publishedAt > periodFrom`) with a measurement, the media included, so one media can be judged differently under two periods.
  **(R-D19, R-D21, R-D22)** A media has a **usable measurement** when its **latest** snapshot holds `views` or `reach` (the key present, 0
  included); only such a media is judged against peers. Whether a run will measure a media again is one pure predicate of `src/metrics/`,
  `noRunWillMeasure(media, asOf)` ⟺ (`productType = 'STORY'` and `storyEndedAt` set) or not `inTrackingWindow(publishedAt, asOf)` (an
  ended story's snapshots are final, AC-5.4; a media past the window is never listed again, AC-5.3). A media without a usable measurement
  gets the **first** of these that applies (AC-7.6's order), and only the last reads `awaiting`:
  (1) `productType = 'STORY'`, `storyEndedAt` set, no snapshot → `not_measured` `story_ended_unread` (it ended before any run could read it,
  and no run will: AC-5.4); (2) **(R-D22)** `noRunWillMeasure`, at least one snapshot, and its latest snapshot holds neither `views` nor
  `reach` → `not_measured` `no_platform_data` — an ended story at any age, or any media past the tracking window (an imported prototype
  snapshot with only `likes` is the common case); (3) no snapshot and `publishedAt` outside the tracking window → `not_measured`
  `outside_tracking_window` (no run lists it again: AC-5.3); (4) anything else → `awaiting`, which is exactly a media a run will still
  measure (inside the tracking window and not an ended story — a live story included) with no snapshot yet or whose latest snapshot holds
  neither `views` nor `reach`. So, for a media without a usable measurement, `not_measured` ⟺ `noRunWillMeasure` and `awaiting` ⟺ its
  negation: (1), (2) and (3) split the first set by "ended story or not" and "snapshot or not", and no media is `awaiting` forever.
  **The latest snapshot decides, in both cases:** an ended story or a media past the window whose latest snapshot holds neither `views`
  nor `reach` while an earlier one did reads `no_platform_data` (the figures the row shows are the latest's, dashes for both, AC-5.1; an
  earlier value is not carried forward), and a media a run will still measure in the same state reads `awaiting`, because the next run's
  snapshot decides again. With a usable measurement: fewer than 3 peers →
  `too_few_peers`, else the five rules below. **The window test is the run's own**: one pure `inTrackingWindow(publishedAt, at)` ⟺
  `publishedAt > at − TRACKING_DAYS × 24 h` in `src/sync/trackingWindow.ts`, which the listing's stop (§ The Instagram client, Pagination)
  and the diagnosis (at `asOf`) both call, so "the run would still read it" and "not `outside_tracking_window`" cannot disagree; because
  the 60-day period's `periodFrom` is the same instant under the same strict `>`, reason (3), and (2) for a media that is not an ended
  story, appear only at `periodDays` 90 and 365.
  `awaiting` and each `not_measured` reason depend on the media, its snapshots and `asOf` only, never on `periodDays` or on peers. **Precedence (1) over (3):** an ended story
  with no snapshot reads `story_ended_unread` even when it was published more than 60 days ago, because the window is not how a story is
  read (runs read stories from `me/stories` while they are online, not from the 60-day listing), so its end is the true cause, and
  because a reason must not change from one visit to the next only because the story aged; it also keeps `notes.story.endedUnread` and
  reason (1) one predicate at every age. (1) and (2), and (2) and (3), never meet (one needs a snapshot, the other none), so the order
  matters only between (1) and (3). A story whose end was never recorded (every stories listing since failed, or the account is
  disconnected) has no `storyEndedAt`: past the window, with no snapshot it reads (3) until the next successful listing marks it ended,
  then (1) — both true; with a snapshot lacking both it reads (2) before and after. A media of a disconnected account inside the window
  stays `awaiting` until it leaves the window, then (2) or (3); its banner (AC-2.14) says why no run reads it. **(R-D22)** The one way a
  `not_measured` media can read otherwise on a later visit: a run already under way listed it while it was still inside the window (its
  listing tests the window at its own time) and writes its snapshot after a read had already judged it past the window. That run's
  20-minute deadline bounds it, it happens at most once per media, and the next read judges the media by that snapshot (measured, or
  (2)). Accepted: the later read is right, and nothing is stored from a diagnosis. `notes.story.endedUnread` ⟺ reason `story_ended_unread` is computed once, from (1), so no client ever
  overrides a diagnosis from a note. Five rules: `views` (absolute), `saved`,
  `comments`, `likes`, `shares` (each over the base above, divided by at least 1). For each rule the reference is the median of the
  peers' **values** — a peer without that metric has no value and is left out, and a media without it is not judged by that rule (the
  prototype counted a missing numerator as 0, which would flag "few shares" on a media whose `shares` Instagram refused: AC-5.1 says a
  missing metric is a dash, never zero). Median of an even count = the upper middle value (`sorted[floor(n/2)]`). A rule whose median is
  0 or that has no values is ignored. Flagged when `value < 0.6 × median`; of the flagged rules only the lowest ratio is returned
  (`flagged`, `rule`); none flagged → `in_line`. The advice text is UI copy (en/it), keyed by rule.

### social-ui

Routes (TanStack Router, basepath `/social`, accounting-ui's per-mount router): `/social` → `/social/metrics`; `/social/metrics?account=<id>&period=30|60|90|365` (**R-D18**)
(AC-7.1: the picker when there are two or more accounts, none with one, the empty state with **Connect Instagram** for a manager and an
explanation for others); `/social/accounts` (brands and accounts, connect, reconnect, disconnect, change brand, token state and dates);
`/social/connect/instagram` (the OAuth return, above). `TabNav` Metrics | Accounts. A `Banner` on both pages for any `expiring` or
`disconnected` account; **Reconnect** only when `/v1/me` says `manageAccounts` (AC-2.14). **(R-D20)** On the Metrics page that is every
account needing attention, not only the chosen one: the chosen account's banner first (from the `/metrics` answer's `account`, the
freshest read), then the others in `GET /v1/accounts` order (the frame's read, re-read after every write and connect); banners are not
figures, so AC-7.1's "about the chosen account only" does not narrow them. Table: `DataTable` (thumbnail cell `<img
alt="…">` or a neutral placeholder; dash for an unmeasured metric). Detail: the library `Drawer` (focus moves in, Escape and the close
button dismiss, focus returns), the permalink as `<a target="_blank" rel="noopener noreferrer">`, the chart a local `ViewsChart` (SVG,
`role="img"`, an `aria-label`, and a visually hidden table of the points as its text alternative; fewer than two points → the sentence,
AC-7.9). **Sync now** posts and then polls `GET /v1/runs/{id}` every 3 s until it no longer reads `running` (AC-4.12; an `interrupted`
read stops the poll too, R-B2); it is disabled with the reason while a run is in progress — `sync.runningRunId` is set, i.e. the account's
live lease, never an open run row (R-B2) —, while throttled (from `nextManualAt`) or when the account is disconnected (AC-7.10). Strings: `src/strings.ts` `en` +
`it: typeof en` via `selectStrings`, parity and hard-coded-copy tests as accounting-ui; every problem code social-api can return has a
string (a cross-package test reads social-api's `src/lib/problemCodes.ts`, AC-10.2); dates and numbers only through `formatDate`,
`formatDateTime`, `formatNumber` (AC-10.3). The "Postforge" name is a proper noun, the same in both catalogs.

**(R-D18)** The period control (the four values, 60 chosen when the address has none) writes `period` into the address beside `account`
with `replace`; an address with any other `period` value reads as 60 and is corrected with `replace` before any request, so the API never
receives a value the UI did not offer. Changing the period re-reads `/metrics` with `periodDays` and keeps the type filter's choice; the
table caption and the per-type empty state name the answer's `periodDays`, and the KPI tiles say "last 7 days" whatever the period.
**(R-D19, R-D21)** The diagnosis cell renders `diagnosis.kind` and, for `not_measured`, its `reason`, from one typed
`Record<NotMeasuredReason, string>` per catalog (a reason without a text fails the typecheck): `story_ended_unread` "Not measured: it
ended before it could be read", `no_platform_data` "Not measured: Instagram returned no data", `outside_tracking_window` "Not measured:
too old to be measured"; a reason this build does not know (a newer social-api) reads "Not measured", never "Awaiting the first
measurement". No note overrides it: the design's UI override is withdrawn. `account_mismatch` is shown as "Sign in to Instagram as @<expectedUsername>"
(a sentence without the name when the extra is absent). **(R-D23)** A row past the 60-day tracking window carries no mark and the answer
no `tracked` member: such rows render like any other, with their last measurement, and the one static footnote under the media table
(design's `table.footnote`, AC-5.2's page-level note) says that media older than 60 days keep their last figures. The browser never
computes the window (it would need `TRACKING_DAYS` and a clock), which is why a row mark would have needed a contract field; D23 rejected
both. **(R-D20)** Rename is offered on active brands only; this is a UI default:
`PATCH /v1/brands/{id}` still accepts `name` on an archived brand (no AC narrows it, and narrowing the API would be a contract change no
decision asked for). **(R-D17)** The four state helpers come from `@operai/ui`, wrapped in social-ui's `src/components/LoadState.tsx`:
thin adapters that bind `strings.common` and the `social-*` test ids and pass `statusOf(error)` / `errorMessage(error)` from
`src/lib/errors.ts` (operai-ui README § Adopting, point 5: an adapter binds copy and test ids; it holds no markup of its own, so it is
not a copy). On social-api's reads a 503 is only `authz_unavailable` (a thumbnail's `storage_unconfigured` is drawn by `MediaThumb` as the
placeholder, never through the ladder), so the ladder's status-based 503 rung says the right thing.

### The page helpers in `@operai/ui` (R-D17)

Today `Loading`, `LoadFailure` and `Saved` live in `letterheads-ui/src/components/LoadState.tsx` and were copied into
`accounting-ui/src/components/LoadState.tsx` and `accounting-ui/src/components/Saved.tsx`; `PermissionDenied` is in both apps'
`src/components/PermissionDenied.tsx` (accounting-ui's copied from letterheads-ui). Each binds its app's `strings.common`, its
`data-testid` prefix and its `ApiError` through `lib/errors.ts` (`statusOf`, `errorMessage`). Other remotes hold differently shaped
`LoadState` / `PermissionDenied` files (crm-ui, meetings-ui, projects-ui; `PermissionDenied` in admin-ui, hours-ui, inventory-ui,
refund-ui); none is migrated by this spec. The library takes every string and test id as a prop and knows no app's `ApiError`, so the
move changes the shape exactly where the copies reached into their app:

```ts
// operai-ui/src/components/LoadState.tsx — the four exported, with their prop types, from src/index.ts
export function Loading(p: { label: string; rows?: number; testId?: string }): ReactElement
  // VisuallyHidden live role="status" {label} + SkeletonRows (rows default 3, actions 2)
export function PermissionDenied(p: { title: string; children: ReactNode; testId?: string; headingTestId?: string }): ReactElement
  // StatePanel role="alert", focusOnMount, headingLevel 2; no retry (not transient)
export interface LoadFailureCopy {
  title: string                                    // the third rung's banner title ("Could not load")
  authUnavailableTitle: string; authUnavailableBody: string
  retry: string
  permissionDenied: { title: string; body: string }
}
export function LoadFailure(p: {
  status: number | null                            // the app's statusOf(error): 403 → PermissionDenied; 503 → the authorization banner; else `message`
  message: string                                  // the card's own sentence, else the app's errorMessage(error)
  onRetry: () => void
  copy: LoadFailureCopy
  testId?: string; retryTestId?: string; deniedTestId?: string; deniedHeadingTestId?: string
}): ReactElement
  // a warning Banner with Retry for the 503 and other rungs, never a StatePanel for a failed load
export function Saved(p: { message: string; onDismiss: () => void; dismissLabel: string; testId?: string }): ReactElement
  // Banner tone="success" compact autoDismiss (CONFIRMATION_DISMISS_MS)
```

Behaviour is accounting-ui's, unchanged, so a later migration of accounting-ui or letterheads-ui is a swap of imports inside a thin
adapter and changes no test id and no string. letterheads-ui's `StaleWriteBanner` is not one of the four and stays. The helpers are built
only from `Banner`, `StatePanel`, `SkeletonRows` and `VisuallyHidden` (no new token, utility or colour; ADR 20261031 one styling dialect).
`docs/building-pages.md` (its states table, whose 403 row says "the app's `PermissionDenied`") and `docs/design-system.md` § Feedback name
the library pieces. A story per state and a test (§ Test strategy). This is the envelope's one library change (`library_changes: 1`); any
further library need met while building social-ui (a KPI tile, a chart) stays social-ui-local or goes back to the person. Rejected: a
third copy in social-ui (the repo's "never copy a component" rule, D17); migrating accounting-ui and letterheads-ui in the same change (two
more remotes touched by a spec that does not need them; each is its own swap later). Deploy order: § Release order.

## Data model

Database `social` (own logical DB on the shared Postgres), Prisma 7, ids text cuids, timestamps `timestamptz`. One init migration
`social-api/prisma/migrations/20261222120000_init/migration.sql` holds the tables, CHECKs, partial indexes and triggers below.

```sql
-- A label for whose voice an account speaks (not a legal entity). Never deleted.
CREATE TABLE brand (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 80),
  "nameKey" text NOT NULL CHECK ("nameKey" = lower(name)),          -- set by the app; the CHECK keeps it honest
  "archivedAt" timestamptz,
  version integer NOT NULL DEFAULT 1,
  "createdBy" text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL
);
CREATE UNIQUE INDEX brand_name_live ON brand ("nameKey") WHERE "archivedAt" IS NULL;   -- AC-1.1: arbitrates two creates

-- One profile on one platform, exactly one brand (AC-1.3). Platform is a value, not a shape (AC-1.4).
CREATE TABLE social_account (
  id text PRIMARY KEY,
  "brandId" text NOT NULL REFERENCES brand(id) ON DELETE RESTRICT,
  platform text NOT NULL CHECK (platform IN ('instagram')),
  "platformAccountId" text NOT NULL,                                 -- Instagram professional account id (`me.user_id`)
  username text NOT NULL,                                            -- as the platform reports it, follows each run
  version integer NOT NULL DEFAULT 1,
  "disconnectCode" text CHECK ("disconnectCode" IN ('token_invalid','disconnected_by_user')),
  "lastErrorCode" text, "lastErrorAt" timestamptz,
  "nextSyncAt" timestamptz NOT NULL,
  "leaseUntil" timestamptz, "leaseRunId" text,
  CHECK (("leaseUntil" IS NULL) = ("leaseRunId" IS NULL)),
  "connectedBy" text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL,
  UNIQUE (platform, "platformAccountId")                             -- AC-2.3: one account per Instagram account
);

-- The stored credential, apart from the account so no account query ever loads it. Row exists ⟺ a token is held.
CREATE TABLE social_credential (
  "accountId" text PRIMARY KEY REFERENCES social_account(id) ON DELETE RESTRICT,
  "keyVersion" integer NOT NULL CHECK ("keyVersion" > 0),
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  ciphertext bytea NOT NULL,                                         -- AES-256-GCM, tag appended; AAD = account id + key version
  generation integer NOT NULL,                                       -- CAS for refresh vs reconnect
  "obtainedAt" timestamptz NOT NULL, "refreshedAt" timestamptz NOT NULL, "expiresAt" timestamptz NOT NULL
);

-- One started connect (OAuth state), single use, 10 minutes, bound to the person who started it (AC-2.7).
CREATE TABLE connect_attempt (
  "stateHash" text PRIMARY KEY,                                      -- sha256 of the state; the state itself is not stored
  "userId" text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('instagram')),
  purpose text NOT NULL CHECK (purpose IN ('connect','reconnect')),
  "brandId" text REFERENCES brand(id), "accountId" text REFERENCES social_account(id),
  CHECK ((purpose = 'connect') = ("brandId" IS NOT NULL AND "accountId" IS NULL)),
  CHECK ((purpose = 'reconnect') = ("accountId" IS NOT NULL AND "brandId" IS NULL)),
  "createdAt" timestamptz NOT NULL DEFAULT now(), "expiresAt" timestamptz NOT NULL, "usedAt" timestamptz
);

-- A published item as the platform reports it.
CREATE TABLE media (
  id text PRIMARY KEY,
  "accountId" text NOT NULL REFERENCES social_account(id) ON DELETE RESTRICT,
  "platformMediaId" text NOT NULL,
  "mediaType" text NOT NULL CHECK ("mediaType" ~ '^[A-Z_]{1,32}$'),     -- IMAGE | VIDEO | CAROUSEL_ALBUM (platform's words)
  "productType" text NOT NULL CHECK ("productType" ~ '^[A-Z_]{1,32}$'), -- FEED | REELS | STORY
  caption text, permalink text CHECK (permalink IS NULL OR permalink LIKE 'https://www.instagram.com/%'),
  "publishedAt" timestamptz NOT NULL, "firstSeenAt" timestamptz NOT NULL, "lastSeenAt" timestamptz NOT NULL,
  "lastMeasuredAt" timestamptz, "storyEndedAt" timestamptz,
  "thumbnailKey" text, "thumbnailType" text CHECK ("thumbnailType" IN ('image/png','image/jpeg','image/gif','image/webp')),
  "thumbnailBytes" integer, "thumbnailStoredAt" timestamptz, "thumbnailLastError" text, "thumbnailLastAttemptAt" timestamptz,
  CHECK (("thumbnailKey" IS NULL) = ("thumbnailType" IS NULL)),
  "importedFrom" text,                                               -- 'prototype' for US-9 rows, else null
  UNIQUE ("accountId", "platformMediaId")
);
CREATE INDEX media_account_published ON media ("accountId", "publishedAt" DESC);

-- One timestamped measurement of a media. Append-only, enforced in the database (AC-4.3).
CREATE TABLE media_snapshot (
  id text PRIMARY KEY,
  "mediaId" text NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
  "takenAt" timestamptz NOT NULL,
  metrics jsonb NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),   -- { "<platform metric name>": number }, ≤ 64 keys, app-validated
  "runId" text REFERENCES sync_run(id),
  "importSourceId" text UNIQUE                                       -- 'ig_media_snapshot:<id>' for US-9; null for live runs
);
CREATE INDEX media_snapshot_media_taken ON media_snapshot ("mediaId", "takenAt" DESC);

CREATE TABLE account_snapshot (
  id text PRIMARY KEY,
  "accountId" text NOT NULL REFERENCES social_account(id) ON DELETE RESTRICT,
  "takenAt" timestamptz NOT NULL,
  username text, "followersCount" integer, "followsCount" integer, "mediaCount" integer,
  "runId" text REFERENCES sync_run(id),
  "importSourceId" text UNIQUE                                       -- 'ig_account_snapshot:<id>'
);
CREATE INDEX account_snapshot_account_taken ON account_snapshot ("accountId", "takenAt" DESC);

-- BEFORE UPDATE OR DELETE triggers on media_snapshot and account_snapshot raise (the refund/letterhead pattern). Tests clean with
-- TRUNCATE … CASCADE, which these triggers do not fire on.

CREATE TABLE sync_run (
  id text PRIMARY KEY,
  "accountId" text NOT NULL REFERENCES social_account(id) ON DELETE RESTRICT,
  trigger text NOT NULL CHECK (trigger IN ('scheduled','manual','import')),
  "requestedBy" text,                                                -- the person, for a manual run only; never shown
  "startedAt" timestamptz NOT NULL, "endedAt" timestamptz,
  outcome text CHECK (outcome IN ('ok','failed')),                   -- 'running' / 'interrupted' are derived on read from the account's live lease (R-B2)
  CHECK (("endedAt" IS NULL) = (outcome IS NULL)),
  "mediaSeen" integer, "storiesSeen" integer, "snapshotsWritten" integer, "mediaSkipped" integer, "thumbnailsStored" integer,
  "warningCode" text, "errorCode" text, "errorMessage" text CHECK (char_length("errorMessage") <= 300),  -- redacted; never returned
  "importSourceId" text UNIQUE                                       -- 'sync_run:<id>'
);
CREATE INDEX sync_run_account_started ON sync_run ("accountId", "startedAt" DESC);

-- Metrics a platform refused for an account and product type (AC-5.1); deleted on reconnect (AC-5.6).
CREATE TABLE refused_metric (
  "accountId" text NOT NULL REFERENCES social_account(id) ON DELETE RESTRICT,
  "productType" text NOT NULL, metric text NOT NULL, "refusedAt" timestamptz NOT NULL,
  PRIMARY KEY ("accountId", "productType", metric)
);
```

(Order of creation in the migration puts `sync_run` before the snapshot tables; shown grouped here for reading.)

**Token state, derived on read** (`src/accounts/tokenState.ts`, pure, given `now` and the configured key versions): no credential →
`disconnected` (reason `disconnectCode ?? 'not_connected'`); key version not configured → `disconnected` `key_unavailable`; `expiresAt ≤
now` → `disconnected` `token_expired`; `expiresAt ≤ now + 7 days` → `expiring`; else `connected`. An invalid token is not kept: the run that
learns it deletes the credential (a dead secret is still a secret).

**Snapshots kept indefinitely** (A2): ~60 media × 24 runs × 60 days per account is ~90 000 small rows a year per account.

**Platform-neutral (D2, AC-1.4; ADR candidate R5).** A platform is a value of `social_account.platform` (a second platform widens the
CHECK and adds a client), media carry the platform's id and its own type words, and a snapshot is a JSON object keyed by the platform's
own metric names. Rejected: one table per platform (every reader learns every platform), typed metric columns (a platform renaming
`plays` to `views` becomes a migration and loses history). Cost: the metric vocabulary is validated in code, not by the database.

**How the model serves spec B (not planned here).** A content belongs to one `social_account` (FK on `id`); a confirmed link is a row
pairing one content with one `media.id`, unique on each side (B's AC-4.6/4.7 are then decided by the database); proposals run after a
run's end (`finishRun` in `src/sync/run.ts` is the one place a run ends); the media list's `unlinked` filter becomes a `NOT EXISTS` over
B's link table; preview images use the same `social` bucket under `previews/`. Nothing in A needs to change shape for B.

### Migration of the prototype's tables (D9, US-9)

`social-api/scripts/import-prototype.ts` (`bun run import:prototype --account <accountId> [--apply]`), in the Docker image like
accounting-api's seed, run by a person with `railway ssh` or from a checkout:

| Prototype (`src/db.ts`) | Operai | Idempotence key |
|---|---|---|
| `ig_media` | `media` on the target account: `platformMediaId = id`, `mediaType`, `productType`, `caption`, `permalink` (null unless `https://www.instagram.com/…`), `publishedAt`, `firstSeenAt = first_seen_at`, `lastSeenAt = coalesce(last_synced_at, first_seen_at)`, `lastMeasuredAt = last_synced_at`, `importedFrom = 'prototype'`. `thumbnail_url` is **not** imported (a signed, expired CDN URL; the next run that lists the media copies it, AC-6.3, AC-9.8) | `(accountId, platformMediaId)`; an existing row is never changed (AC-9.3) |
| `ig_media_snapshot` | `media_snapshot`: `takenAt = taken_at`, `metrics` (only finite numbers ≥ 0 kept; a non-object row is refused and named by table and id), `runId = null` | `importSourceId = 'ig_media_snapshot:<id>'` |
| `ig_account_snapshot` | `account_snapshot` | `'ig_account_snapshot:<id>'` |
| `sync_run` | `sync_run`, `trigger = 'import'`; `ok = true` → `ok`; `ok = false` → `failed`, `errorCode = 'imported_failure'`, **no `error` text** (the prototype's message is Instagram's and could carry its URL); `finished_at` null → open, read as `interrupted` | `'sync_run:<id>'` |
| `kv` | **never read** (D9, AC-9.6): the script's queries are a fixed list with explicit columns; a test fails if its source mentions `kv` | — |

Rules: the source URL comes only from the environment variable `PROTOTYPE_DATABASE_URL` (never argv, which shows in `ps` and shell
history) and is never printed or logged, connection errors included (AC-9.7); the source session is `default_transaction_read_only = on`;
dry run by default (P9) prints, per table, found / to add / already present and writes nothing; `--apply` writes in one transaction per
table and then prints found against present (AC-9.5); a missing target account → exit 2, nothing written; a username differing from the
prototype's latest `ig_account_snapshot.username` → a warning line (AC-9.4). **(R-I2)** Every source row is validated before anything is
written, in a dry run as in an apply: one refused row — named by table, id and a closed reason code (`bad_id`, `bad_time`, `bad_count`,
`media_missing`, `metrics_not_object`), never by content; at most 50 listed, then a count — refuses the **whole run**, with nothing written
in any table; the dry run reports the same refusals and exits 4, so the operator learns it before applying and no partial history exists.
**(R-I2)** After an apply the script reads the account back: a source row still not on it because another account already holds its
source id (`importSourceId` is unique in its table across accounts) is reported and exits 4, never counted as present; a dry run
cannot see this case and counts such a row as to add. Re-running after the prototype kept measuring adds exactly the new rows (AC-9.9).
Exits **(R-I2)**: 0 done; 1 usage or configuration (bad arguments,
`PROTOTYPE_DATABASE_URL` or `DATABASE_URL` unset, or both naming the same database); 2 refused (the account does not exist or is not an
Instagram account); 3 source unreadable (unreachable, not read-only, or not the prototype's tables); 4 a row refused (nothing written), or
after an apply a row not on the account; **5** the Operai database failed: a read of the target failed, or a table's write was rolled
back (the tables committed before it stay, and a re-run adds only what is missing), or an unexpected error stopped the run, each reported
by a fixed sentence.

## API contracts

Base `http://localhost:8091` (production `https://social-api.operai.welld.io`). Every route below `/health`, `/openapi.json` and `/docs`
needs a valid JWT (401) and `social:access` (403 `forbidden`); routes marked **M** also need `account:manage` (403
`account_manage_required`). Errors are RFC 7807 with a stable `code` (AC-8.10, AC-10.2): `{ type, title, status, detail, instance,
code, …extras }`; `detail` is English for operators and never carries foreign text. A body that fails its schema is 400
`invalid_request`. Every answer carrying an account, a connect URL or a thumbnail link has `Cache-Control: no-store`.

```ts
type Iso = string                                   // ISO 8601
type TokenState = 'connected' | 'expiring' | 'disconnected'
type TokenReason = 'not_connected' | 'token_invalid' | 'token_expired' | 'key_unavailable' | 'disconnected_by_user'

interface BrandView { id: string; name: string; archived: boolean; archivedAt: Iso | null; version: number; createdAt: Iso; updatedAt: Iso }
interface BrandRef  { id: string; name: string; archived: boolean }

interface TokenView {                                // AC-2.10, AC-3.7: the ONLY fields about the credential
  state: TokenState; reason: TokenReason | null
  expiresAt: Iso | null; lastRefreshedAt: Iso | null
  lastErrorCode: string | null; lastErrorAt: Iso | null
}

interface RunView {
  id: string; accountId: string; trigger: 'scheduled' | 'manual' | 'import'
  startedAt: Iso; endedAt: Iso | null
  outcome: 'running' | 'ok' | 'failed' | 'interrupted'          // running/interrupted derived from the account's live lease (AC-4.10, R-B2)
  mediaSeen: number | null; storiesSeen: number | null; snapshotsWritten: number | null
  mediaSkipped: number | null; thumbnailsStored: number | null
  warningCode: 'stories_unavailable' | null
  errorCode: RunErrorCode | null
}
type RunErrorCode = 'token_invalid' | 'refresh_failed' | 'credential_replaced' | 'rate_limited' | 'instagram_unavailable'
  | 'run_timeout' | 'account_disconnected' | 'lease_lost' | 'internal' | 'imported_failure'
  // lease_lost (R-B2): a data write's fence failed (a disconnect cleared the lease, or it lapsed); the run stopped and recorded its end
  // through the one unfenced write

interface AccountView {
  id: string; platform: 'instagram'; platformAccountId: string; username: string
  brand: BrandRef; token: TokenView
  lastRun: RunView | null
  sync: { runningRunId: string | null; nextManualAt: Iso | null }   // AC-7.10; runningRunId = leaseRunId while leaseUntil > now(), else null — never an open run row (R-B2)
  version: number; createdAt: Iso
}
```

| Route | Body / query | Success | Refusals |
|---|---|---|---|
| `GET /health` (public) | — | 200 `{ status: "ok" }` | 503 `{ status: "degraded" }` |
| `GET /v1/me` | — | 200 `{ manageAccounts: boolean, instagramConnect: { configured: boolean } }` | 401, 403, 503 `authz_unavailable` |
| `GET /v1/brands` | — | 200 `{ brands: BrandView[] }` (archived included, flagged); **(R-D19)** active first, then by `nameKey`, then `id` | |
| `POST /v1/brands` **M** | `{ name: string }` (trimmed, 1–80) | 201 `BrandView` | 409 `brand_name_taken` (AC-1.1) |
| `PATCH /v1/brands/{id}` **M** | `If-Match: "<version>"`; `{ name?: string, archived?: true }` (at least one; no un-archive in v1) | 200 `BrandView` | 404 `brand_not_found`, 409 `brand_name_taken`, 428 `precondition_required`, 409 `version_conflict` `{ currentVersion }` |
| `GET /v1/accounts` | — | 200 `{ accounts: AccountView[] }` (all accounts, every brand, AC-8.11); **(R-D19)** by brand `nameKey`, then `username`, then `id` | |
| `GET /v1/accounts/{id}` | — | 200 `AccountView` | 404 `account_not_found` |
| `PATCH /v1/accounts/{id}` **M** | `If-Match`; `{ brandId: string }` | 200 `AccountView` (AC-1.5) | 404, 422 `brand_not_found`, 422 `brand_archived`, 428, 409 `version_conflict` |
| `POST /v1/accounts/{id}/disconnect` **M** | `If-Match` | 200 `AccountView` (state `disconnected`, reason `disconnected_by_user`) | 404, 428, 409 |
| `POST /v1/accounts/{id}/sync` | — | 202 `{ run: RunView }` (AC-4.12) | 404, 409 `sync_in_progress` `{ runId }`, 429 `sync_throttled` `{ nextPossibleAt }` + `Retry-After`, 409 `account_disconnected` (AC-4.13) |
| `GET /v1/accounts/{id}/runs` | `?limit=1..20` (default 20) | 200 `{ runs: RunView[] }` newest first (AC-4.14) | 404 |
| `GET /v1/runs/{id}` | — | 200 `RunView` | 404 `run_not_found` |
| `GET /v1/accounts/{id}/metrics` | **(R-D18)** `?periodDays=30\|60\|90\|365` (optional, default 60) | 200 `MetricsView` (below) | 404, **(R-D18)** 400 `invalid_request` `{ field: "periodDays" }` for any other value, a repeated parameter or a non-canonical integer (`060`, `60.0`, `+60`) |
| `GET /v1/media` | `?accountId=` (required) `&unlinked=true&limit=1..200&cursor=` | 200 `{ media: MediaListItem[], nextCursor: string \| null }` newest first (AC-4.15) | 404 `account_not_found`, 400 `invalid_cursor` |
| `GET /v1/media/{id}` | — | 200 `MediaDetail` | 404 `media_not_found` |
| `GET /v1/media/{id}/series` | `?metric=views` (a metric name) | 200 `{ metric, points: { takenAt: Iso, value: number }[] }` ascending, only snapshots that have it (AC-7.8, AC-7.9) | 404 |
| `GET /v1/media/{id}/thumbnail` | — | 200 `{ url: string, expiresAt: Iso }` (AC-6.5) | 404 `thumbnail_not_stored`, 503 `storage_unconfigured` |
| `POST /v1/connections` **M** | `{ platform: string, brandId?: string, accountId?: string }` (exactly one of the two) | 201 `{ authorizeUrl: string, expiresAt: Iso }` (AC-2.1) | 422 `platform_not_supported` (AC-1.4), 503 `oauth_not_configured` (AC-2.9), 422 `brand_not_found` / `brand_archived`, 404 `account_not_found` |
| `POST /v1/connections/complete` **M** | `{ state: string (43 chars base64url), code?: string (≤ 2048), error?: string (≤ 64), errorReason?: string (≤ 64) }` (exactly one of `code`, `error`) | 200 `{ outcome: 'connected' \| 'reconnected', account: AccountView, brandKept: boolean }` (AC-2.2, AC-2.3) | 409 `oauth_state_invalid` (AC-2.7), 422 `connect_cancelled` (AC-2.5), 422 `instagram_refused` (AC-2.6; the return, the exchange or, **R-I1**, the identity read), 409 `account_mismatch` `{ expectedUsername: string }` (AC-2.4, R-D19), 422 `scope_missing` (**R-E1**: either of the two scopes not granted), 502 `instagram_exchange_failed` (any other failure of the exchange or the identity read), 502 `instagram_token_upgrade_failed` (any other failure of the upgrade), **(R-I1)** 503 `instagram_unavailable` (AC-2.8) for a transport fault, a 5xx or a rate limit on the exchange, the upgrade or the identity read, 422 `brand_archived` |

No `DELETE` route exists on brands or accounts, and no route creates an account except the connect completion.

**(R-D19)** The two orders are SQL `ORDER BY` in the database's default collation with `id` last, so they are total and the same on every
read (projects-api's `name asc, id asc` precedent): brands `ORDER BY ("archivedAt" IS NOT NULL), "nameKey", id`; accounts `ORDER BY
brand."nameKey", social_account.username, social_account.id`. The Metrics page's account picker, its default account (the first) and the
order of the other accounts' banners follow the accounts' order (R-D20).

```ts
interface MetricsView {                               // AC-7.1–7.10, computed by social-api at asOf
  asOf: Iso
  periodDays: 30 | 60 | 90 | 365                     // (R-D18) the chosen period; 60 when none was asked (AC-7.12)
  periodFrom: Iso                                     // (R-D18) asOf − periodDays × 24 h; a media is in the period when publishedAt > periodFrom
  account: AccountView
  kpis: {                                             // (R-D18) fixed 7-day meaning, identical for every period
    followers: { latest: number | null; latestAt: Iso | null; change7d: number | null; baselineAt: Iso | null }   // AC-7.2
    views7d: { total: number; mediaCount: number }                                                                // AC-7.3
    savesShares7d: { total: number; mediaCount: number }
  }
  media: MetricsRow[]                                 // (R-D18) every media published in the period, newest first, ALL types (AC-7.4, AC-7.12)
}
interface MetricsRow {
  id: string; mediaType: string; productType: string; typeGroup: 'reel' | 'post' | 'story'   // FEED (carousel included) = post
  publishedAt: Iso; caption: string | null; captionFirstLine: string | null; permalink: string | null
  thumbnail: { url: string; expiresAt: Iso } | null                                          // null = placeholder (AC-6.2)
  latest: { takenAt: Iso; metrics: Record<string, number> } | null                           // absent key = dash (AC-5.1)
  viewsChange: { baselineTakenAt: Iso; delta: number } | null                                // AC-7.5
  rates: { base: 'reach' | 'views' | null; savedTenthsPct: number | null; sharesTenthsPct: number | null }
  diagnosis: { kind: 'awaiting' | 'too_few_peers' | 'in_line' }
    | { kind: 'not_measured'                                    // (R-D19, R-D21, R-D22) AC-5.4, AC-7.6, in this order of precedence:
        reason: 'story_ended_unread'                            //   an ended story with no snapshot, at any age
              | 'no_platform_data'                              //   a media no run will measure again (an ended story, or past the
                                                                //   tracking window) whose LATEST snapshot holds neither views nor reach
              | 'outside_tracking_window' }                     //   any other media with no snapshot, published outside the tracking window
    | { kind: 'flagged'; rule: 'views' | 'saved' | 'comments' | 'likes' | 'shares' }
  notes: {
    mayStillChange: boolean                                                                  // published < 48 h before asOf (AC-5.2)
    carousel: boolean                                                                        // AC-5.5
    story: null | { state: 'live' | 'ended'; final: boolean; endedUnread: boolean }          // AC-5.4; endedUnread ⟺ reason story_ended_unread (R-D19, R-D21)
  }
  // (R-D23) no `tracked` member: a row past the tracking window is not marked (one static footnote, § social-ui)
}
interface MediaListItem {                             // AC-4.15 (spec B's hand-picking list)
  id: string; accountId: string; mediaType: string; productType: string; publishedAt: Iso
  caption: string | null; permalink: string | null; hasThumbnail: boolean
  latest: { takenAt: Iso; metrics: Record<string, number> } | null
}
interface MediaDetail extends MediaListItem {
  thumbnail: { url: string; expiresAt: Iso } | null
  notes: MetricsRow['notes']
}
```

`unlinked=true` is accepted and documented in A; with no content in existence every media is unlinked, so in A it returns the same set as
without it. Spec B gives it its predicate.

**(R-D18)** The period belongs to `GET /v1/accounts/{id}/metrics` alone. `GET /v1/media`, `GET /v1/media/{id}`, `/series` and `/thumbnail`
take no period: the list is every stored media of the account, whatever its age (cursor-paged, newest first), because spec B's
hand-picking must reach any media, and a detail or a series is about one media already chosen.

### Environment (`social-api/src/lib/env.ts`, `tools/env-doctor`)

| Variable | Rule |
|---|---|
| `PORT` | default 8091 |
| `NODE_ENV`, `DATABASE_URL`, `ALLOWED_ORIGINS` | as hours-api |
| `AUTH_JWKS_URL`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_BASE_URL` | as hours-api (social-api joins `resourceServers`, the `AUTH_AUDIENCE` list, the auth-target URLs, CORS `mustAllow: ["shell"]`) |
| `SOCIAL_TOKEN_KEYS` | required, `v:base64(32 bytes)` list; exit 1 naming it (AC-3.6) |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI` | all three or none (none = connect off, AC-2.9); the secret ≥ 16 characters; the redirect URI `https` in production and its origin in `ALLOWED_ORIGINS` |
| `SOCIAL_INSTAGRAM_MODE` | `live` (default) \| `fake`; `fake` refused in production; `SOCIAL_FAKE_INSTAGRAM_URL` read only in fake mode and only a loopback origin |
| `SOCIAL_SYNC` | `on` (default) \| `off`; the tick is always off under `NODE_ENV=test` |
| `SOCIAL_S3_ENDPOINT`, `SOCIAL_S3_BUCKET`, `SOCIAL_S3_REGION`, `SOCIAL_S3_ACCESS_KEY_ID`, `SOCIAL_S3_SECRET_ACCESS_KEY`, `SOCIAL_S3_EU_ENDPOINT_HOSTS` | required in production, EU residency checked at startup (activities-api `env.ts:109-124`) |
| `PROTOTYPE_DATABASE_URL` | read by the import script only, never by the service |

Shell: `SOCIAL_REMOTE_URL` (build-time remote), `VITE_SOCIAL_API_URL` (trusted origin only when set). CSP in `shell/vercel.json`:
`script-src` + `https://social.operai.welld.io`; `connect-src` + `https://social.operai.welld.io https://social-api.operai.welld.io`;
`img-src` unchanged (the bucket host is already there; no Meta host is added anywhere).

## Test strategy

Levels: **U** unit (pure, `bun test` / vitest), **I** integration (social-api routes and runs against the test database `social_test`,
the fake Instagram as an injected `fetch`, fake storage — hours-api's `bunfig.toml` preload that forces a `*_test` database and
activities-api's `useFakeStorage`), **C** component (vitest + Testing Library in social-ui), **E** e2e (Playwright through the shell,
`shell/e2e/social-*.spec.ts`, social-api in `SOCIAL_INSTAGRAM_MODE=fake` against the fake server on 4999 and MinIO). The fake Instagram
(`social-api/test-support/fakeInstagram.ts`) is a port of the prototype's `test/mock-ig.mjs`: same media `r1 r2 r3 c1 old`, story `s1`,
the same refusals (`profile_visits` code 100 naming it; `c1` refusing an off-type metric), the object-valued `navigation`; extended with
the OAuth endpoints (authorize page with buttons "allow as welldsagl", "allow as another account", "allow as non-tester", "cancel"),
the token upgrade and refresh, sentinel token values, switchable failures (5xx, code 190, code 4, code 10, a 400 whose message echoes the
request URL with the token, a hang), a fake CDN, and call counters. It accepts the token as a header or a query parameter, and records which.

Cross-cutting tests: `src/matrix.test.ts` (the route table × principals, hours-api's matrix pattern, also failing on any route it was not
told about), `src/secrets.sentinel.test.ts` (connect, refresh, sync, fail — then every route and `/openapi.json` — with known sentinel
values for the token, the code, the app secret and the key; console and stdout captured), `src/lib/db.immutability.test.ts`.

**Shell wiring (R-B1).** Verified 2026-12-22: no generic check exists today — `shell/src/federation/remoteVersionSpecifiers.test.ts`
asserts the `@source` line for hours-ui alone (`:326-329`), so a new remote can omit it with every test green. The plan makes it generic in
that file: (a) inside the existing `describe.each(REMOTE_VERSION_SOURCES)` block, `index.css` contains `@source "../../${REMOTE_DIRS[id]}/src";`
for every remote (all eleven present remotes already pass; `social: 'social-ui'` joins `REMOTE_DIRS`, which the existing "covers exactly"
test already forces once `social` joins `REMOTE_VERSION_SOURCES`); (b) every `TOOLS` id of `src/lib/tools.ts` is a key of `REMOTE_DIRS`, so a
gated tool cannot be added without entering the list (a) iterates; (c) a `'social'` describe in the hours shape: `runtime-config.example.json`
lists the `social` entry, `remotes.d.ts` declares `social/App` and `social/version`, the CSP names exactly the two social origins, and the
shell's dev default points at social-ui's pinned port 5188. Removing the `@source` line, the TOOLS entry's list membership or the
example key fails a test (`cd shell && pnpm test`).

**Library change (R-D17).** `operai-ui/src/components/LoadState.test.tsx`: `Loading` renders a polite `status` line with its label and the
skeleton rows; `LoadFailure` with status 403 renders `PermissionDenied` (`role="alert"`, heading focused on mount, no Retry), with 503 the
authorization title and body with Retry, with any other status or `null` the given message with Retry, and Retry calls `onRetry` once;
`Saved` dismisses itself after `CONFIRMATION_DISMISS_MS` (fake timers) and by its button; every text in the DOM came from a prop (sentinel
copy in, no other text out). `LoadState.stories.tsx` (one story per state) runs the a11y addon in the Storybook build. social-ui's
`src/components/LoadState.test.tsx` checks that its adapters pass `strings.common` and the `social-*` test ids. `mise run ui:check` runs
the library's typecheck, lint, tests and Storybook build, then builds and tests the shell and every listed consumer, social-ui included,
so a social-ui import of a name the library does not export fails its typecheck (tsconfig `paths` to the library source) and its vitest
alias. What no check covers is a skew between the live shell and social-ui at runtime; the release order removes it (§ Release order).

| AC | Level | What proves it |
|---|---|---|
| AC-1.1 | I | `brands.routes.test`: create lists it; `" bwb "` after `"BWB"` → 409 `brand_name_taken`, row count unchanged; two concurrent creates → one row (partial unique index); an archived brand's name can be reused |
| AC-1.2 | I, C | rename and archive show in `GET /v1/brands`, in every `AccountView.brand` and in `/metrics`; matrix: no `DELETE` on brands; `POST /v1/connections` with an archived brand → 422 `brand_archived`; the archived brand's account still answers `/metrics`. C: `AccountsPage` does not offer an archived brand in the connect picker. **(R-D19)** `GET /v1/brands` lists active brands before archived ones, each group by name ignoring case (`"acme"` before `"BWB"`), equal names by id. **(R-D20)** I: `PATCH` with `name` on an archived brand still answers 200; C: Rename is offered on active brands only |
| AC-1.3 | I | `GET /v1/accounts` items carry brand, platform, username, token state; DB test: `platform` CHECK and `brandId NOT NULL` FK. **(R-D19)** accounts `b` and `a` of brand `"acme"` and `c` of `"Zeta"` come back `acme/a`, `acme/b`, `Zeta/c`, the same on two reads |
| AC-1.4 | I | `POST /v1/connections {platform:"linkedin"}` → 422 `platform_not_supported`, no `connect_attempt` row; matrix: no account-create route; every `AccountView` has `platform` |
| AC-1.5 | I | `PATCH /v1/accounts/{id}` → `/metrics` and `/media` show the new brand; media, snapshot and run counts and a content hash of them unchanged; archived target → 422 `brand_archived` |
| AC-2.1 | U, E | `authorizeUrl` parsed: host `www.instagram.com`, `scope` exactly the two, `response_type=code`, `state` 43 chars, `redirect_uri` = configured. E `social-connect.spec`: the browser lands on the fake authorize page with those parameters |
| AC-2.2 | I, E | complete → account with username, `platformAccountId`, brand, `connected`, `expiresAt` = now + `expires_in` (5 184 000 s); E: the Accounts page shows the confirmation |
| AC-2.3 | I | connect the same Instagram account through Connect (other brand) and through Reconnect → one account row, `generation` 3, brand unchanged (`brandKept: true`), media/snapshot/run counts unchanged |
| AC-2.4 | I, C, E | reconnect on X answered as another `user_id` → 409 `account_mismatch`; X's ciphertext bytes and `generation` unchanged; no new account. **(R-D19)** the problem's extras are exactly `{ expectedUsername }`, equal to X's `username`; the other Instagram account's username (a sentinel in the fake) is in no answer and no log; without `account:manage` the route is 403 before any lookup (matrix). C: the refusal panel names `@<expectedUsername>`. E: "allow as another account" shows the refusal naming @welldsagl |
| AC-2.5 | I, C, E | `error=access_denied` → 422 `connect_cancelled`, attempt consumed, no account or credential row; C: the return page says not connected; E: "cancel" |
| AC-2.6 | I, C, E | `error=<other>` and a code exchange answered "Insufficient developer role" → 422 `instagram_refused`, no account or credential row written or changed; an attempt never returned leaves only its own expired `connect_attempt` row (written at start, deleted a day later), no account or credential; C: the tester sentence; E: "allow as non-tester" |
| AC-2.7 | I | unknown, expired (clock moved 11 min), already used, other person's state → 409 `oauth_state_invalid`; fake token-endpoint counter stays 0; a used state cannot be reused |
| AC-2.8 | I, U | **(R-I1)** `connections.routes.test`, each case with no account and no credential row stored: exchange code 100 → 502 `instagram_exchange_failed`; exchange 500, 429 and an unreadable answer → 503 `instagram_unavailable`; upgrade code 190 → 502 `instagram_token_upgrade_failed`; upgrade 503 → 503 `instagram_unavailable`; identity read 500 → 503 `instagram_unavailable`; identity read code 100 → 502 `instagram_exchange_failed`; **(R-E1)** a grant of `instagram_business_basic` alone and a grant of `instagram_business_manage_insights` alone → each 422 `scope_missing`, the fake's `upgrade` and `me` call counters at 0 and no account or credential row. U: `classifyExchangeError` vectors — a 5xx, a rate limit or a dead token is never `instagram_refused`. Answers contain no sentinel (also in `secrets.sentinel.test`) |
| AC-2.9 | I, C | no app credentials → `/v1/me` `configured: false`, `POST /v1/connections` 503 `oauth_not_configured`; C: Connect disabled with the explanation |
| AC-2.10 | I | `AccountView.token` has exactly the six fields; values match the credential and the last error; key-set test |
| AC-2.11 | I | run with fake code 190 → credential row deleted, `disconnected` `token_invalid`, run `failed` `token_invalid`; the next ticks claim nothing and the fake's call counter for that token stays unchanged; `/metrics` still answers |
| AC-2.12 | I | 500, network error, code 4 → run `failed` `instagram_unavailable` / `rate_limited`; token state unchanged; the next due tick claims again |
| AC-2.13 | I | `refreshedAt` 8 days ago → the refresh is the first call (fake call log order), new `expiresAt` and `refreshedAt`; refresh 190 → disconnected; refresh 500 → `failed` `refresh_failed`, `lastErrorCode` set, token unchanged |
| AC-2.14 | C, E | `MetricsPage` and `AccountsPage` show the banner for `expiring` and `disconnected`; Reconnect only with `manageAccounts`. **(R-D20)** C: on `MetricsPage` with three accounts, the chosen one needing nothing and two needing attention, both banners show; with the chosen one needing attention its banner comes first and the others follow in `/v1/accounts` order; an account needing nothing has none. E as a `social-editor`: banner, no Reconnect |
| AC-2.15 | I | disconnect → no credential row, `disconnected_by_user`, lease cleared, `sync.runningRunId` null in the disconnect's own answer; **(R-B2)** a run held mid-media by the fake Instagram is refused at its next data write, writes nothing after the disconnect (row hash of every table a run writes: media, both snapshot tables, refused metrics, thumbnail fields) and ends `failed` `lease_lost` with `endedAt` set; read in between it is `interrupted`, never `running`; ticks skip the account; history served; a Reconnect while the old run is still held → a new run starts, the old one still ends `lease_lost`, and at every read (sampled after each step) at most one run of the account is `running` |
| AC-3.1 | I | `secrets.sentinel.test`: every route of the matrix table and `/openapi.json` (examples included), success and error paths, contain none of the four sentinels |
| AC-3.2 | I | same run with console/stdout captured, including a fake fetch that throws with a token-bearing URL in its message and a 400 echoing the URL: no sentinel in any line |
| AC-3.3 | I | the URL-echo failure → `sync_run.errorCode` set, `errorMessage` free of the sentinel and different from the raw text, and absent from `RunView` |
| AC-3.4 | I, U | DB test reads `social_credential` raw: no sentinel bytes in `ciphertext` or `iv`; U: decrypt with a wrong key or another account's AAD fails |
| AC-3.5 | U, I | keys `{1}` encrypt; keys `{1,2}` decrypt v1 and the refresh writes `keyVersion = 2`; keys `{2}` with a v1 row → `disconnected` `key_unavailable`, no claim, no exception |
| AC-3.6 | U | `env.test`: missing, wrong length, duplicate version, bad base64 → `parseEnv` error names `SOCIAL_TOKEN_KEYS`; the output contains no part of the value |
| AC-3.7 | I | key-set test on the live `AccountView` and its OpenAPI schema; the first and last 8 characters of the sentinel token appear in no answer |
| AC-4.1 | I | `scheduler.test`: a connected due account gets a run; a disconnected one gets no `sync_run` row |
| AC-4.2 | I | `run.test` with the fake: one account snapshot; media within 60 days (`old` absent); `s1` read; a caption edited at the fake is followed, `firstSeenAt` kept; one snapshot per media with values |
| AC-4.3 | I | two runs → two snapshots per media, the first byte-identical; `UPDATE`/`DELETE` on both snapshot tables refused by the trigger |
| AC-4.4 | I | `c1` (no like/comment insight) → snapshot `likes = 40`, `comments = 3` |
| AC-4.5 | I | `claim.test`: two app instances (two Prisma clients, ticks fired together, 50 repetitions) → exactly one run per due account per period; manual during a run → 409 naming the live lease's run; **(R-B2)** a run whose lease another run took (lease lapsed, second claim) writes no data and ends `failed` `lease_lost`, and the account's run list never shows two `running` at any sampled read |
| AC-4.6 | I | the run row's fields after an ok, a failed and a manual run |
| AC-4.7 | I | fake 500 at the third media → snapshots of the first two stay, run `failed` with a code; the next due tick runs |
| AC-4.8 | I | one media's insights 400 not about a metric → `mediaSkipped = 1`, outcome `ok`, nothing remembered |
| AC-4.9 | I | `me/stories` 500 → `ok`, `warningCode = stories_unavailable`, `storiesSeen = 0`, no story marked ended |
| AC-4.10 | U, I | `runOutcome(run, lease, now)` vectors (R-B2): ended → its outcome; open + this run's live lease → `running`; open + no lease, another run's lease or a lapsed one → `interrupted`; the boundary at `startedAt + 30 min`; I: a run started 31 min ago without an end (process gone) reads `interrupted` and a claim succeeds; at 29 min, lease still live, it reads `running` and the manual claim is 409 |
| AC-4.11 | I | two accounts, one fake token hangs until the deadline → the other's run ends `ok` before it; the hung one ends `failed` `run_timeout` |
| AC-4.12 | I, C | `POST …/sync` → 202, a `manual` run with `requestedBy`; C: polling shows its outcome |
| AC-4.13 | I | in progress → 409 with `runId`; within 5 min → 429 with `Retry-After` and `nextPossibleAt`; disconnected → 409 `account_disconnected` |
| AC-4.14 | I | 25 runs seeded → `GET …/runs` returns 20, newest first |
| AC-4.15 | I | `GET /v1/media` items carry the listed fields, newest first, cursor pages complete; `unlinked=true` accepted and equal to the full list in A (no content exists until spec B) |
| AC-5.1 | U, I, C | client test: `profile_visits` refused and remembered, the next request omits it; a 4xx naming no metric probes each metric alone and remembers nothing when all fail; C: dash, never 0 |
| AC-5.2 | I, C | `latest.takenAt` and `mayStillChange` for a media published 47 h before `asOf`; C: the 48-hour note and the mark |
| AC-5.3 | I | **(R-D18)** a media published 61 days ago (measured while younger, clock moved) gets no new snapshot from a run although the fake still serves it, keeps its own and stays stored; `/metrics` leaves it out at `periodDays` 30 and 60 and shows it at 90 and 365 with `latest` equal to its last snapshot; two reads with a run between them return the same `latest`, `viewsChange` and `rates` for it, and its snapshot count is unchanged |
| AC-5.4 | U, I, C | `s1` measured on each run while listed; omitted by an ok listing → `storyEndedAt`, no new snapshot, `final: true`; an ended story with no snapshot → `endedUnread: true` and **(R-D19)** `diagnosis` `{ kind: 'not_measured', reason: 'story_ended_unread' }`, while a live story with no snapshot yet is `awaiting`; U: diagnosis vectors for both, and **(R-D21)** `endedUnread` ⟺ reason `story_ended_unread` over every vector (`not_measured` also has `no_platform_data` and `outside_tracking_window`, where `endedUnread` is false); C: both texts, and the ended unread story's diagnosis cell never shows "Awaiting the first measurement" |
| AC-5.5 | I, C | `c1` is one row; no `children` call in the fake's log; C: the slides note in the detail |
| AC-5.6 | I | reconnect deletes the account's `refused_metric` rows; the next run asks for `profile_visits` again |
| AC-6.1 | I | run with the fake CDN → a `putObject` in fake storage, `thumbnailKey` set; `/metrics` row has `thumbnail.url` |
| AC-6.2 | U, I, C | `copy.test` vectors: host outside the allowlist (no request made), SVG, `Content-Type` and signature mismatch, 10 MiB + 1 → nothing stored, `thumbnailLastError` set, run `ok`; C: placeholder |
| AC-6.3 | I | a failed copy is retried by the next run; a stored one is not fetched again (fake CDN counter); an imported media gets its copy when listed |
| AC-6.4 | E | `social-metrics.spec`: the whole page, the filter, a detail panel and Sync now with `page.on('request')` failing on any host matching `instagram`, `facebook`, `fbcdn`, `cdninstagram` or the fake's origin |
| AC-6.5 | I, C, E | matrix: thumbnail route 403 without `social:access`; the presigned URL expires after 15 min; **(R-E2)** C `MediaThumb.test`: a failed image reads `GET /v1/media/{id}/thumbnail` once and shows the new link; a second failure, a 404 `thumbnail_not_stored` or an unreadable answer leaves the placeholder with no further read; no read is made before an image fails; E: the image shows after the fake CDN starts answering 404 |
| AC-7.1 | I, C | `/metrics` of account A carries only A's media and snapshots (two accounts seeded); C: picker with 2+, none with 1, empty state with/without `manageAccounts`; the account id is in the URL |
| AC-7.2 | U, C | `kpis.test`: baseline present/absent, signed change; C: up/down words and tone, "available after 7 days" |
| AC-7.3 | U | sum of latest views of media published in 7 days; an unmeasured media adds 0 and counts in `mediaCount` |
| AC-7.4 | C | switching the filter changes the rows, not the KPI cards nor any row's diagnosis; carousels under "Posts and carousels" |
| AC-7.5 | U, I, C | `viewsChange` with the ≥ 20 h baseline; rate vectors (reach base, views base, reach 0); C: columns, rates, dashes |
| AC-7.6 | U, I, C | `diagnosis-vectors.json`: 2 peers → `too_few_peers`; **(R-D19, R-D21)** each vector states `asOf`, `productType`, `publishedAt`, `storyEndedAt` and the snapshots, and expects `kind` and `reason`: `story_ended_unread` — an ended story with no snapshot published 1 day before `asOf`, and one published 70 days before (precedence over `outside_tracking_window`); `no_platform_data` — an ended story with two snapshots holding only `replies` and `navigation`, and the same published 70 days before; **(R-D22)** a FEED media published 90 days before whose one snapshot holds only `likes` (the imported prototype shape), a REELS media published exactly `asOf − 60 d` (the boundary, out) whose snapshots hold only `likes`, a story with no `storyEndedAt` published 61 days before whose one snapshot holds only `replies`, an ended story published 1 day before whose first snapshot holds `views` and whose latest holds only `replies`, and a FEED media 61 days before whose first snapshot holds `reach` and whose latest holds only `likes` (the latest decides); `outside_tracking_window` — a FEED media with no snapshot published exactly `asOf − 60 d` (the boundary), a REELS media 200 days before, and a story with no `storyEndedAt` and no snapshot 61 days before; `awaiting` — a FEED media with no snapshot published `asOf − 60 d + 1 ms`, one 59 days before, a live story whose one snapshot holds only `replies`, and a REELS media inside the window whose snapshots hold only `likes`; **(R-D22)** a FEED media published `asOf − 60 d + 1 ms` whose one snapshot holds only `likes` (the boundary, in), and a live story and a REELS media inside the window whose first snapshot holds `views` and whose latest does not (the latest decides, and a run will measure them again); over every vector without a usable measurement, `not_measured` ⟺ `noRunWillMeasure(media, asOf)` and `awaiting` ⟺ its negation; not a reason — an ended story whose snapshot holds `reach` is judged against peers (`too_few_peers` with one other measured story); `inTrackingWindow` vectors at `at − 60 d` (out) and `at − 60 d + 1 ms` (in), the same function the run's listing stop calls; every `awaiting` and `not_measured` vector reads the same under each `periodDays` that keeps it in the rows; **(R-D18)** peers are only the same type's measured media published within the period: a vector where one media is `too_few_peers` at 30 days and `flagged` at 365, and a peer published exactly at `periodFrom` left out; I: one media's diagnosis read under two `periodDays` values matches its vectors; **(R-D21)** I (frozen clock): an unmeasured FEED media 61 days old is absent at 30 and 60 and reads `outside_tracking_window` at 90 and 365, an ended unread story 70 days old reads `story_ended_unread` at 90, an ended story whose snapshots hold neither views nor reach reads `no_platform_data`, a media 59 days old with no snapshot reads `awaiting`; **(R-D22)** a FEED media 59 days old whose one snapshot holds only `likes` reads `awaiting`, and with the clock moved 2 days on (no run between) reads `no_platform_data` at 90 and 365 and is absent at 60; C: each reason renders its own text, none of the three reads "Awaiting the first measurement", and an unknown reason reads "Not measured" |
| AC-7.7 | U, C | vectors: five rules, upper-middle median, median 0 ignored, 0.6 threshold strict, lowest ratio wins, missing values left out, `in_line`; C: the advice text per rule |
| AC-7.8 | C | `DetailDrawer`: focus moves in, Escape and close dismiss and return focus; caption; permalink `target=_blank rel=noopener noreferrer`; every measured metric labelled; watch time "8.2 s" and "60 min"; last measurement; notes; chart rendered from `/series` |
| AC-7.9 | C | `ViewsChart` with one point → "at least two measurements are needed" |
| AC-7.10 | C, I | last run outcome and time; failed run's error code in words (`lease_lost` included); Sync now disabled with each reason; the recent runs list. **(R-B2)** C: "in progress" is decided from `sync.runningRunId` alone — a fixture with `runningRunId` set disables it, one whose `lastRun` is `interrupted` with `runningRunId: null` leaves it enabled (unless throttled or disconnected); the poll stops on `interrupted`. I: `AccountView.sync.runningRunId` equals the live lease's run id, and is null after a disconnect and after the lease lapses |
| AC-7.11 | C, E | strings parity and hard-coded-copy scan; chart `role="img"` with label and hidden table; E: Tab to a row, Enter opens, Escape closes, all by keyboard |
| AC-7.12 | I, C, E | **(R-D18)** I (`metrics.period.test`, frozen clock): no `periodDays` → `periodDays: 60`, `periodFrom = asOf − 60 d`; for 30, 60, 90 and 365 the rows are exactly the account's media with `publishedAt > periodFrom` (a media exactly at `periodFrom` out, one a millisecond later in); `0`, `7`, `61`, `366`, `abc`, `060`, `60.0` and a repeated parameter → 400 `invalid_request` `field: "periodDays"`; the `kpis` object is byte-identical for the four periods; shortening then lengthening the period deletes nothing (`media` and `media_snapshot` counts unchanged) and the left-out media come back; a media past the tracking window is AC-5.3's test. C: the period control offers the four values with 60 chosen when the address has none; choosing one writes `period` beside `account` with `replace` and re-reads `/metrics` with it; `period=45` in the address reads 60, is corrected before any request and the request carries `periodDays=60`; the type filter keeps its choice across a period change; the KPI tiles render the answer's figures and say "last 7 days" whatever the period; the table caption names the answer's `periodDays`. **(R-D23)** I: the `MetricsRow` OpenAPI schema and a live row have exactly the interface's keys (no `tracked`); C: at `period=90` a row published 70 days before renders with the same cells and no mark beyond those of a row published 10 days before, and the media card's footnote carries `table.footnote`. E (`social-metrics.spec`): choose 90, reload, the address and the control still say 90 |
| AC-8.1 | U | `catalogs/social.test`: exactly `social:access`, `content:manage`, `account:manage`, `supportedConditions: []`; `uniqueResourceKeys.test` includes `social` |
| AC-8.2 | I | `seed.test`: admin holds the three; `social-editor` is a system role with `social:access` + `content:manage` and not `account:manage`; only admin holds `account:manage`; `employee` none; re-run idempotent |
| AC-8.3 | U, E | shell `tools` and router tests (`/social/$` behind `createToolAccessBeforeLoad('social')`); E `social-access.spec`: holder sees Postforge in the sidebar; non-holder does not and `/social` shows the not-allowed page |
| AC-8.4 | I | matrix: every route 401 without a JWT, 403 with a JWT lacking `social:access` |
| AC-8.5 | I | matrix: `social:access` only → every read 200, `…/sync` 202, every **M** route 403 |
| AC-8.6 | I | matrix: + `account:manage` → **M** routes succeed; without it 403 and the DB unchanged (row hash) |
| AC-8.7 | I | matrix: `social:access` + `content:manage` answers exactly as `social:access` alone on every route |
| AC-8.8 | I | matrix: `content:manage` and/or `account:manage` without `social:access` → 403 on every route |
| AC-8.9 | I | `authz.live.test`: grant then revoke between two requests → second 403; resolve calls = requests (no cache); resolve 500/timeout → 503 `authz_unavailable` |
| AC-8.10 | I | every refusal is a Problem with `code`; **(R-I3)** without `social:access` (each of the four principals lacking it, and without a session) the answer for an existing id and for a random one has the same status and content type, and the same bytes once the id each asked for is replaced by one placeholder: the id is the caller's own input and appears only as the problem's `instance`, so the comparison normalises it out rather than expecting the two `instance`s to be equal; a mounted path and one that does not exist answer alike with `instance` set aside; with it, an unknown id is 404 and the answer names no other record |
| AC-8.11 | I | accounts of two brands are both listed and readable by a `social:access` holder |
| AC-9.1 | I | `import-prototype.test` against a fixture prototype database (`postforge_proto_test`, the prototype's migration 1): dry run prints counts per table, the social DB unchanged |
| AC-9.2 | I | apply adds every row; a second apply adds 0 and reports all present |
| AC-9.3 | I | a media synced first keeps its row (fields and `updatedAt`); only its missing snapshots are added; overlapping snapshots all kept |
| AC-9.4 | I | unknown account → exit 2, nothing written; a different username → the warning line |
| AC-9.5 | I | after apply found = present per table; **(R-I2)** a malformed media snapshot and a malformed account snapshot in one source → each named by table, id and reason code, never by content, exit 4 and nothing written in any table, and the dry run of the same source also exits 4; a snapshot whose source id another account already holds → after the apply, exit 4 with the line saying so, not reported present. Exit 5 has no test of its own |
| AC-9.6 | I | fixture `kv` holds the sentinel token and a `sync_run.error` contains it: the script's source never names `kv`; the sentinel is absent from the social DB, stdout and stderr |
| AC-9.7 | I | stdout/stderr of a run and of an unreachable source contain neither the URL nor its password |
| AC-9.8 | I | imported media are in `/metrics` with `thumbnail: null` |
| AC-9.9 | I | apply, add rows to the fixture, apply → exactly the new rows added, earlier rows unchanged |
| AC-10.1 | C | `strings.test` (`catalogGaps` empty) covering labels, errors, empty states, advice, metric names |
| AC-10.2 | U, C | cross-package test: every code in `social-api/src/lib/problemCodes.ts` and every `RunErrorCode` has an en and it string in social-ui; **(R-D19)** `account_mismatch`'s string takes the username, with a fallback sentence without it |
| AC-10.3 | C | scan: no `toLocale*` or `Intl.` in `social-ui/src` (only `@operai/ui` formatters) |

**Mapping result: total — 88 of 88 ACs mapped** (**R-D18**: AC-7.12 added; AC-2.4, AC-5.3, AC-5.4 and AC-7.6 re-mapped to their re-approved text; **R-D22/R-D23**: AC-7.6's vectors and AC-7.12's tests extended, no AC added or unmapped). AC-4.15's `unlinked` filter is proven only vacuously in A (no content exists); spec B's
tests make it non-trivial. Not a spec bug.

Live verification (not a test level, a person's step, T-live): with the Meta app in development mode and @welldsagl as an accepted tester,
one probe run against the real API confirms (a) `Authorization: Bearer` on `graph.instagram.com`, (b) the units of the two watch-time
metrics, (c) the exact refusal a non-tester gets, (d) that `reach` is still returned for REELS/FEED/STORY. The client's constants are
adjusted from it before release; nothing else depends on it.

## Risks

| # | Risk | Mitigation / early check |
|---|---|---|
| R-1 | Instagram facts this plan could not prove from documentation: header auth, watch-time units, the non-tester error shape, `reach` staying available (Meta recommends `viewers`, documented as unavailable with Instagram Login). | T-live probe as the first implementation step after the client; every such fact is a constant or a classifier vector in `src/instagram/`, so a correction is local. The header fallback to the query parameter is pre-designed and redacted. |
| R-2 | Graph API v27.0 is retired one day (date TBD). | Runbook: check Meta's changelog each release; a bump is a constant plus the client tests. v25.0 is good until 2028-07-29 as a fallback. |
| R-3 | A run outlives its lease (paused instance) and writes beside a new run. | 20-min deadline < 30-min lease; the per-write fence refuses any data write without a live lease, and the run then ends itself `lease_lost` through its end, the one unfenced write, while `running` is read from the lease alone (R-B2); `claim.test` covers a stolen lease. |
| R-4 | Two instances during a deploy double-sync. | The claim (one statement moving `nextSyncAt`), proven with two instances. |
| R-5 | The token leaks through a library message (fetch, Bun, Prisma). | The client never surfaces foreign messages; `Secret` redacts on every serialisation; the plaintext is never a Prisma parameter; the sentinel test captures every log line. |
| R-6 | The key is lost or rotated wrongly. | Key in 1Password and Railway; losing it costs a reconnect per account, not data; `credentials:key-versions` before removing an old version; a missing version reads `disconnected` `key_unavailable`, never a crash. |
| R-7 | Key + database dump leaked together → tokens usable until they expire (≤ 60 days). | Runbook: disconnect, then the account owner removes the app in Instagram's settings, then reconnect; rotate the key. Instagram Login has no revoke endpoint. |
| R-8 | The OAuth code is visible in the shell URL / Vercel access log. | Single use, 1 hour, useless without the app secret; social-ui clears the query before rendering; state is person-bound. |
| R-9 | Story insights lost when no run reads a story within 24 h (service down a day). | Hourly cadence, the banner and the last-run line show a stale account; accepted (stories are read by the periodic sync only, spec non-goal of webhooks). |
| R-10 | Meta's CDN hostnames change and thumbnails stop copying. | Placeholder, never a failed run; `thumbnailLastError = host_not_allowed` shows it; the allowlist is one constant. |
| R-11 | Meta rate limits (shared app quota while the prototype still runs on the same app). | ~50 calls per account per hour; `rate_limited` stops the run and waits for the next period; prototype switch-off ends the overlap (spec B). |
| R-12 | The prototype's metric-refusal heuristic would mute metrics for good. | Replaced (see the client); vectors cover a story archived early. |
| R-13 | Shell redeploy without `SOCIAL_REMOTE_URL` / `VITE_SOCIAL_API_URL` looks green and shows a broken tool. | provision-tool rule: check the variables exist before redeploying the shell; e2e runs against the preview. |
| R-14 | The auth re-seed reaches production after social-ui: nobody holds `social:access`, the tool is invisible. | Release order below; harmless (fails closed). |
| R-15 | An `account:manage` holder connects the wrong Instagram account onto Connect (not Reconnect). | `force_reauth=true`; the confirmation names the username; Disconnect exists; brand can be changed. |
| R-16 **(R-D18)** | The 365-day period on a busy account makes the metrics answer large (one row and one presigned link per media, ~2 KB a row) and its read slow, and the unpaged table long. | Expected today: a few hundred media a year per account. `metrics.period.test` seeds 2 000 media with 50 snapshots each and holds the 365-day read under 1 s locally (latest and ≥ 20 h baseline by the `(mediaId, takenAt DESC)` index); paging the table later changes no figure, because the KPIs and the peers are computed on the server. |
| R-17 **(R-D17)** | A live shell built before the four helpers were exported mounts social-ui: the names are `undefined` and the shell's error boundary shows instead of the tool. | Release order: the library change is pushed with or before the shell's `social` wiring, never after, so every shell that can mount social-ui exports them; the export is additive and changes no other remote. |

**Release order**: (1) auth (catalog + seed, deployed and seeded); (2) Meta app: product "Instagram API with Instagram Login", Standard
Access, redirect URI `https://operai.welld.io/social/connect/instagram`, @welldsagl added as a tester and the invitation accepted on
Instagram (D13); (3) provision social-api with `infra/provision-tool.sh social --bucket` (database, bucket, service without source,
variables set by a person: `SOCIAL_TOKEN_KEYS`, `INSTAGRAM_*`, then source and first build); (4) social-ui (Vercel); (5) shell with
`SOCIAL_REMOTE_URL`, `VITE_SOCIAL_API_URL` and the CSP, **built from the same commit as social-ui** (R-B1: the shell's one Tailwind sheet
is generated from social-ui's source by the `@source` line, so a shell built from an older commit lacks social-ui's utilities; any later
social-ui change that uses a utility no other source uses needs the shell rebuilt from that commit too, as projects-ui's bar did; the
runbook in `infra/README.md` § Postforge says so); (6) connect @welldsagl with brand Bytes With Benefits, then the history import
(dry run, apply) — spec B's cut-over steps 0–2. No CORS rule is needed on the `social` bucket in A (only `<img>` reads it; spec B's
uploads will need one).

**(R-D17) Library order.** The four helpers are an additive export of `@operai/ui`'s main entry, and social-ui imports them from its first
commit. The library change (component, story, test, docs, `@operai/ui` changeset) is committed and pushed with or before the shell's
`social` wiring (TOOLS entry, router, remote), never after: every push to `main` redeploys the shell on Vercel, so the shell that first
can mount social-ui is built with the exports, and step 5's shell is in any case built from the same commit as social-ui (R-B1). A shell
rolled back to a build without the exports also lacks the `social` entry, so it never loads social-ui (operai-ui README § Versioning: a
remote runs on the library the live shell was built with). No other remote changes; accounting-ui's and letterheads-ui's copies keep
working untouched, and replacing them is a later migration, one remote at a time.

## Security

**Security-sensitive: YES.** The feature runs an OAuth flow for a third-party account, stores the suite's first third-party secret (a
60-day Instagram token that reads a company account's insights) encrypted with a new cipher of our own, makes outbound calls to Meta
carrying that secret, fetches bytes from a third-party CDN into our bucket, issues presigned links, and shows captions that name people
(D14, accepted by the owner). The orchestrator should schedule an **`owasp-reviewer`** pass in parallel with QE; because the credential
cipher and the OAuth binding are new primitives that later features will copy, the review of those two surfaces should run at the
**frontier tier**.

Surfaces to review:
- `POST /v1/connections`, `POST /v1/connections/complete`, `social-ui` `/social/connect/instagram` — state entropy, single use, person
  binding, expiry, order "state before token endpoint", redirect URI from configuration only, error classification, no echo.
  **(R-D19)** `account_mismatch`'s `expectedUsername` is X's stored username, never the signed-in account's, and only reaches an
  `account:manage` holder who started the Reconnect.
- `src/crypto/credentialCipher.ts`, `src/lib/secret.ts`, `src/lib/redact.ts`, `SOCIAL_TOKEN_KEYS` parsing — IV uniqueness, AAD, key
  versioning, failure modes, redaction coverage.
- `src/instagram/client.ts` — constant hosts, `redirect: "error"`, paging host check, caps, token placement, foreign messages.
- `src/thumbnails/copy.ts` — the host allowlist (label boundary, no userinfo/port tricks), type and signature checks, size cap, no decode,
  fixed keys; presigned GET lifetime and content type.
- `socialAuthz` and the matrix — live resolve, fail closed, 403 before lookup, `account:manage` on every write.
- `GET /v1/accounts/{id}/metrics`, `/media*` — captions and permalinks rendered as text and as an `https://www.instagram.com/` link only
  (stored XSS through a caption or a `javascript:` permalink).
- `scripts/import-prototype.ts` — never reads `kv`, read-only source session, URL never printed, no source text imported.

Data residency: the database and the bucket are EU (Railway `europe-west4`, bucket `ams`), checked at startup; the browser never contacts
Meta for data (only the authorize page, by the person's own navigation). Instagram's servers are Meta's (US) — calling them is the
feature, the same as any Meta integration; no Operai content is sent to Meta except the OAuth parameters.

## Proposed envelope (gate 2)

```yaml
envelope:
  change_risk: high          # new service + OAuth + first stored third-party secret + outbound third-party calls + auth catalog + shell
  blast_radius: medium       # auth seed and the shell reach every user; everything else is new and isolated
  preauthorized:
    - read-only fetches of developers.facebook.com documentation (re-verify version and metric names)
    - package installs from the npm registry at versions already pinned in hours-api / activities-api / accounting-ui
    - local docker compose: postgres, minio, minio-createbucket, social-createdb; creating social and social_test locally
    - running the fake Instagram server on localhost:4999 and social-api in SOCIAL_INSTAGRAM_MODE=fake
    - local commits on main (repo convention); the person pushes
  not_preauthorized:         # each needs the person, at the step named
    - any request to graph.instagram.com, api.instagram.com or www.instagram.com with a real app or account (T-live probe)
    - the Meta app dashboard (redirect URI, testers, app secret)
    - Railway / Vercel / Cloudflare provisioning, setting or reading any secret (provision-tool steps 3-6)
    - re-seeding production auth; running import:prototype against the prototype's database
    - git push, any production deploy
  budgets:
    shell_e2e_full_runs: 3   # the three social journeys run freely; the whole suite at most three times
    new_dependencies: 0      # beyond the versions already in the repo
    library_changes: 1       # (R-D17) the four page helpers into @operai/ui (D17; raised 0 → 1 by the user in the spec envelope)
```

## ADR candidates

Each is one decision with the alternative it rejected; predicted paths use today's date, and the Architecture section points at each.

1. **R1 — A third-party credential a service must use and refresh is stored by that service encrypted at rest under a versioned key held
   in the environment, wrapped as a redacted secret in memory, and never returned, logged or put where a log can read it.**
   Rejected: plain text in the database (the prototype); an external secret manager (a new provider and a hard runtime dependency for one
   token); `pgcrypto` in Postgres (the key would travel to the database and into its statement logs); a pasted token kept by a person.
   Path: `docs/adr/20261222-a-third-party-credential-a-service-must-refresh-is-stored-encrypted-at-rest-under-a-versioned-environment-key-and-is-never-returned-logged-or-put-in-a-url-a-log-can-read.md`.
2. **R2 — A third-party account is connected by the platform's OAuth flow, completed by the signed-in person through a shell route
   that posts the code with the person's JWT, against a single-use, 10-minute state bound to that person and consumed before any token
   call.** Rejected: a callback on the resource server bound by a cookie (a second auth path on a JWKS server); a pasted token or one
   environment variable per account (D3); PKCE alone (binds a browser, not a person; not offered by Instagram Login).
   Path: `docs/adr/20261222-a-third-party-account-is-connected-through-its-oauth-flow-completed-by-the-signed-in-person-on-a-shell-route-against-a-single-use-person-bound-state.md`.
3. **R3 — An observation of external state that its source deletes is collected by an in-process tick in the owning service, each account
   claimed by one statement that moves its next due time, with a lease shorter-lived than nothing it writes (a fence on every data write;
   the run's own end is the one unfenced write, so a fenced-out run still records `lease_lost`, and "running" is read from the live lease,
   never from an open run row — R-B2);
   ADR 20261118's "never by a scheduler" governs reference data and does not apply, its outbound hardening does.** Rejected: on-demand
   only (cannot read the past of a deleted series); an unclaimed interval (double sync during a deploy); an advisory lock (pool-unsafe or
   held across HTTP); a Railway cron service; meetings-api's job queue.
   Path: `docs/adr/20261222-an-external-observation-its-source-deletes-is-collected-by-a-claimed-in-process-tick-with-a-fenced-lease-and-the-exchange-rate-rule-of-fetching-on-demand-does-not-apply.md`.
4. **R4 (thumbnail half) — social-api fetches a third party's image from an allowlisted CDN host into its own EU bucket, checked by type
   and signature and capped, never decoded, and serves it only by presigned GET; the browser never contacts the CDN.** The first
   server-side fetch of a third-party host chosen by a third party's answer; the lineage of ADR 20260908 / 20261104 / 20261117 (bytes we
   did not author, bounded) — social-api never reads the stored bytes back. Rejected: the browser loading the CDN (a residency exception,
   expiring URLs, D8); no thumbnails; proxying the bytes through social-api to the browser (the never-proxy rule of ADR 20260716).
   Path: `docs/adr/20261222-social-api-copies-a-third-party-cdn-thumbnail-from-an-allowlisted-host-into-its-own-eu-bucket-unparsed-and-serves-it-only-by-presigned-get.md`.
5. **R5 — Social accounts are platform-neutral: a platform is a value, media carry the platform's own ids and type words, and a
   measurement is a snapshot object keyed by the platform's own metric names.** Constrains spec B and any LinkedIn work. Rejected: tables
   per platform; typed metric columns (a metric rename becomes a migration and splits the history).
   Path: `docs/adr/20261222-social-accounts-are-platform-neutral-a-platform-is-a-value-and-a-measurement-is-a-snapshot-keyed-by-the-platforms-own-metric-names.md`.

Not ADRs (they apply existing decisions): live authz on every request (hours-api's oversight path shape); append-only snapshots by trigger
(ADR 20260716 pattern); the fake third party refused in production (meetings' `MEETINGS_AI_PROVIDER=fake`); metrics computed by the owner
(the default the 20261116 ADR narrows only for hours' table view).
