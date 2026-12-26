/**
 * Test-only fixture bridge for the Postforge e2e journeys (specs/20261222-postforge, T20; plan § Test strategy, E level).
 *
 * Postforge is a gated tool (`social:access`), and its Instagram side is the FAKE one: social-api runs with
 * `SOCIAL_INSTAGRAM_MODE=fake` against `social-api/test-support/fakeInstagram.ts` on loopback :4999, so no journey ever reaches
 * Meta. The people a journey needs differ only in the roles they hold, exactly as hoursFixtures does it:
 *
 *   admin     the real `admin` role (one per run): `social:access`, `content:manage` and `account:manage`
 *   editor    `social-editor` only: reads and syncs, never connects, reconnects or disconnects
 *   employee  `employee` only: no Postforge grant (the shell offers it other tools)
 *   nobody    no role at all: no tool whatsoever (`/no-access`)
 *
 * Roles are changed through the REAL admin API (`PUT /admin/users/:id/roles`, which bumps `perm_epoch`), so social-api's live
 * `GET /authz/resolve` sees these people like any admin-granted user. Only dedicated `soc-*` personas ever get their roles
 * rewritten: the shared seed user and any real person are refused.
 *
 * SETUP and out-of-band VERIFICATION go through social-api's real REST routes with a real, seeded Bearer token; nothing here
 * writes a row behind an API's back. Brands and accounts are never deleted by the API (plan § API contracts), so the journeys
 * reuse ONE brand by name and the two fake Instagram accounts: what a journey leaves behind is the same few rows on every run,
 * never one more per run. The people are removed in `afterAll` (`cleanupPeople`).
 */
import type { BrowserContext } from '@playwright/test'
import { seedAdminSession, seedUserSession, type SeededSession } from './adminSession'
import { cleanupPeople, newRunId, signInContext, SHARED_SEED_EMAIL } from './meetingsFixtures'

export { cleanupPeople, newRunId, signInContext }
export type { SeededSession }

const trim = (url: string): string => url.replace(/\/$/, '')

export const AUTH_URL = trim(process.env['E2E_AUTH_URL'] ?? process.env['VITE_AUTH_URL'] ?? 'http://localhost:3001')
export const SOCIAL_API_URL = trim(
  process.env['E2E_SOCIAL_API_URL'] ?? process.env['VITE_SOCIAL_API_URL'] ?? 'http://localhost:8091',
)
/** The fake Instagram (`bun run fake:instagram`, started by `mise run dev`); its control surface is `/__fake/*`. */
export const FAKE_INSTAGRAM_URL = trim(process.env['E2E_FAKE_INSTAGRAM_URL'] ?? 'http://127.0.0.1:4999')

type Json = Record<string, unknown>

// ─── What the fake Instagram knows (social-api/test-support/fakeInstagram.ts `FAKE_ACCOUNTS`) ───────────────────────────────

/** The two Instagram accounts the fake can sign in as, by the id of its authorize-page link. */
export const FAKE_PERSONAS = {
  welldsagl: { userId: '17841400000000001', username: 'welldsagl', link: 'allow-welldsagl' },
  other: { userId: '17841400000000002', username: 'other_account', link: 'allow-other' },
} as const
export type FakePersona = keyof typeof FAKE_PERSONAS

/** The one brand the journeys use, by name: found when it exists, made when it does not (never one per run). */
export const E2E_BRAND_NAME = 'E2E Postforge'

// ─── The people ─────────────────────────────────────────────────────────────

const admins = new Map<string, SeededSession>()

/** An admin for THIS run (`soc-admin-<runId>@operai.test`, removed by cleanupPeople with the other people of the run). */
export async function socialAdmin(runId: string): Promise<SeededSession> {
  let admin = admins.get(runId)
  if (!admin) {
    admin = await seedAdminSession(`soc-admin-${runId}@operai.test`, `Postforge QE Admin ${runId}`)
    admins.set(runId, admin)
  }
  return admin
}

async function authAdminCall<T = Json>(
  admin: SeededSession,
  method: string,
  route: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${AUTH_URL}${route}`, {
    method,
    headers: {
      // auth's own /admin/* routes are cookie-session guarded (the Bearer form 401s)
      Cookie: admin.cookieHeader,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`[socialFixtures] ${method} ${route} -> ${res.status}: ${text}`)
  return (text ? JSON.parse(text) : {}) as T
}

/** Replaces a user's direct roles by role NAME, through the real admin API; only ever for a dedicated `soc-*` persona. */
async function setRoles(userId: string, roleNames: string[], email: string, runId: string): Promise<void> {
  if (!/^soc-[a-z-]+-[0-9-]+@operai\.test$/.test(email) || email === SHARED_SEED_EMAIL) {
    throw new Error(`[socialFixtures] refusing to change roles of ${email}: not a dedicated Postforge persona`)
  }
  const admin = await socialAdmin(runId)
  const roles = await authAdminCall<{ items?: { id: string; name: string }[] } | { id: string; name: string }[]>(
    admin,
    'GET',
    '/admin/roles',
  )
  const list = Array.isArray(roles) ? roles : (roles.items ?? [])
  const roleIds = roleNames.map((name) => {
    const role = list.find((r) => r.name === name)
    if (!role) {
      throw new Error(
        `[socialFixtures] role "${name}" does not exist: has auth's seed run with the Postforge catalog (specs/20261222-postforge T1)?`,
      )
    }
    return role.id
  })
  await authAdminCall(admin, 'PUT', `/admin/users/${userId}/roles`, { roleIds })
}

export interface SocialPerson extends SeededSession {
  name: string
  roles: string[]
}

/**
 * Seeds a session for a new `@operai.test` user left with exactly `roles` (a per-run e-mail: user rows persist in the shared dev
 * DB, so a journey never reuses one). The token is minted AFTER the role change.
 */
export async function seedSocialPerson(label: string, roles: string[], runId: string): Promise<SocialPerson> {
  const name = `Soc ${label} ${runId}`
  const email = `soc-${label}-${runId}@operai.test`
  const first = await seedUserSession(email, name)
  await setRoles(first.userId, roles, email, runId)
  const session = await seedUserSession(email, name)
  return { ...session, name, roles }
}

// ─── social-api ─────────────────────────────────────────────────────────────

export interface ApiResult<T = Json> {
  status: number
  body: T
  headers: Headers
}

/** A JSON call to social-api as `session` (or with no token). Never throws on a status: the caller asserts what it expects. */
export async function socialCall<T = Json>(
  session: SeededSession | null,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  route: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<ApiResult<T>> {
  const res = await fetch(`${SOCIAL_API_URL}${route}`, {
    method,
    headers: {
      ...(session === null ? {} : { Authorization: `Bearer ${session.token}` }),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let parsed: unknown = {}
  try {
    parsed = text ? JSON.parse(text) : {}
  } catch {
    parsed = { raw: text }
  }
  return { status: res.status, body: parsed as T, headers: res.headers }
}

/** A setup call that must succeed: any non-2xx stops the run with the Problem body in the message. */
export async function mustSocialCall<T = Json>(
  session: SeededSession,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  route: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const result = await socialCall<T>(session, method, route, body, headers)
  if (result.status < 200 || result.status >= 300) {
    throw new Error(
      `[socialFixtures] ${method} ${SOCIAL_API_URL}${route} -> ${result.status}: ${JSON.stringify(result.body).slice(0, 400)}`,
    )
  }
  return result.body
}

export interface TokenView {
  state: 'connected' | 'expiring' | 'disconnected'
  reason: string | null
  expiresAt: string | null
  lastRefreshedAt: string | null
  lastErrorCode: string | null
}

export interface RunView {
  id: string
  trigger: 'scheduled' | 'manual' | 'import'
  startedAt: string
  endedAt: string | null
  outcome: 'running' | 'ok' | 'failed' | 'interrupted'
  mediaSeen: number | null
  errorCode: string | null
}

export interface AccountView {
  id: string
  platformAccountId: string
  username: string
  brand: { id: string; name: string; archived: boolean }
  token: TokenView
  lastRun: RunView | null
  sync: { runningRunId: string | null; nextManualAt: string | null }
  version: number
  createdAt: string
}

export interface BrandView {
  id: string
  name: string
  archived: boolean
  version: number
}

export interface MetricsRow {
  id: string
  typeGroup: 'reel' | 'post' | 'story'
  publishedAt: string
  caption: string | null
  captionFirstLine: string | null
  permalink: string | null
  thumbnail: { url: string; expiresAt: string } | null
  latest: { takenAt: string; metrics: Record<string, number> } | null
}

export interface MetricsView {
  periodDays: number
  account: AccountView
  media: MetricsRow[]
}

export interface MeView {
  manageAccounts: boolean
  instagramConnect: { configured: boolean }
}

/**
 * Stops the run, with a message that says what to do, when the stack cannot serve the journeys: social-api down or not
 * migrated, its Meta app not configured (Connect is off), its Instagram not the fake, or the fake not answering. An e2e that
 * fails deep in a page for one of these reads like an app defect; this reads like what it is.
 */
export async function requireSocialStack(admin: SeededSession): Promise<MeView> {
  const health = await fetch(`${SOCIAL_API_URL}/health`).catch(() => null)
  if (health === null || !health.ok) {
    throw new Error(
      `[socialFixtures] social-api does not answer ${SOCIAL_API_URL}/health: start it (mise run dev, or cd social-api && direnv exec . bun run dev)`,
    )
  }
  const me = await socialCall<MeView & { code?: string }>(admin, 'GET', '/v1/me')
  if (me.status === 401) {
    throw new Error(
      "[socialFixtures] social-api answers 401 to a valid suite token: check its AUTH_AUDIENCE, AUTH_ISSUER and AUTH_JWKS_URL against hours-api's",
    )
  }
  if (me.status === 403) {
    throw new Error(
      '[socialFixtures] the admin role has no social:access: re-seed auth with the Postforge catalog (specs/20261222-postforge T1)',
    )
  }
  if (me.status !== 200)
    throw new Error(`[socialFixtures] GET /v1/me -> ${me.status}: ${JSON.stringify(me.body).slice(0, 300)}`)
  if (!me.body.manageAccounts)
    throw new Error('[socialFixtures] the admin role lacks account:manage: re-seed auth with the Postforge catalog')
  if (!me.body.instagramConnect.configured) {
    throw new Error(
      '[socialFixtures] social-api says instagramConnect.configured is false: its environment needs INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET (16+ characters) and INSTAGRAM_REDIRECT_URI (<shell origin>/social/connect/instagram); restart it (shell/playwright.config.ts, prerequisite 12)',
    )
  }
  const brands = await socialCall(admin, 'GET', '/v1/brands')
  if (brands.status !== 200) {
    throw new Error(
      `[socialFixtures] GET /v1/brands -> ${brands.status}: is the social database migrated? (cd social-api && direnv exec . bun run db:deploy)`,
    )
  }
  const fake = await fetch(`${FAKE_INSTAGRAM_URL}/__fake/calls`).catch(() => null)
  if (fake === null || !fake.ok) {
    throw new Error(
      `[socialFixtures] the fake Instagram does not answer ${FAKE_INSTAGRAM_URL}: start it (bun run fake:instagram in social-api, or mise run dev)`,
    )
  }
  return me.body
}

/** The brand the journeys use: the live one of that name, or a new one. */
export async function ensureBrand(admin: SeededSession, name = E2E_BRAND_NAME): Promise<BrandView> {
  const listed = await mustSocialCall<{ brands: BrandView[] }>(admin, 'GET', '/v1/brands')
  const live = listed.brands.find((brand) => !brand.archived && brand.name.toLowerCase() === name.toLowerCase())
  if (live) return live
  return mustSocialCall<BrandView>(admin, 'POST', '/v1/brands', { name })
}

export async function accountsViaApi(session: SeededSession): Promise<AccountView[]> {
  return (await mustSocialCall<{ accounts: AccountView[] }>(session, 'GET', '/v1/accounts')).accounts
}

/** The stored account of a fake Instagram persona, or undefined. */
export async function accountOf(session: SeededSession, persona: FakePersona): Promise<AccountView | undefined> {
  return (await accountsViaApi(session)).find((account) => account.platformAccountId === FAKE_PERSONAS[persona].userId)
}

const decodeEntities = (text: string): string =>
  text.replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))

/**
 * Connects (or reconnects) a fake Instagram persona the way the browser's journey does, with no browser: start the connect, read the
 * fake's authorize page, take the link of the persona the way a click would, and complete with the `code` and `state` that link
 * carries. Only for SETUP of a journey that is about something else (a banner, a metrics page); the connect journeys drive the page.
 */
export async function connectViaApi(
  admin: SeededSession,
  persona: FakePersona,
  target: { brandId: string } | { accountId: string },
): Promise<AccountView> {
  const start = await mustSocialCall<{ authorizeUrl: string }>(admin, 'POST', '/v1/connections', {
    platform: 'instagram',
    ...target,
  })
  const page = await (await fetch(start.authorizeUrl)).text()
  const anchor = new RegExp(`<a id="${FAKE_PERSONAS[persona].link}"[^>]*href="([^"]+)"`).exec(page)
  if (!anchor?.[1])
    throw new Error(
      `[socialFixtures] the fake's authorize page has no "${FAKE_PERSONAS[persona].link}" link: is ${FAKE_INSTAGRAM_URL} the fake Instagram?`,
    )
  const back = new URL(decodeEntities(anchor[1]))
  const state = back.searchParams.get('state')
  const code = back.searchParams.get('code')
  if (!state || !code) throw new Error("[socialFixtures] the fake's authorize link carries no state or code")
  const done = await mustSocialCall<{ account: AccountView }>(admin, 'POST', '/v1/connections/complete', {
    state,
    code,
  })
  return done.account
}

/** The persona's account, connected: made under `brand` when none exists, reconnected when it was disconnected. */
export async function ensureConnected(
  admin: SeededSession,
  persona: FakePersona,
  brand: BrandView,
): Promise<AccountView> {
  const existing = await accountOf(admin, persona)
  if (existing === undefined) return connectViaApi(admin, persona, { brandId: brand.id })
  if (existing.token.state !== 'disconnected') return existing
  return connectViaApi(admin, persona, { accountId: existing.id })
}

export async function disconnectViaApi(admin: SeededSession, account: AccountView): Promise<AccountView> {
  const fresh = await mustSocialCall<AccountView>(admin, 'GET', `/v1/accounts/${account.id}`)
  return mustSocialCall<AccountView>(admin, 'POST', `/v1/accounts/${account.id}/disconnect`, undefined, {
    'If-Match': `"${fresh.version}"`,
  })
}

export const metricsViaApi = (
  session: SeededSession,
  accountId: string,
  periodDays: 30 | 60 | 90 | 365 = 60,
): Promise<MetricsView> =>
  mustSocialCall<MetricsView>(session, 'GET', `/v1/accounts/${accountId}/metrics?periodDays=${periodDays}`)

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Polls `read` until `done` holds; throws `message` after `timeoutMs` (a journey never waits on a guess it cannot explain). */
export async function pollUntil<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs: number,
  message: string,
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let last: T = await read()
  while (!done(last)) {
    if (Date.now() > deadline) throw new Error(`[socialFixtures] ${message} (waited ${Math.round(timeoutMs / 1000)} s)`)
    await sleep(2_000)
    last = await read()
  }
  return last
}

/**
 * Waits for the account's first measurements: social-api's scheduler (60 s tick) reads a new account at its next tick, and the
 * metrics page has nothing to show before that run has ended. `want` also waits for what a journey asserts on.
 */
export async function waitForMeasured(
  admin: SeededSession,
  accountId: string,
  want: (metrics: MetricsView) => boolean = (m) => m.media.some((row) => row.latest !== null),
): Promise<MetricsView> {
  return pollUntil(
    () => metricsViaApi(admin, accountId, 365),
    want,
    240_000,
    "the account has no measurements: is social-api's sync scheduler running (it ticks every minute), and does the fake Instagram answer?",
  )
}

/**
 * Starts a manual sync as `admin` (once the 5-minute gap allows it) and waits for the run to end; returns the ended run. For SETUP:
 * an account that an earlier run of the journeys read, before the fake's dataset last changed, is read again now rather than on the
 * scheduler's hourly tick.
 */
export async function syncViaApi(admin: SeededSession, accountId: string): Promise<RunView> {
  await waitUntilSyncAllowed(admin, accountId)
  const started = await mustSocialCall<{ run: RunView }>(admin, 'POST', `/v1/accounts/${accountId}/sync`)
  return pollUntil(
    () => mustSocialCall<RunView>(admin, 'GET', `/v1/runs/${started.run.id}`),
    (run) => run.endedAt !== null,
    120_000,
    'the manual sync run did not end',
  )
}

/** Waits until a manual sync may be started: no run in flight and the 5-minute gap since the newest run over (AC-4.13). */
export async function waitUntilSyncAllowed(
  admin: SeededSession,
  accountId: string,
  timeoutMs = 360_000,
): Promise<AccountView> {
  return pollUntil(
    () => mustSocialCall<AccountView>(admin, 'GET', `/v1/accounts/${accountId}`),
    (account) =>
      account.sync.runningRunId === null &&
      (account.sync.nextManualAt === null || Date.parse(account.sync.nextManualAt) <= Date.now() - 1_000),
    timeoutMs,
    'a manual sync never became available',
  )
}

// ─── The fake Instagram's control surface ──────────────────────────────────

export interface FakeCall {
  endpoint: string
  method: string
  path: string
  params?: Record<string, string>
  status: number
}

export async function fakeCalls(): Promise<FakeCall[]> {
  const res = await fetch(`${FAKE_INSTAGRAM_URL}/__fake/calls`)
  return ((await res.json()) as { calls: FakeCall[] }).calls
}

/** Forgets the fake's calls, failures and media, as at its start. */
export async function fakeReset(): Promise<void> {
  const res = await fetch(`${FAKE_INSTAGRAM_URL}/__fake/reset`, { method: 'POST' })
  if (!res.ok) throw new Error(`[socialFixtures] POST /__fake/reset -> ${res.status}`)
}

/** Switches a failure mode of one scope on (`mode`) or off (`null`). */
export async function fakeSetFailure(scope: string, mode: string | null, times?: number): Promise<void> {
  const res = await fetch(`${FAKE_INSTAGRAM_URL}/__fake/failure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope, mode, ...(times === undefined ? {} : { times }) }),
  })
  if (!res.ok) throw new Error(`[socialFixtures] POST /__fake/failure -> ${res.status}`)
}

// ─── No request from the browser to Meta (AC-6.4) ──────────────────────────

const META_HOST = /(^|\.)(instagram\.com|facebook\.com|fbcdn\.net|cdninstagram\.com|fbsbx\.com)$/i
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/**
 * True for an address that is Instagram, Facebook, their CDNs or the fake Instagram (what plays them locally): a host of those
 * domains, or loopback on the fake's port. The metrics page must make no such request (AC-6.4): only the person's own navigation
 * to the authorization page ever goes there.
 */
export function isMetaAddress(rawUrl: string): boolean {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (META_HOST.test(url.hostname)) return true
  return LOOPBACK.has(url.hostname) && url.port === new URL(FAKE_INSTAGRAM_URL).port
}

/** Records, without query or fragment (a `state` or a token must not reach a failure message), every request of the context to such an address. */
export function watchMetaRequests(context: BrowserContext): { seen: string[] } {
  const watch = { seen: [] as string[] }
  context.on('request', (request) => {
    if (isMetaAddress(request.url())) {
      const url = new URL(request.url())
      watch.seen.push(`${request.method()} ${url.origin}${url.pathname}`)
    }
  })
  return watch
}
