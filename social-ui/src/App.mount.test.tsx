/**
 * @vitest-environment jsdom
 *
 * App's mount discipline (QE pass 6, D30 audit): the accepted-survivor list claimed these lines were "unobservable under jsdom" and
 * "exercised by the e2e". The e2e runs a production build, where strict mode does not run an effect twice, so it could not show them.
 * They ARE observable here: the router is captured as it is created, and its history is looked at after a strict-mode mount and after
 * the unmount. Subject: `createOwnRouter` / `ownRouterMount` in App.tsx (the history's `subscribe` is made once per listener,
 * `destroy` clears the listeners and calls the history's own destroy).
 */
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { accountsAnswer, accountView, brandsAnswer, fakeApi, meAnswer, metricsView } from './test-support/fakeApi'

const { apiFetch, routers } = vi.hoisted(() => ({ apiFetch: vi.fn(), routers: [] as Array<{ history: { subscribers: Set<unknown> } }> }))
vi.mock('shell/session', () => ({
  apiFetch,
  getSocialApiBaseUrl: () => 'http://social-api.test',
  useSession: () => ({ data: { user: { id: 'u-ada' } } }),
}))
vi.mock('./router', async (importOriginal) => {
  const real = await importOriginal<typeof import('./router')>()
  return {
    ...real,
    createAppRouter: (...args: Parameters<typeof real.createAppRouter>) => {
      const router = real.createAppRouter(...args)
      routers.push(router as unknown as (typeof routers)[number])
      return router
    },
  }
})

import App from './App'

beforeEach(() => {
  window.scrollTo = () => undefined
  routers.length = 0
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

describe('App mount discipline', () => {
  it('strict mode mounts, unmounts and mounts again: the live router has exactly one subscriber, however often React subscribed it', async () => {
    window.history.pushState(null, '', '/social/metrics')
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
    await screen.findByTestId('social-metrics-page')
    expect(routers.length).toBeGreaterThanOrEqual(2) // strict mode made one router, destroyed it, and made the one on screen
    const live = routers[routers.length - 1]
    expect(live.history.subscribers.size).toBe(1)
    // the router strict mode threw away was destroyed with its listeners
    for (const gone of routers.slice(0, -1)) expect(gone.history.subscribers.size).toBe(0)
  })

  it('unmounting destroys the history: no listener is left on it and the browser history is given back unpatched', async () => {
    window.history.pushState(null, '', '/social/metrics')
    const nativePush = window.history.pushState
    const nativeReplace = window.history.replaceState
    const view = render(<App />)
    await screen.findByTestId('social-metrics-page')
    expect(routers).toHaveLength(1)
    expect(routers[0].history.subscribers.size).toBe(1)
    expect(window.history.pushState).not.toBe(nativePush) // the router patched it while mounted
    view.unmount()
    expect(routers[0].history.subscribers.size).toBe(0)
    expect(window.history.pushState).toBe(nativePush)
    expect(window.history.replaceState).toBe(nativeReplace)
  })
})
