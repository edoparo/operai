/**
 * @vitest-environment jsdom
 *
 * The router (design § Flows: `/` → `/metrics`, `/accounts`, anything else the not-found panel, S6). The frame is swapped
 * for a bare `Outlet` so these tests read no API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { Outlet, RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { createAppRouter, validateMetricsSearch } from './router'
import { SocialContext } from './hooks/useSocial'
import { accountView, brandsAnswer, fakeApi, meAnswer, metricsView } from './test-support/fakeApi'
import { expectNoAxeViolations } from './test-support/axe'
import { strings } from './strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

/** The frame's stand-in: the pages need the shared context the real frame provides (it is tested on its own). */
function Frame() {
  const value = {
    me: { manageAccounts: false, instagramConnect: { configured: true } },
    accounts: [accountView(), accountView({ id: 'acc_2', username: 'other' })],
    reloadAccounts: () => undefined,
    reloadMe: () => undefined,
  }
  return (
    <SocialContext.Provider value={value}>
      <Outlet />
    </SocialContext.Provider>
  )
}

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/brands': () => brandsAnswer(),
      'GET /v1/accounts/acc_1/metrics': () => ({ status: 200, body: metricsView() }),
      'GET /v1/accounts/acc_2/metrics': () => ({
        status: 200,
        body: metricsView({ account: accountView({ id: 'acc_2' }) }),
      }),
    }),
  )
})
afterEach(cleanup)

function mountAt(path: string) {
  const router = createAppRouter(undefined, Frame)
  router.update({ history: createMemoryHistory({ initialEntries: [path] }) })
  render(<RouterProvider router={router} />)
  return router
}

describe('routes', () => {
  it('redirects / to /metrics, keeping a chosen account and replacing the history entry', async () => {
    const router = mountAt('/?account=acc_2')
    await screen.findByTestId('social-metrics-page')
    expect(router.state.location.pathname).toBe('/metrics')
    expect(router.state.location.search).toEqual({ account: 'acc_2' })
    expect(router.history.length).toBe(1)
  })

  it('a later visit to / is replaced by the redirect, not stacked on it, so Back never lands on a redirect', async () => {
    const router = mountAt('/accounts')
    await screen.findByTestId('social-accounts-page')
    await router.navigate({ to: '/' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/metrics'))
    // /accounts, then ONE entry for /metrics: the entry for / was replaced by the redirect, so Back returns to /accounts.
    expect(router.history.length).toBe(2)
    router.history.back()
    await waitFor(() => expect(router.state.location.pathname).toBe('/accounts'))
  })

  it('keeps NO search on the return route: a link built from it carries neither the code nor the state (AC-2.8, design F4)', async () => {
    const router = mountAt('/connect/instagram?code=SECRET&state=STATE')
    await waitFor(() => expect(router.state.matches.at(-1)?.routeId).toBe('/connect/instagram'))
    expect(router.buildLocation({ to: '/accounts' }).search).toEqual({})
    expect(router.buildLocation({ to: '.' }).search).toEqual({})
  })

  it('keeps the period on the redirect too', async () => {
    const router = mountAt('/?account=acc_2&period=90')
    await screen.findByTestId('social-metrics-page')
    expect(router.state.location.search).toEqual({ account: 'acc_2', period: 90 })
  })

  it('serves Metrics and Accounts', async () => {
    mountAt('/metrics')
    expect(await screen.findByTestId('social-metrics-page')).not.toBeNull()
    cleanup()
    mountAt('/accounts')
    expect(await screen.findByTestId('social-accounts-page')).not.toBeNull()
  })

  it.each(['/nope', '/metrics/extra', '/connect/instagram/x', '/accounts/a1'])(
    'answers %s with the not-found panel: an alert, focus on its heading, a link to Metrics',
    async (path) => {
      mountAt(path)
      const heading = await screen.findByTestId('social-not-found-heading')
      expect(heading.textContent).toBe(strings.common.notFound.heading)
      await waitFor(() => expect(document.activeElement).toBe(heading))
      expect(screen.getByRole('alert')).not.toBeNull()
      const link = screen.getByRole('link', { name: strings.common.notFound.link })
      expect(link.getAttribute('href')).toBe('/metrics')
    },
  )

  it('the not-found panel is accessible', async () => {
    mountAt('/nope')
    await screen.findByTestId('social-not-found')
    await expectNoAxeViolations(document.body)
  })
})

describe('validateMetricsSearch', () => {
  it('keeps a non-empty account string and drops anything else', () => {
    expect(validateMetricsSearch({ account: 'acc_1' })).toEqual({ account: 'acc_1' })
    expect(validateMetricsSearch({ account: '' })).toEqual({ account: undefined })
    expect(validateMetricsSearch({ account: 7 })).toEqual({ account: undefined })
    expect(validateMetricsSearch({ account: ['a', 'b'] })).toEqual({ account: undefined })
    expect(validateMetricsSearch({})).toEqual({ account: undefined })
  })

  it('keeps the period as the router parsed it, so the page can tell that an address was wrong (design F7c)', () => {
    expect(validateMetricsSearch({ period: 90 })).toEqual({ account: undefined, period: 90 })
    expect(validateMetricsSearch({ period: '060' }).period).toBe('060')
    expect(validateMetricsSearch({ period: [30, 90] }).period).toEqual([30, 90])
    expect(validateMetricsSearch({}).period).toBeUndefined()
  })
})
