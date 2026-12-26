/**
 * A URL-dispatching stand-in for `shell/session`'s `apiFetch` (tests only): each route is `METHOD /path` → a handler
 * answering `{status, body}`. The request reaches the real `lib/*Api.ts` + `lib/api.ts`, so a page test also exercises
 * the request paths and headers the contract fixes. Modelled on accounting-ui's `test-support/fakeApi.ts`.
 * An unrouted request answers 404 (like an unknown route of the service), so a test that forgot a route fails visibly.
 */
import { vi } from 'vitest'
import type { Me } from '../lib/meApi'
import type { AccountView, BrandView, MetricsRow, MetricsView, RunView } from '../lib/types'

export type FakeAnswer = { status: number; body?: unknown }
export type FakeHandler = (url: URL, init: RequestInit | undefined) => FakeAnswer | Promise<FakeAnswer>

export function fakeApi(routes: Record<string, FakeHandler>) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const key = `${init?.method ?? 'GET'} ${url.pathname}`
    const handler = routes[key]
    if (!handler) return new Response(JSON.stringify({ status: 404, title: 'Not Found' }), { status: 404 })
    const answer = await handler(url, init)
    return answer.body === undefined
      ? new Response(null, { status: answer.status })
      : new Response(JSON.stringify(answer.body), { status: answer.status })
  })
}

/** A `Problem` answer: the shape every non-2xx of social-api has (RFC 7807 with a stable `code`). */
export const problem = (status: number, code?: string, extras: Record<string, unknown> = {}, detail = 'Problem') => ({
  status,
  body: { type: 'about:blank', title: 'Problem', status, detail, ...(code ? { code } : {}), ...extras },
})

/** A `/v1/me` answer: a manager on an environment where Instagram is set up, unless overridden. */
export const meAnswer = (overrides: Partial<Me> = {}): FakeAnswer => ({
  status: 200,
  body: { manageAccounts: true, instagramConnect: { configured: true }, ...overrides } satisfies Me,
})

/** An account as `GET /v1/accounts` lists it: connected, never synced. */
export const accountView = (overrides: Partial<AccountView> = {}): AccountView => ({
  id: 'acc_1',
  platform: 'instagram',
  platformAccountId: '17841400000000001',
  username: 'welldsagl',
  brand: { id: 'brand_1', name: 'Bytes With Benefits', archived: false },
  token: {
    state: 'connected',
    reason: null,
    expiresAt: '2027-02-20T10:00:00.000Z',
    lastRefreshedAt: '2026-12-22T13:05:00.000Z',
    lastErrorCode: null,
    lastErrorAt: null,
  },
  lastRun: null,
  sync: { runningRunId: null, nextManualAt: null },
  version: 1,
  createdAt: '2026-12-01T09:00:00.000Z',
  ...overrides,
})

export const accountsAnswer = (...accounts: AccountView[]): FakeAnswer => ({ status: 200, body: { accounts } })

/** A brand as `GET /v1/brands` lists it: active, version 1. */
export const brandView = (overrides: Partial<BrandView> = {}): BrandView => ({
  id: 'brand_1',
  name: 'Bytes With Benefits',
  archived: false,
  archivedAt: null,
  version: 1,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
  ...overrides,
})

export const brandsAnswer = (...brands: BrandView[]): FakeAnswer => ({ status: 200, body: { brands } })

/** A media row as `/metrics` lists it: a reel with a measurement, in line with its peers, published more than 48 hours before `asOf`. */
export const metricsRow = (overrides: Partial<MetricsRow> = {}): MetricsRow => ({
  id: 'media_1',
  mediaType: 'VIDEO',
  productType: 'REELS',
  typeGroup: 'reel',
  publishedAt: '2026-12-15T10:00:00.000Z',
  caption: 'First line\nSecond line',
  captionFirstLine: 'First line',
  permalink: 'https://www.instagram.com/reel/abc/',
  thumbnail: { url: 'https://bucket.test/thumb-1.jpg', expiresAt: '2026-12-22T14:20:00.000Z' },
  latest: {
    takenAt: '2026-12-22T14:05:00.000Z',
    metrics: { views: 1200, reach: 800, saved: 24, shares: 12, comments: 5, likes: 90 },
  },
  viewsChange: { baselineTakenAt: '2026-12-21T13:00:00.000Z', delta: 120 },
  rates: { base: 'reach', savedTenthsPct: 30, sharesTenthsPct: 15 },
  diagnosis: { kind: 'in_line' },
  notes: { mayStillChange: false, carousel: false, story: null },
  ...overrides,
})

/** A `/metrics` answer for the account of `accountView()`: one media, a followers trend and two 7-day sums. */
export const metricsView = (overrides: Partial<MetricsView> = {}): MetricsView => ({
  asOf: '2026-12-22T14:10:00.000Z',
  periodDays: 60,
  periodFrom: '2026-10-23T14:10:00.000Z',
  account: accountView({ lastRun: runView() }),
  kpis: {
    followers: {
      latest: 1234,
      latestAt: '2026-12-22T14:05:00.000Z',
      change7d: 12,
      baselineAt: '2026-12-14T14:05:00.000Z',
    },
    views7d: { total: 5610, mediaCount: 5 },
    savesShares7d: { total: 212, mediaCount: 5 },
  },
  media: [metricsRow()],
  ...overrides,
})

export const runView = (overrides: Partial<RunView> = {}): RunView => ({
  id: 'run_1',
  accountId: 'acc_1',
  trigger: 'scheduled',
  startedAt: '2026-12-22T14:00:00.000Z',
  endedAt: '2026-12-22T14:05:00.000Z',
  outcome: 'ok',
  mediaSeen: 23,
  storiesSeen: 2,
  snapshotsWritten: 25,
  mediaSkipped: 0,
  thumbnailsStored: 1,
  warningCode: null,
  errorCode: null,
  ...overrides,
})
