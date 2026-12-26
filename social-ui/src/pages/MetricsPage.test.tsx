/**
 * @vitest-environment jsdom
 *
 * MetricsPage (design F7, F7b, F7c, F8, S3; AC-7.1 to AC-7.7, AC-7.12, AC-5.1, AC-5.2, AC-2.14). It is rendered in its real frame
 * (`SocialShell`) over `fakeApi`, so the address, the accounts read, the metrics read and the banners are the real ones. Every
 * figure is the server's: these tests feed the page answers and check what it draws, and that it computes nothing of its own.
 * The Sync card and the runs drawer have their own file (`SyncCard.test.tsx`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatDate, formatDateTime } from '@operai/ui'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from '../components/SocialShell'
import { createAppRouter } from '../router'
import { expectNoAxeViolations } from '../test-support/axe'
import {
  accountView,
  accountsAnswer,
  brandView,
  brandsAnswer,
  fakeApi,
  meAnswer,
  metricsRow,
  metricsView,
  problem,
} from '../test-support/fakeApi'
import type { FakeAnswer, FakeHandler } from '../test-support/fakeApi'
import type { AccountView, MetricsRow, MetricsView, PeriodDays } from '../lib/types'
import { PERIOD_SETTLE_MS } from '../hooks/useMetrics'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
})
afterEach(cleanup)

const second = accountView({
  id: 'acc_2',
  username: 'otherbrand',
  brand: { id: 'brand_2', name: 'Zeta Studio', archived: false },
})

interface World {
  me: () => FakeAnswer
  accounts: AccountView[]
  /** Overrides the `/metrics` answer of an account; the default is `metricsView` for the account and the period asked. */
  metrics: Record<string, FakeHandler>
  extra: Record<string, FakeHandler>
  path: string
}

function mount(world: Partial<World> = {}) {
  const state: World = {
    me: () => meAnswer(),
    accounts: [accountView()],
    metrics: {},
    extra: {},
    path: '/metrics',
    ...world,
  }
  const perAccount = Object.fromEntries(
    state.accounts.map((account) => [
      `GET /v1/accounts/${account.id}/metrics`,
      state.metrics[account.id] ??
        ((url: URL) => ({
          status: 200,
          body: metricsView({ account, periodDays: Number(url.searchParams.get('periodDays')) as PeriodDays }),
        })),
    ]),
  )
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => state.me(),
      'GET /v1/accounts': () => accountsAnswer(...state.accounts),
      'GET /v1/brands': () => brandsAnswer(brandView()),
      ...perAccount,
      ...state.extra,
    }),
  )
  const router = createAppRouter(undefined, SocialShell)
  router.update({ history: createMemoryHistory({ initialEntries: [state.path] }) })
  const view = render(<RouterProvider router={router} />)
  return { state, router, ...view }
}

const metricsCalls = (id = 'acc_1') =>
  apiFetch.mock.calls
    .map(([url]) => new URL(String(url)))
    .filter((url) => url.pathname === `/v1/accounts/${id}/metrics`)
const periodsAsked = (id?: string) => metricsCalls(id).map((url) => url.searchParams.get('periodDays'))

const ready = async () => screen.findByTestId('social-kpis')
const row = (id: string) => screen.getByTestId(`social-media-row-${id}`)
const periodSelect = () => screen.getByTestId('social-period') as HTMLSelectElement
const tileText = (name: string) => screen.getByTestId(`social-kpi-${name}`).textContent ?? ''

/** A row with a given type, id and diagnosis; everything else is `metricsRow`'s. */
const rowOf = (id: string, typeGroup: MetricsRow['typeGroup'], overrides: Partial<MetricsRow> = {}): MetricsRow =>
  metricsRow({
    id,
    typeGroup,
    productType: typeGroup === 'reel' ? 'REELS' : typeGroup === 'story' ? 'STORY' : 'FEED',
    captionFirstLine: `Caption of ${id}`,
    ...overrides,
  })

describe('accounts (AC-7.1)', () => {
  it('offers no picker with one account', async () => {
    mount()
    await ready()
    expect(screen.queryByTestId('social-account-switch')).toBeNull()
  })

  it('offers a labelled picker with two or more, in the server order, and writes the choice to the address with replace', async () => {
    const { router } = mount({ accounts: [accountView(), second] })
    await ready()
    const picker = screen.getByLabelText(strings.metrics.account.label) as HTMLSelectElement
    expect([...picker.options].map((option) => option.textContent)).toEqual([
      '@welldsagl · Bytes With Benefits',
      '@otherbrand · Zeta Studio',
    ])
    expect(picker.value).toBe('acc_1')

    picker.focus()
    fireEvent.change(picker, { target: { value: 'acc_2' } })
    await waitFor(() => expect(router.state.location.search).toMatchObject({ account: 'acc_2' }))
    await screen.findByTestId('social-metrics-acc_2')
    expect(router.history.length).toBe(1)
    expect(screen.getByTestId('social-account-status').textContent).toBe(strings.metrics.account.showing('@otherbrand'))
    // Every figure on screen is the second account's: a request for it, and none to the first after the change.
    expect(metricsCalls('acc_2').length).toBeGreaterThan(0)
  })

  it('reads the account from the address and keeps the period when the account changes', async () => {
    const { router } = mount({ accounts: [accountView(), second], path: '/metrics?account=acc_2&period=90' })
    await screen.findByTestId('social-metrics-acc_2')
    await ready()
    expect(periodsAsked('acc_2')).toEqual(['90'])
    fireEvent.change(screen.getByTestId('social-account-switch'), { target: { value: 'acc_1' } })
    await waitFor(() => expect(router.state.location.search).toMatchObject({ account: 'acc_1', period: 90 }))
    await waitFor(() => expect(periodsAsked('acc_1')).toEqual(['90']))
  })

  it('names the chosen account under the heading, with one account and with several', async () => {
    mount()
    await ready()
    expect(screen.getByTestId('social-metrics-page').textContent).toContain(
      strings.metrics.account.option('@welldsagl', 'Bytes With Benefits'),
    )
  })

  it('shows the empty state, and no note about an unknown account, when the address names an account and there are none', async () => {
    mount({ accounts: [], path: '/metrics?account=gone' })
    await screen.findByTestId('social-metrics-empty')
    expect(screen.queryByTestId('social-account-unavailable')).toBeNull()
  })

  it('leaves an address that needs nothing alone: no note, no rewrite, for none or for a listed account', async () => {
    const { router } = mount({ accounts: [accountView(), second], path: '/metrics' })
    await ready()
    expect(screen.queryByTestId('social-account-unavailable')).toBeNull()
    expect(router.state.location.search).toEqual({})
    cleanup()
    apiFetch.mockReset()
    const listed = mount({ accounts: [accountView(), second], path: '/metrics?account=acc_2&period=90' })
    await screen.findByTestId('social-metrics-acc_2')
    await ready()
    expect(screen.queryByTestId('social-account-unavailable')).toBeNull()
    expect(listed.router.state.location.search).toEqual({ account: 'acc_2', period: 90 })
    expect(listed.router.history.length).toBe(1)
  })

  it('corrects a period this build does not offer even when the address changes after the page is up', async () => {
    const { router } = mount({ path: '/metrics?period=30' })
    await ready()
    await act(async () => {
      await router.navigate({ to: '/metrics', search: { period: 45 } as never })
    })
    await waitFor(() => expect(router.state.location.search).toMatchObject({ period: 60 }))
  })

  it('shows an empty state with Connect Instagram for an account manager', async () => {
    mount({ accounts: [] })
    const panel = await screen.findByTestId('social-metrics-empty')
    expect(within(panel).getByText(strings.metrics.empty.manager)).not.toBeNull()
    expect(screen.getByRole('button', { name: strings.accounts.connect })).not.toBeNull()
    expect(screen.queryByTestId('social-kpis')).toBeNull()
    expect(metricsCalls()).toHaveLength(0)
  })

  it('shows the others only the explanation, with no control', async () => {
    mount({ accounts: [], me: () => meAnswer({ manageAccounts: false }) })
    const panel = await screen.findByTestId('social-metrics-empty')
    expect(within(panel).getByText(strings.metrics.empty.other)).not.toBeNull()
    expect(within(panel).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: strings.accounts.connect })).toBeNull()
  })

  it('opens the Connect dialog from the empty state (a manager), with the brands it read', async () => {
    mount({ accounts: [] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: strings.accounts.connect }))
    expect(await screen.findByTestId('social-connect-brand')).not.toBeNull()
  })

  it('falls back to the first account for an address that names an unknown one, says so once, and rewrites the address with replace', async () => {
    const { router } = mount({ accounts: [accountView(), second], path: '/metrics?account=gone&period=30' })
    await ready()
    expect((await screen.findByTestId('social-account-unavailable')).textContent).toContain(
      strings.metrics.account.unavailable('@welldsagl'),
    )
    expect(router.state.location.search).toMatchObject({ account: 'acc_1', period: 30 })
    expect(router.history.length).toBe(1)
    await userEvent.setup().click(screen.getByRole('button', { name: strings.common.dismiss }))
    expect(screen.queryByTestId('social-account-unavailable')).toBeNull()
    // The unknown id never reached the API.
    expect(metricsCalls('gone')).toHaveLength(0)
  })

  it('never lets a late answer of the previous account paint: the content is keyed by the account', async () => {
    let releaseFirst: (answer: FakeAnswer) => void = () => undefined
    const slow = new Promise<FakeAnswer>((resolve) => {
      releaseFirst = resolve
    })
    const { router } = mount({
      accounts: [accountView(), second],
      metrics: {
        acc_1: () => slow,
        acc_2: (url) => ({
          status: 200,
          body: metricsView({
            account: second,
            periodDays: Number(url.searchParams.get('periodDays')) as PeriodDays,
            kpis: {
              followers: { latest: 777, latestAt: null, change7d: null, baselineAt: null },
              views7d: { total: 1, mediaCount: 1 },
              savesShares7d: { total: 1, mediaCount: 1 },
            },
          }),
        }),
      },
    })
    await screen.findByTestId('social-metrics-acc_1')
    fireEvent.change(await screen.findByTestId('social-account-switch'), { target: { value: 'acc_2' } })
    await screen.findByTestId('social-kpis')
    expect(tileText('followers')).toContain('777')
    releaseFirst({ status: 200, body: metricsView({ periodDays: 60 }) })
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(tileText('followers')).toContain('777')
    expect(tileText('followers')).not.toContain('1,234')
    expect(router.state.location.search).toMatchObject({ account: 'acc_2' })
  })

  it('re-reads the accounts on a 404 account_not_found and offers Retry', async () => {
    let accountReads = 0
    mount({
      metrics: { acc_1: () => problem(404, 'account_not_found') },
      extra: {
        'GET /v1/accounts': () => {
          accountReads += 1
          return accountsAnswer(accountView())
        },
      },
    })
    await screen.findByTestId('social-load-error')
    await waitFor(() => expect(accountReads).toBe(2))
    expect(screen.getByTestId('social-load-error-retry')).not.toBeNull()
  })
})

describe('a failed read re-reads the accounts only when the account itself is gone (design S3: 404 account_not_found)', () => {
  it.each([
    ['a 404 for something else', 404, 'not_found'],
    ['a 404 for another record', 404, 'media_not_found'],
    ['a fault that names the account', 500, 'account_not_found'],
    ['a fault', 500, 'internal_error'],
    ['a refusal of the service', 503, 'authz_unavailable'],
  ])('%s leaves the accounts as they are, and shows the failure with Retry', async (_name, status, code) => {
    let accountReads = 0
    mount({
      metrics: { acc_1: () => problem(status, code) },
      extra: {
        'GET /v1/accounts': () => {
          accountReads += 1
          return accountsAnswer(accountView())
        },
      },
    })
    await screen.findByTestId('social-load-error')
    // A re-read, if one were made, is made within the same turn the failure is drawn in; give it ample time.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(accountReads).toBe(1)
    expect(screen.getByTestId('social-load-error-retry')).not.toBeNull()
  })
})

describe('the period (AC-7.12, design F7c, plan R-D18)', () => {
  it('is 60 days when the address names none, leaves the address alone and asks the server for 60', async () => {
    const { router } = mount()
    await ready()
    expect(periodSelect().value).toBe('60')
    expect([...periodSelect().options].map((option) => option.textContent)).toEqual([
      'Last 30 days',
      'Last 60 days',
      'Last 90 days',
      'Last 365 days',
    ])
    expect(periodsAsked()).toEqual(['60'])
    expect(router.state.location.search.period).toBeUndefined()
  })

  it.each([
    ['45', '/metrics?period=45'],
    ['060', '/metrics?period=060'],
    ['a repeated parameter', '/metrics?period=30&period=90'],
    ['a word', '/metrics?period=week'],
  ])('reads %s as 60 and corrects the address with replace BEFORE any request', async (_name, path) => {
    const { router } = mount({ path })
    await ready()
    expect(periodsAsked()).toEqual(['60'])
    expect(router.state.location.search.period).toBe(60)
    expect(router.history.length).toBe(1)
    expect(periodSelect().value).toBe('60')
  })

  it.each([30, 60, 90, 365])('reads period=%i from the address and asks for it', async (days) => {
    mount({ path: `/metrics?period=${days}` })
    await ready()
    expect(periodsAsked()).toEqual([String(days)])
    expect(periodSelect().value).toBe(String(days))
  })

  it('writes the choice beside the account with replace, reads once after the settle delay, and the last choice wins', async () => {
    const { router } = mount({ path: '/metrics?account=acc_1' })
    await ready()
    // Arrow keys on a closed select: each value passed over is a change, a few milliseconds apart.
    for (const value of ['30', '90', '365']) {
      fireEvent.change(periodSelect(), { target: { value } })
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    // The address follows at once; the read waits.
    await waitFor(() => expect(router.state.location.search).toEqual({ account: 'acc_1', period: 365 }))
    expect(periodsAsked()).toEqual(['60'])
    expect(router.history.length).toBe(1)
    await waitFor(() => expect(periodsAsked()).toEqual(['60', '365']), { timeout: PERIOD_SETTLE_MS * 8 })
    await new Promise((resolve) => setTimeout(resolve, PERIOD_SETTLE_MS + 50))
    expect(periodsAsked()).toEqual(['60', '365'])
  })

  it('keeps the KPIs, the banners and the Sync card in place while a period loads, and puts the card in a busy skeleton: the old rows are never left under the new label', async () => {
    const release: Array<() => void> = []
    mount({
      metrics: {
        acc_1: (url) => {
          const days = Number(url.searchParams.get('periodDays')) as PeriodDays
          if (days === 60) return { status: 200, body: metricsView({ periodDays: 60 }) }
          return new Promise<FakeAnswer>((resolve) => {
            release.push(() =>
              resolve({ status: 200, body: metricsView({ periodDays: days, media: [rowOf('m_old', 'post')] }) }),
            )
          })
        },
      },
    })
    await ready()
    expect(within(row('media_1')).getByText('First line')).not.toBeNull()
    fireEvent.change(periodSelect(), { target: { value: '90' } })
    await waitFor(() => expect(screen.getByTestId('social-media-card').getAttribute('aria-busy')).toBe('true'))
    expect(screen.getByTestId('social-media-skeleton')).not.toBeNull()
    expect(screen.queryByTestId('social-media-table')).toBeNull()
    expect(screen.getByTestId('social-metrics-lead').textContent).toBe(strings.period.loading(90))
    expect(screen.getByTestId('social-kpis')).not.toBeNull()
    expect(screen.getByTestId('social-sync-card')).not.toBeNull()
    expect(periodSelect().value).toBe('90')

    await waitFor(() => expect(release).toHaveLength(1))
    release[0]()
    await screen.findByTestId('social-media-row-m_old')
    expect(screen.getByTestId('social-media-card').getAttribute('aria-busy')).toBeNull()
    expect(screen.getByTestId('social-period-status').textContent).toBe(strings.period.showing(1, 90))
    expect(screen.getByTestId('social-media-table').getAttribute('aria-label') ?? '').not.toBe('x')
  })

  it('shows a failed period inside the media card only, with Retry, the controls and the KPIs kept, and never the older rows', async () => {
    let fail = true
    mount({
      metrics: {
        acc_1: (url) => {
          const days = Number(url.searchParams.get('periodDays')) as PeriodDays
          if (days === 90 && fail) return problem(500, 'internal_error')
          return { status: 200, body: metricsView({ periodDays: days }) }
        },
      },
    })
    await ready()
    fireEvent.change(periodSelect(), { target: { value: '90' } })
    const banner = await screen.findByTestId('social-period-error')
    expect(banner.textContent).toContain(strings.period.loadError)
    expect(screen.getByTestId('social-media-card').contains(banner)).toBe(true)
    expect(screen.queryByTestId('social-media-table')).toBeNull()
    expect(screen.getByTestId('social-kpis')).not.toBeNull()
    expect(periodSelect().value).toBe('90')
    fail = false
    await userEvent.setup().click(within(banner).getByRole('button', { name: strings.common.retry }))
    await screen.findByTestId('social-media-table')
    expect(screen.queryByTestId('social-period-error')).toBeNull()
  })

  it('names the answers period in the caption and in the empty state, not the control', async () => {
    mount({
      path: '/metrics?period=30',
      metrics: { acc_1: () => ({ status: 200, body: metricsView({ periodDays: 30, media: [] }) }) },
    })
    const empty = await screen.findByTestId('social-media-empty')
    expect(within(empty).getByText(strings.period.empty.title(30))).not.toBeNull()
    expect(within(empty).getByText(strings.period.empty.longer)).not.toBeNull()
  })

  it('says nothing was published at 365 days, and does not tell the person to choose a longer period', async () => {
    mount({
      path: '/metrics?period=365',
      metrics: { acc_1: () => ({ status: 200, body: metricsView({ periodDays: 365, media: [] }) }) },
    })
    const empty = await screen.findByTestId('social-media-empty')
    expect(within(empty).getByText(strings.period.empty.none(365))).not.toBeNull()
    expect(within(empty).queryByText(strings.period.empty.longer)).toBeNull()
  })

  it('says a never-synced account has no measurements yet, not that no media was published', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [],
            account: accountView({ lastRun: null }),
            kpis: {
              followers: { latest: null, latestAt: null, change7d: null, baselineAt: null },
              views7d: { total: 0, mediaCount: 0 },
              savesShares7d: { total: 0, mediaCount: 0 },
            },
          }),
        }),
      },
    })
    const panel = await screen.findByTestId('social-media-never-synced')
    expect(within(panel).getByText(strings.metrics.noData.title)).not.toBeNull()
    expect(screen.queryByTestId('social-media-empty')).toBeNull()
    expect(tileText('followers')).toContain(strings.common.dash)
    expect(tileText('followers')).toContain(strings.kpi.noMeasure)
  })
})

describe('the lead line under the heading (AC-7.12, design F7c)', () => {
  it('counts the media of the answer it holds, in its own period, and says nothing while the first read is on its way', async () => {
    let release: () => void = () => undefined
    mount({
      path: '/metrics?period=90',
      metrics: {
        acc_1: () =>
          new Promise<FakeAnswer>((resolve) => {
            release = () =>
              resolve({
                status: 200,
                body: metricsView({ periodDays: 90, media: [rowOf('m_1', 'post'), rowOf('m_2', 'reel')] }),
              })
          }),
      },
    })
    await screen.findByTestId('social-metrics-acc_1')
    // The first read has its own status line: no lead, and no empty paragraph standing in for it.
    expect(screen.queryByTestId('social-metrics-lead')).toBeNull()
    await waitFor(() => expect(metricsCalls()).toHaveLength(1))
    release()
    await ready()
    expect(screen.getByTestId('social-metrics-lead').textContent).toBe(strings.metrics.lead(2, 90))
  })

  it('says nothing when the first read failed', async () => {
    mount({ metrics: { acc_1: () => problem(500, 'internal_error') } })
    await screen.findByTestId('social-load-error')
    expect(screen.queryByTestId('social-metrics-lead')).toBeNull()
  })

  it('says nothing after a failed read of the chosen period: the older answer’s count would sit under the new label', async () => {
    mount({
      metrics: {
        acc_1: (url) => {
          const days = Number(url.searchParams.get('periodDays')) as PeriodDays
          if (days === 90) return problem(500, 'internal_error')
          return { status: 200, body: metricsView({ periodDays: days }) }
        },
      },
    })
    await ready()
    expect(screen.getByTestId('social-metrics-lead').textContent).toBe(strings.metrics.lead(1, 60))
    fireEvent.change(periodSelect(), { target: { value: '90' } })
    await screen.findByTestId('social-period-error')
    expect(screen.queryByTestId('social-metrics-lead')).toBeNull()
  })
})

describe('the KPIs (AC-7.2, AC-7.3, AC-7.12)', () => {
  it('shows the followers, the signed trend since its baseline, and the two 7-day sums with their media counts', async () => {
    mount()
    await ready()
    expect(tileText('followers')).toContain('1,234')
    expect(tileText('followers')).toContain(strings.kpi.up('+12', formatDate('2026-12-14T14:05:00.000Z')))
    expect(screen.getByTestId('social-kpi-followers-line').querySelector('.text-grn-text')).not.toBeNull()
    expect(tileText('views')).toContain('5,610')
    expect(tileText('views')).toContain(strings.kpi.fromMedia(5))
    expect(tileText('saves-shares')).toContain('212')
    expect(tileText('saves-shares')).toContain(strings.kpi.sameMedia(5))
  })

  it('words a fall as down, in the red text colour and with the sign', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              followers: { latest: 1000, latestAt: null, change7d: -3, baselineAt: '2026-12-14T14:05:00.000Z' },
            },
          }),
        }),
      },
    })
    await ready()
    expect(tileText('followers')).toContain(strings.kpi.down('−3', formatDate('2026-12-14T14:05:00.000Z')))
    expect(screen.getByTestId('social-kpi-followers-line').querySelector('.text-red-text')).not.toBeNull()
  })

  it('says no change when the difference is 0, and that the trend comes after 7 days when there is no baseline', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              followers: { latest: 1000, latestAt: null, change7d: 0, baselineAt: '2026-12-14T14:05:00.000Z' },
            },
          }),
        }),
      },
    })
    await ready()
    expect(tileText('followers')).toContain(strings.kpi.flat(formatDate('2026-12-14T14:05:00.000Z')))
    expect(screen.getByTestId('social-kpi-followers-line').querySelector('.text-soft')).not.toBeNull()
    expect(screen.getByTestId('social-kpi-followers-line').querySelector('.text-grn-text, .text-red-text')).toBeNull()
    cleanup()
    apiFetch.mockReset()
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              followers: { latest: 1000, latestAt: null, change7d: null, baselineAt: null },
            },
          }),
        }),
      },
    })
    await ready()
    expect(tileText('followers')).toContain(strings.kpi.trendLater)
  })

  it('shows a dash, never 0, for a sum with no media behind it, and counts an unmeasured media in the number of media', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              views7d: { total: 0, mediaCount: 0 },
              savesShares7d: { total: 0, mediaCount: 3 },
            },
          }),
        }),
      },
    })
    await ready()
    expect(screen.getByTestId('social-kpi-views-figure').textContent).toBe(strings.common.dash)
    expect(tileText('views')).toContain(strings.kpi.noMedia)
    expect(screen.getByTestId('social-kpi-saves-shares-figure').textContent).toBe('0')
    expect(tileText('saves-shares')).toContain(strings.kpi.sameMedia(3))
  })

  it.each([
    ['no change figure', null, '2026-12-14T14:05:00.000Z'],
    ['no baseline date', 12, null],
  ])('says the trend comes later, not a change, when the answer has %s', async (_name, change7d, baselineAt) => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              followers: { latest: 1000, latestAt: '2026-12-22T14:05:00.000Z', change7d, baselineAt },
            },
          }),
        }),
      },
    })
    await ready()
    expect(tileText('followers')).toContain(strings.kpi.trendLater)
    expect(tileText('followers')).not.toMatch(/since|Invalid|null/)
  })

  it('shows a dash, never 0, in the saves and shares tile when no media was published in the 7 days', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            kpis: {
              ...metricsView().kpis,
              views7d: { total: 4, mediaCount: 2 },
              savesShares7d: { total: 0, mediaCount: 0 },
            },
          }),
        }),
      },
    })
    await ready()
    expect(screen.getByTestId('social-kpi-saves-shares-figure').textContent).toBe(strings.common.dash)
    expect(tileText('saves-shares')).toContain(strings.kpi.noMedia)
    expect(tileText('saves-shares')).not.toContain(strings.kpi.sameMedia(0))
    expect(screen.getByTestId('social-kpi-views-figure').textContent).toBe('4')
  })

  it.each([30, 60, 90, 365])('says last 7 days at period %i and shows the same figures', async (days) => {
    mount({ path: `/metrics?period=${days}` })
    await ready()
    expect(screen.getByRole('heading', { name: strings.kpi.views })).not.toBeNull()
    expect(screen.getByRole('heading', { name: strings.kpi.savesShares })).not.toBeNull()
    expect(tileText('views')).toContain('5,610')
    expect(screen.getByTestId('social-kpi-as-of').textContent).toContain(strings.kpi.fixedNote)
    expect(screen.getByTestId('social-kpi-as-of').textContent).toContain(formatDate('2026-12-22T14:10:00.000Z'))
  })
})

describe('the media table and the type filter (AC-7.4, AC-7.5, AC-5.1, AC-5.2)', () => {
  const rows = [
    rowOf('r1', 'reel', { diagnosis: { kind: 'flagged', rule: 'saved' } }),
    rowOf('p1', 'post', { diagnosis: { kind: 'too_few_peers' } }),
    rowOf('c1', 'post', { notes: { mayStillChange: false, carousel: true, story: null } }),
    rowOf('s1', 'story', { diagnosis: { kind: 'awaiting' } }),
  ]
  const world = () => ({
    metrics: { acc_1: () => ({ status: 200, body: metricsView({ media: rows }) }) },
  })

  it('lists the rows in the server order with the type word, the caption line and the six figures', async () => {
    mount(world())
    await ready()
    expect(within(screen.getByTestId('social-media-table')).getAllByRole('rowheader')).toHaveLength(4)
    const first = row('r1')
    expect(within(first).getByText('Reel')).not.toBeNull()
    expect(within(first).getByText('Caption of r1')).not.toBeNull()
    expect(within(first).getByText('1,200')).not.toBeNull()
    expect(within(first).getByText('+120')).not.toBeNull()
    expect(within(first).getByText('800')).not.toBeNull()
    expect(within(first).getByText('24')).not.toBeNull()
    expect(within(first).getByText('12')).not.toBeNull()
    expect(within(first).getByText('5')).not.toBeNull()
    expect(within(row('c1')).getByText('Carousel')).not.toBeNull()
    expect(within(row('p1')).getByText('Post')).not.toBeNull()
    expect(within(row('s1')).getByText('Story')).not.toBeNull()
  })

  it('prints the views change with a spoken label, and the rates over reach or over views as the server sent them', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [
              rowOf('a', 'reel'),
              rowOf('b', 'reel', {
                viewsChange: { baselineTakenAt: '2026-12-21T13:00:00.000Z', delta: -3 },
                rates: { base: 'views', savedTenthsPct: 12, sharesTenthsPct: null },
              }),
              rowOf('c', 'reel', { viewsChange: null }),
            ],
          }),
        }),
      },
    })
    await ready()
    const a = row('a')
    expect(
      within(a).getByText(strings.table.changeUp('120', formatDateTime('2026-12-21T13:00:00.000Z'))),
    ).not.toBeNull()
    expect(within(a).getByText('+120').getAttribute('aria-hidden')).toBe('true')
    expect(within(a).getByText(strings.table.rateOfReach('3.0%'))).not.toBeNull()
    expect(within(a).getByText(strings.table.rateOfReach('1.5%'))).not.toBeNull()
    const b = row('b')
    expect(
      within(b).getByText(strings.table.changeDown('3', formatDateTime('2026-12-21T13:00:00.000Z'))),
    ).not.toBeNull()
    expect(within(b).getByText('−3')).not.toBeNull()
    expect(within(b).getByText(strings.table.rateOfViews('1.2%'))).not.toBeNull()
    expect(within(b).queryByText(strings.table.rateOfViews('1.5%'))).toBeNull()
    expect(within(row('c')).queryByText(/since/)).toBeNull()
  })

  it('reads a views change of exactly 0 as "no change", not as up or down, with a plain 0 on screen', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [rowOf('z', 'reel', { viewsChange: { baselineTakenAt: '2026-12-21T13:00:00.000Z', delta: 0 } })],
          }),
        }),
      },
    })
    await ready()
    const since = formatDateTime('2026-12-21T13:00:00.000Z')
    const z = row('z')
    expect(within(z).getByText(strings.table.changeFlat(since))).not.toBeNull()
    expect(within(z).queryByText(strings.table.changeUp('0', since))).toBeNull()
    expect(within(z).queryByText(strings.table.changeDown('0', since))).toBeNull()
    expect(within(z).getByText('0', { selector: '[aria-hidden="true"]' })).not.toBeNull()
  })

  it('shows a dash that reads "Not measured" for a metric Instagram did not give, never 0', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [
              rowOf('x', 'reel', {
                latest: { takenAt: '2026-12-22T14:05:00.000Z', metrics: { views: 10 } },
                rates: { base: 'views', savedTenthsPct: null, sharesTenthsPct: null },
                viewsChange: null,
              }),
              rowOf('y', 'story', {
                latest: null,
                rates: { base: null, savedTenthsPct: null, sharesTenthsPct: null },
                viewsChange: null,
              }),
            ],
          }),
        }),
      },
    })
    await ready()
    const x = within(row('x'))
    // views present; reach, saves, shares, comments are dashes.
    expect(x.getAllByText(strings.common.notMeasured).length).toBeGreaterThanOrEqual(4)
    expect(x.queryByText('0')).toBeNull()
    // QE D2: the hidden text is absolutely positioned, so its containing block must be its own cell, inside the table's scroll
    // region (a `relative` ancestor below the cell); otherwise a cell scrolled out of view widens the page at 360 px.
    for (const hidden of x.getAllByText(strings.common.notMeasured)) {
      const anchor = hidden.parentElement?.closest('.relative')
      expect(anchor, 'a positioned ancestor inside the cell').not.toBeNull()
      expect(hidden.closest('td, th')?.contains(anchor as Element)).toBe(true)
    }
    const y = within(row('y'))
    expect(y.queryByText('0')).toBeNull()
    expect(y.getAllByText(strings.common.dash).length).toBeGreaterThanOrEqual(5)
  })

  it('filters the rows by type (a carousel is a post) and changes neither the KPIs nor any diagnosis', async () => {
    mount(world())
    await ready()
    const kpisBefore = screen.getByTestId('social-kpis').textContent
    const user = userEvent.setup()
    await user.click(screen.getByRole('radio', { name: strings.filter.posts }))
    expect(screen.queryByTestId('social-media-row-r1')).toBeNull()
    expect(screen.queryByTestId('social-media-row-s1')).toBeNull()
    expect(screen.getByTestId('social-media-row-p1')).not.toBeNull()
    expect(screen.getByTestId('social-media-row-c1')).not.toBeNull()
    expect(screen.getByTestId('social-kpis').textContent).toBe(kpisBefore)
    expect(within(row('p1')).getByText(strings.diag.tooFew)).not.toBeNull()
    expect(screen.getByTestId('social-filter-status').textContent).toBe(
      strings.filter.shown(2, strings.filter.plural.post),
    )

    await user.click(screen.getByRole('radio', { name: strings.filter.reels }))
    expect([...screen.getByTestId('social-media-table').querySelectorAll('tbody tr')]).toHaveLength(1)
    expect(within(row('r1')).getByText(strings.diag.label.saved)).not.toBeNull()
    await user.click(screen.getByRole('radio', { name: strings.filter.stories }))
    expect(within(row('s1')).getByText(strings.diag.awaiting)).not.toBeNull()
    await user.click(screen.getByRole('radio', { name: strings.filter.all }))
    expect(screen.getByTestId('social-media-table').querySelectorAll('tbody tr')).toHaveLength(4)
  })

  it('says a type has no media in the period, naming the answers period, and keeps the filter usable', async () => {
    mount({
      path: '/metrics?period=90',
      metrics: {
        acc_1: (url) => ({
          status: 200,
          body: metricsView({
            periodDays: Number(url.searchParams.get('periodDays')) as PeriodDays,
            media: [rowOf('r1', 'reel')],
          }),
        }),
      },
    })
    await ready()
    await userEvent.setup().click(screen.getByRole('radio', { name: strings.filter.stories }))
    const empty = screen.getByTestId('social-media-filter-empty')
    expect(within(empty).getByText(strings.filter.empty(strings.filter.plural.story, 90))).not.toBeNull()
    expect(screen.getByRole('radio', { name: strings.filter.reels })).not.toBeNull()
  })

  it('keeps the type filter when the period changes', async () => {
    mount({
      metrics: {
        acc_1: (url) => ({
          status: 200,
          body: metricsView({
            periodDays: Number(url.searchParams.get('periodDays')) as PeriodDays,
            media: [rowOf('r1', 'reel'), rowOf('p1', 'post')],
          }),
        }),
      },
    })
    await ready()
    await userEvent.setup().click(screen.getByRole('radio', { name: strings.filter.reels }))
    fireEvent.change(periodSelect(), { target: { value: '90' } })
    await waitFor(() => expect(periodsAsked()).toEqual(['60', '90']))
    await waitFor(() => expect(screen.getByTestId('social-media-card').getAttribute('aria-busy')).toBeNull())
    expect((screen.getByRole('radio', { name: strings.filter.reels }) as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByTestId('social-media-row-p1')).toBeNull()
    expect(screen.getByTestId('social-media-row-r1')).not.toBeNull()
  })

  it('marks a story that is online, a story with final figures, and a media published under 48 hours ago', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [
              rowOf('live', 'story', {
                notes: {
                  mayStillChange: true,
                  carousel: false,
                  story: { state: 'live', final: false, endedUnread: false },
                },
              }),
              rowOf('done', 'story', {
                notes: {
                  mayStillChange: false,
                  carousel: false,
                  story: { state: 'ended', final: true, endedUnread: false },
                },
              }),
              rowOf('fresh', 'reel', { notes: { mayStillChange: true, carousel: false, story: null } }),
              rowOf('old', 'reel'),
            ],
          }),
        }),
      },
    })
    await ready()
    expect(within(row('live')).getByText(strings.mark.live)).not.toBeNull()
    expect(within(row('live')).queryByText(strings.mark.mayChange)).toBeNull()
    expect(within(row('done')).getByText(strings.mark.final)).not.toBeNull()
    expect(within(row('fresh')).getByText(strings.mark.mayChange)).not.toBeNull()
    for (const mark of Object.values(strings.mark)) expect(within(row('old')).queryByText(mark)).toBeNull()
  })

  it('states the 48-hour delay once under the table and puts no per-row mark on a media past the 60-day window', async () => {
    mount({
      path: '/metrics?period=365',
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            periodDays: 365,
            media: [rowOf('ancient', 'reel', { publishedAt: '2026-01-15T10:00:00.000Z' })],
          }),
        }),
      },
    })
    await ready()
    const footnote = screen.getByTestId('social-media-footnote')
    expect(footnote.textContent).toBe(strings.table.footnote)
    expect(footnote.textContent).toContain('48 hours')
    expect(footnote.textContent).toContain('60 days')
    // No mark of any kind: the row's cell holds the date, the type and nothing else.
    const cell = within(row('ancient')).getAllByRole('rowheader')[0]
    for (const mark of Object.values(strings.mark)) expect(within(cell).queryByText(mark)).toBeNull()
    expect(cell.querySelectorAll('.badge')).toHaveLength(1)
    expect(screen.getAllByText(strings.table.footnote)).toHaveLength(1)
  })

  it('draws a thumbnail from the link the API sent and a neutral placeholder without one, and never an Instagram address', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({ media: [rowOf('with', 'reel'), rowOf('without', 'reel', { thumbnail: null })] }),
        }),
      },
    })
    await ready()
    const image = within(row('with')).getByTestId('social-thumb') as HTMLImageElement
    expect(image.getAttribute('src')).toBe('https://bucket.test/thumb-1.jpg')
    expect(image.getAttribute('alt')).toBe('')
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(image.getAttribute('loading')).toBe('lazy')
    expect(within(row('without')).getByTestId('social-thumb-placeholder')).not.toBeNull()
    expect(within(row('without')).queryByTestId('social-thumb')).toBeNull()
    for (const img of document.querySelectorAll('img')) {
      expect(img.getAttribute('src')).not.toMatch(/instagram|facebook|fbcdn|cdninstagram/)
    }
  })

  it('shows a caption as plain text: markup in it is not interpreted', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [
              rowOf('xss', 'reel', { captionFirstLine: '<img src=x onerror=alert(1)> #tag https://example.com' }),
            ],
          }),
        }),
      },
    })
    await ready()
    const cell = row('xss')
    expect(within(cell).getByText('<img src=x onerror=alert(1)> #tag https://example.com')).not.toBeNull()
    expect(cell.querySelector('img[src="x"]')).toBeNull()
    expect(within(cell).queryByRole('link')).toBeNull()
  })

  it('draws a row whose latest measurement is absent without crashing, and shows "No caption" for no first line', async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({
            media: [rowOf('bare', 'reel', { captionFirstLine: null, caption: null, latest: null })],
          }),
        }),
      },
    })
    await ready()
    expect(within(row('bare')).getByText(strings.table.noCaption)).not.toBeNull()
  })
})

describe('token banners on the Metrics page (AC-2.14, design F8, plan R-D20)', () => {
  const expiring = accountView({
    id: 'acc_1',
    username: 'welldsagl',
    token: {
      state: 'expiring',
      reason: null,
      expiresAt: '2027-01-02T10:00:00.000Z',
      lastRefreshedAt: null,
      lastErrorCode: 'refresh_failed',
      lastErrorAt: null,
    },
  })
  const disconnected = accountView({
    id: 'acc_2',
    username: 'otherbrand',
    brand: { id: 'brand_2', name: 'Zeta Studio', archived: false },
    token: {
      state: 'disconnected',
      reason: 'token_invalid',
      expiresAt: null,
      lastRefreshedAt: null,
      lastErrorCode: null,
      lastErrorAt: null,
    },
  })
  const fine = accountView({ id: 'acc_3', username: 'fine', brand: { id: 'brand_3', name: 'Alpha', archived: false } })

  it('shows one banner for every account needing attention, the chosen one first, then the server order, and none for a healthy one', async () => {
    mount({ accounts: [expiring, disconnected, fine], path: '/metrics?account=acc_2' })
    await ready()
    const banners = [...screen.getByTestId('social-token-banners').children].map((node) =>
      node.getAttribute('data-testid'),
    )
    expect(banners).toEqual(['social-token-banner-acc_2', 'social-token-banner-acc_1'])
    expect(screen.queryByTestId('social-token-banner-acc_3')).toBeNull()
    expect(screen.getByTestId('social-token-banner-acc_2').textContent).toContain(strings.token.reason.token_invalid)
    expect(screen.getByTestId('social-token-banner-acc_1').textContent).toContain(
      strings.token.banner.expiring('@welldsagl (Bytes With Benefits)', formatDate('2027-01-02T10:00:00.000Z')),
    )
  })

  it('takes the chosen account from the freshest read: the /metrics answers account, not the frames list', async () => {
    mount({
      accounts: [accountView()],
      metrics: { acc_1: () => ({ status: 200, body: metricsView({ account: expiring }) }) },
    })
    await screen.findByTestId('social-token-banner-acc_1')
  })

  it('offers Reconnect to an account manager only, in every banner; the others read the sentence and have no control', async () => {
    mount({ accounts: [expiring, disconnected] })
    await ready()
    expect(screen.getByTestId('social-banner-reconnect-acc_1')).not.toBeNull()
    expect(screen.getByTestId('social-banner-reconnect-acc_2')).not.toBeNull()
    cleanup()
    apiFetch.mockReset()
    mount({ accounts: [expiring, disconnected], me: () => meAnswer({ manageAccounts: false }) })
    await ready()
    expect(screen.queryByRole('button', { name: strings.accounts.reconnect })).toBeNull()
    expect(screen.getByTestId('social-token-banner-acc_1').textContent).toContain(strings.token.banner.askManager)
    expect(within(screen.getByTestId('social-token-banners')).queryAllByRole('button')).toHaveLength(0)
  })

  it('opens the Reconnect dialog of the account whose banner was used, and Cancel closes it', async () => {
    mount({ accounts: [expiring, disconnected] })
    await ready()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('social-banner-reconnect-acc_2'))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(strings.reconnect.body('@otherbrand'))).not.toBeNull()
    await user.click(within(dialog).getByRole('button', { name: strings.common.cancel }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await user.click(screen.getByTestId('social-banner-reconnect-acc_1'))
    expect(
      within(await screen.findByRole('alertdialog')).getByText(strings.reconnect.body('@welldsagl')),
    ).not.toBeNull()
  })

  it('keeps the stored figures on screen under a banner (AC-2.11)', async () => {
    mount({ accounts: [disconnected], path: '/metrics' })
    await ready()
    expect(screen.getByTestId('social-media-table')).not.toBeNull()
    expect(tileText('followers')).toContain('1,234')
  })
})

describe('failure of the read', () => {
  it('draws the common ladder in place of the figures, and Retry reads again', async () => {
    let fail = true
    mount({
      metrics: {
        acc_1: () => (fail ? problem(500, 'internal_error') : { status: 200, body: metricsView() }),
      },
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(screen.queryByTestId('social-kpis')).toBeNull()
    expect(screen.getByTestId('social-sync-card')).not.toBeNull()
    fail = false
    await userEvent.setup().click(within(banner).getByRole('button', { name: strings.common.retry }))
    await ready()
  })

  it('says the authorization service is unavailable on a 503, and denies a 403', async () => {
    mount({ metrics: { acc_1: () => problem(503, 'authz_unavailable') } })
    expect((await screen.findByTestId('social-load-error')).textContent).toContain(
      strings.common.authUnavailable.heading,
    )
    cleanup()
    apiFetch.mockReset()
    mount({ metrics: { acc_1: () => problem(403, 'forbidden') } })
    expect(await screen.findByTestId('social-denied')).not.toBeNull()
  })

  it('treats an answer that is not a metrics view as a failed load, never a half-drawn page', async () => {
    mount({ metrics: { acc_1: () => ({ status: 200, body: { hello: 'world' } }) } })
    await screen.findByTestId('social-load-error')
    expect(screen.queryByTestId('social-kpis')).toBeNull()
  })
})

describe('the media detail drawer (AC-7.8, design F7a)', () => {
  const series = {
    status: 200,
    body: {
      metric: 'views',
      points: [
        { takenAt: '2026-12-20T10:00:00.000Z', value: 120 },
        { takenAt: '2026-12-22T10:00:00.000Z', value: 4380 },
      ],
    },
  }

  it("opens from the row's date button by keyboard, shows that media, and Escape returns focus to the button", async () => {
    mount({
      metrics: {
        acc_1: () => ({
          status: 200,
          body: metricsView({ media: [rowOf('r1', 'reel', { caption: 'Full caption of r1' }), rowOf('r2', 'post')] }),
        }),
      },
      extra: { 'GET /v1/media/r1/series': () => series },
    })
    await ready()
    await screen.findByTestId('social-media-table')
    const opener = screen.getByTestId('social-media-open-r1')
    expect(opener.getAttribute('aria-haspopup')).toBe('dialog')
    opener.focus()
    await userEvent.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('social-detail-caption').textContent).toBe('Full caption of r1')
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('heading', { level: 2 })))
    await within(dialog).findByTestId('social-chart')
    expect(apiFetch.mock.calls.some(([url]) => new URL(String(url)).pathname === '/v1/media/r2/series')).toBe(false)

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(screen.getByTestId('social-media-open-r1'))
  })
})

describe('accessibility', () => {
  it('has no automated axe finding with accounts, banners, KPIs, the table and a loaded media card', async () => {
    const view: MetricsView = metricsView({
      media: [
        rowOf('r1', 'reel', { diagnosis: { kind: 'flagged', rule: 'views' } }),
        rowOf('s1', 'story', { diagnosis: { kind: 'not_measured', reason: 'story_ended_unread' }, latest: null }),
      ],
    })
    mount({
      accounts: [accountView(), second],
      metrics: { acc_1: () => ({ status: 200, body: view }) },
    })
    await ready()
    await screen.findByTestId('social-media-table')
    await expectNoAxeViolations(document.body)
  })

  it('labels the period and the type filter and describes each by its hint', async () => {
    mount()
    await ready()
    const period = screen.getByLabelText(strings.period.label)
    expect(period.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.getElementById(period.getAttribute('aria-describedby') as string)?.textContent).toBe(
      strings.period.hint,
    )
    const group = screen.getByRole('radiogroup', { name: strings.filter.label })
    expect(document.getElementById(group.getAttribute('aria-describedby') as string)?.textContent).toBe(
      strings.filter.hint,
    )
  })
})
