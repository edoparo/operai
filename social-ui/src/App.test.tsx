/**
 * @vitest-environment jsdom
 *
 * App — the exposed `./App` (design F1): mounted at `/social` it loads the frame and redirects to Metrics; it ignores an
 * address that is not its own, so no request leaves for a path the shell has moved on from; a second mount starts from a
 * fresh router (the suite's per-mount router rule).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { accountsAnswer, accountView, brandsAnswer, fakeApi, meAnswer, metricsView } from './test-support/fakeApi'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({
  apiFetch,
  getSocialApiBaseUrl: () => 'http://social-api.test',
  useSession: () => ({ data: { user: { id: 'u-ada' } } }),
}))

import App from './App'

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => accountsAnswer(accountView()),
      'GET /v1/brands': () => brandsAnswer(),
      'GET /v1/accounts/acc_1/metrics': () => ({ status: 200, body: metricsView() }),
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('App', () => {
  it('mounts the tool at /social: the title, the two tabs, then Metrics', async () => {
    window.history.pushState(null, '', '/social')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Postforge' })).not.toBeNull()
    expect(await screen.findByTestId('social-metrics-page')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Metrics' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Accounts' })).not.toBeNull()
    expect(window.location.pathname).toBe('/social/metrics')
  })

  it('answers an unknown path under /social with the not-found view in the frame', async () => {
    window.history.pushState(null, '', '/social/nope')
    render(<App />)
    expect(await screen.findByTestId('social-not-found')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Postforge' })).not.toBeNull()
  })

  it('does not route an address that is not its own', async () => {
    window.history.pushState(null, '', '/social/metrics')
    render(<App />)
    await screen.findByTestId('social-kpis')
    apiFetch.mockClear()
    await act(async () => {
      window.history.pushState(null, '', '/projects/abc')
    })
    expect(screen.queryByTestId('social-not-found')).toBeNull()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('unmounts cleanly, and a second mount starts from a fresh router', async () => {
    window.history.pushState(null, '', '/social/metrics')
    const first = render(<App />)
    await screen.findByTestId('social-metrics-page')
    first.unmount()
    window.history.pushState(null, '', '/social/accounts')
    render(<App />)
    expect(await screen.findByTestId('social-accounts-page')).not.toBeNull()
  })

  it('answers the OAuth return with the code and the state it was opened on, although the router rewrites the address when it mounts, and leaves no query behind (AC-2.8)', async () => {
    const seen: string[] = []
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(accountView()),
        'GET /v1/brands': () => brandsAnswer(),
        'POST /v1/connections/complete': (_url, init) => {
          seen.push(String(init?.body), window.location.search)
          return { status: 200, body: { outcome: 'connected', brandKept: false, account: accountView() } }
        },
      }),
    )
    window.history.pushState(null, '', '/social/connect/instagram?code=app-code&state=app-state#_')
    render(<App />)
    await screen.findByTestId('social-accounts-page')
    expect(JSON.parse(seen[0])).toEqual({ state: 'app-state', code: 'app-code' })
    expect(seen[1]).toBe('')
    expect(window.location.pathname).toBe('/social/accounts')
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('')
  })
  it('keeps the OAuth return’s query for the page even when the address is rewritten before the page is drawn (AC-2.8)', async () => {
    let body = ''
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(accountView()),
        'GET /v1/brands': () => brandsAnswer(),
        'POST /v1/connections/complete': (_url, init) => {
          body = String(init?.body)
          return { status: 200, body: { outcome: 'connected', brandKept: false, account: accountView() } }
        },
      }),
    )
    window.history.pushState(null, '', '/social/connect/instagram?code=kept-code&state=kept-state#_')
    render(<App />)
    // What the router does to the address as it mounts: the page is drawn only after the frame has read /v1/me and the accounts.
    window.history.replaceState(null, '', '/social/connect/instagram')
    await screen.findByTestId('social-accounts-page')
    expect(JSON.parse(body)).toEqual({ state: 'kept-state', code: 'kept-code' })
  })
  it('follows the browser’s Back and Forward inside /social, an address of exactly /social included', async () => {
    window.history.pushState(null, '', '/social/accounts')
    render(<App />)
    await screen.findByTestId('social-accounts-page')
    await act(async () => {
      window.history.pushState(null, '', '/social/metrics')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await screen.findByTestId('social-metrics-page')).not.toBeNull()
    await act(async () => {
      window.history.pushState(null, '', '/social/accounts')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await screen.findByTestId('social-accounts-page')
    // The module's own root address redirects to Metrics, as at the first mount.
    await act(async () => {
      window.history.pushState(null, '', '/social')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await screen.findByTestId('social-metrics-page')).not.toBeNull()
    expect(window.location.pathname).toBe('/social/metrics')
  })
})
