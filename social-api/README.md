# social-api

The Postforge resource server (specs/20261222-postforge): **brands**, **social accounts** (Instagram first), their
stored credential, the sync of their metrics and the read model of the Metrics page. Bun + Hono + Prisma, port **8091**,
logical database **`social`**, its own private EU bucket **`social`** (thumbnails). Live API reference at
`http://localhost:8091/docs`.

This README describes what exists at the scaffold (T3): the service skeleton, the environment, the schema and `GET /v1/me`.
Each later task of `specs/20261222-postforge/tasks.md` adds its routes and its section here.

## Authorization

Every route except `/health` and the two API documents needs a valid user JWT (RS256, issuer and `aud=AUTH_AUDIENCE`
pinned; 401 otherwise) **and** `social:access`, asked of `auth GET /authz/resolve` as the caller on **every** request,
with no cache (403 `forbidden`; 503 `authz_unavailable` when `auth` cannot answer, never an allow). A write that changes a
brand, an account or a connection also needs `account:manage` (403 `account_manage_required`). `content:manage` is read by
no route in this spec. The check runs before any record is looked up, so a person without access sees the same answer for
an existing id and a random one. Every refusal is an RFC 7807 Problem with a stable `code`
(`src/lib/problemCodes.ts`).

`src/matrix.test.ts` reads the app's route table: a route mounted without a row there fails it.

## Environment

Validated at start (`src/lib/env.ts`, exit 1 naming each problem variable, never a value). Template: `.env.example`.

| Variable | Rule |
|---|---|
| `DATABASE_URL`, `ALLOWED_ORIGINS`, `AUTH_JWKS_URL`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_BASE_URL` | as hours-api |
| `SOCIAL_TOKEN_KEYS` | required; `<version>:<base64 of 32 bytes>[,…]`, distinct positive versions, the highest current |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI` | all three or none (none = Connect off); secret ≥ 16 characters; redirect `https` in production and its origin in `ALLOWED_ORIGINS` |
| `SOCIAL_INSTAGRAM_MODE` | `live` (default) or `fake` (refused in production); `SOCIAL_FAKE_INSTAGRAM_URL` read only in fake mode, a loopback origin only |
| `SOCIAL_SYNC` | `on` (default) or `off` |
| `SOCIAL_S3_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`, `_EU_ENDPOINT_HOSTS` | the five required in production, all or none elsewhere (the EU-residency check joins with the thumbnails) |

## Database and tests

```bash
docker compose run --rm social-createdb          # databases `social` and `social_test`
cd social-api && bun install
bun run db:deploy                                # `social`; for the test database point DATABASE_URL at social_test
bun run db:generate                              # the Prisma client (src/lib/generated, gitignored)
bun run typecheck && bun test                    # test-support/env.ts forces a `*_test` database before any module reads the env
```

The init migration holds every table, CHECK, partial index and the two append-only triggers (`media_snapshot`,
`account_snapshot`: UPDATE and DELETE raise). Tests clean with `TRUNCATE … CASCADE`, which the triggers do not fire on.
