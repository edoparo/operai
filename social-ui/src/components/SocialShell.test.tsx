/**
 * @vitest-environment jsdom
 *
 * SocialShell — the frame (design S0, F1; AC-8.9, AC-8.10). It reads `GET /v1/me` and `GET /v1/accounts` once, shares them
 * through `useSocial`, and shows exactly one state at a time with the tool title on screen in every one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { createMemoryHistory } from '@tanstack/react-router'
import { useSocial } from '../hooks/useSocial'
import { accountsAnswer, accountView, fakeApi, meAnswer, problem } from '../test-support/fakeApi'
import type { FakeHandler } from '../test-support/fakeApi'
import { expectNoAxeViolations } from '../test-support/axe'
import { strings } from '../strings'
import SocialShell from './SocialShell'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
})
afterEach(cleanup)

/** The frame over a probe page that prints what the context holds and can ask for the accounts again. */
function Probe() {
  const { me, accounts, reloadAccounts } = useSocial()
  return (
    <section data-testid="probe">
      <p data-testid="probe-manage">{String(me.manageAccounts)}</p>
      <p data-testid="probe-configured">{String(me.instagramConnect.configured)}</p>
      <p data-testid="probe-usernames">{accounts.map((account) => account.username).join(',')}</p>
      <button type="button" onClick={reloadAccounts}>
        reload
      </button>
    </section>
  )
}

function renderFrame(routes: Record<string, FakeHandler>) {
  apiFetch.mockImplementation(fakeApi(routes))
  const rootRoute = createRootRoute({ component: SocialShell })
  const probeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/metrics', component: Probe })
  const router = createRouter({
    routeTree: rootRoute.addChildren([probeRoute]),
    history: createMemoryHistory({ initialEntries: ['/metrics'] }),
  })
  return render(<RouterProvider router={router} />)
}

const calls = (path: string) => apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === path).length

describe('loaded', () => {
  it('shows the title, both tabs and the page, shares me and accounts, and reads each once', async () => {
    const { container } = renderFrame({
      'GET /v1/me': () => meAnswer({ manageAccounts: false, instagramConnect: { configured: true } }),
      'GET /v1/accounts': () =>
        accountsAnswer(accountView({ id: 'a1', username: 'one' }), accountView({ id: 'a2', username: 'two' })),
    })
    expect(await screen.findByRole('heading', { level: 1, name: strings.appTitle })).not.toBeNull()
    await screen.findByTestId('probe')
    expect(screen.getByTestId('probe-manage').textContent).toBe('false')
    expect(screen.getByTestId('probe-configured').textContent).toBe('true')
    expect(screen.getByTestId('probe-usernames').textContent).toBe('one,two')
    const nav = screen.getByRole('navigation', { name: strings.nav.landmark })
    expect(within(nav).getByRole('link', { name: strings.nav.metrics })).not.toBeNull()
    expect(within(nav).getByRole('link', { name: strings.nav.accounts })).not.toBeNull()
    expect(calls('/v1/me')).toBe(1)
    expect(calls('/v1/accounts')).toBe(1)
    await expectNoAxeViolations(container)
  })

  it('shows the page with no account at all (an empty list is a state of the page, not of the frame)', async () => {
    renderFrame({ 'GET /v1/me': () => meAnswer(), 'GET /v1/accounts': () => accountsAnswer() })
    await screen.findByTestId('probe')
    expect(screen.getByTestId('probe-usernames').textContent).toBe('')
  })

  it('re-reads the accounts on demand, keeping the page and showing the new list', async () => {
    let list = [accountView({ username: 'before' })]
    renderFrame({ 'GET /v1/me': () => meAnswer(), 'GET /v1/accounts': () => accountsAnswer(...list) })
    await screen.findByTestId('probe')
    list = [accountView({ username: 'after' })]
    await userEvent.click(screen.getByRole('button', { name: 'reload' }))
    await waitFor(() => expect(screen.getByTestId('probe-usernames').textContent).toBe('after'))
    expect(calls('/v1/me')).toBe(1)
    expect(calls('/v1/accounts')).toBe(2)
  })
})

describe('loading', () => {
  it('keeps the title and the tabs on screen with a polite line and skeleton rows', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const { container } = renderFrame({
      'GET /v1/me': async () => {
        await gate
        return meAnswer()
      },
      'GET /v1/accounts': () => accountsAnswer(),
    })
    expect(await screen.findByRole('heading', { level: 1, name: strings.appTitle })).not.toBeNull()
    expect(screen.getByRole('status').textContent).toBe(strings.nav.loading)
    expect(screen.getByRole('link', { name: strings.nav.metrics })).not.toBeNull()
    expect(screen.queryByTestId('probe')).toBeNull()
    await expectNoAxeViolations(container)
    release()
    await screen.findByTestId('probe')
  })
})

describe('each read is waited for (design S0)', () => {
  it('keeps the loading state while the accounts are on their way, though /v1/me has answered, and never draws the page without them', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    renderFrame({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': async () => {
        await gate
        return accountsAnswer(accountView())
      },
    })
    await waitFor(() => expect(calls('/v1/me')).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.getByRole('status').textContent).toBe(strings.nav.loading)
    expect(screen.queryByTestId('probe')).toBeNull()
    release()
    expect((await screen.findByTestId('probe-usernames')).textContent).toBe('welldsagl')
  })
})

describe('the failure that is shown is the failed read’s own', () => {
  it('says the sentence of /v1/me’s failure when only /v1/me failed', async () => {
    renderFrame({
      'GET /v1/me': () => problem(500, 'internal_error'),
      'GET /v1/accounts': () => accountsAnswer(accountView()),
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.problem['internal_error'])
    expect(screen.queryByTestId('probe')).toBeNull()
  })

  it('says the sentence of the accounts’ failure when only they failed, a network failure included', async () => {
    renderFrame({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.common.networkError)
    expect(banner.textContent).not.toContain(strings.common.unknownError)
  })

  it('says /v1/me’s failure first when both failed', async () => {
    renderFrame({
      'GET /v1/me': () => problem(500, 'internal_error'),
      'GET /v1/accounts': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.problem['internal_error'])
    expect(banner.textContent).not.toContain(strings.common.networkError)
  })
})

describe('the tabs (design S0)', () => {
  it('marks the tab of the page you are on as current, whatever the address carries after the path', async () => {
    apiFetch.mockImplementation(fakeApi({ 'GET /v1/me': () => meAnswer(), 'GET /v1/accounts': () => accountsAnswer() }))
    const rootRoute = createRootRoute({ component: SocialShell })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({ getParentRoute: () => rootRoute, path: '/metrics', component: Probe }),
        createRoute({ getParentRoute: () => rootRoute, path: '/accounts', component: Probe }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/metrics?account=acc_1&period=90'] }),
    })
    render(<RouterProvider router={router} />)
    await screen.findByTestId('probe')
    expect(screen.getByRole('link', { name: strings.nav.metrics }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: strings.nav.accounts }).getAttribute('aria-current')).toBeNull()
    await router.navigate({ to: '/accounts', search: { x: 1 } as never })
    await waitFor(() =>
      expect(screen.getByRole('link', { name: strings.nav.accounts }).getAttribute('aria-current')).toBe('page'),
    )
    expect(screen.getByRole('link', { name: strings.nav.metrics }).getAttribute('aria-current')).toBeNull()
  })
})

describe('403 (AC-8.9, AC-8.10)', () => {
  it.each([
    ['GET /v1/me', 'GET /v1/accounts'],
    ['GET /v1/accounts', 'GET /v1/me'],
  ])('%s refused: PermissionDenied with focus, the tabs left out, no retry, no page', async (refused, other) => {
    const { container } = renderFrame({
      [refused]: () => problem(403, 'forbidden', {}, 'No social:access for u-ada'),
      [other]: () => (other === 'GET /v1/me' ? meAnswer() : accountsAnswer()),
    })
    const heading = await screen.findByTestId('social-denied-heading')
    expect(heading.textContent).toBe(strings.common.denied.heading)
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(screen.getByRole('heading', { level: 1, name: strings.appTitle })).not.toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByTestId('probe')).toBeNull()
    expect(screen.queryByRole('button', { name: strings.common.retry })).toBeNull()
    expect(container.textContent).not.toContain('u-ada')
    await expectNoAxeViolations(container)
  })

  it('a grant revoked while the page is open: the next read of the accounts answers 403 and the denied panel replaces the page', async () => {
    let revoked = false
    renderFrame({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => (revoked ? problem(403, 'forbidden') : accountsAnswer(accountView())),
    })
    await screen.findByTestId('probe')
    revoked = true
    await userEvent.click(screen.getByRole('button', { name: 'reload' }))
    expect(await screen.findByTestId('social-denied-heading')).not.toBeNull()
    expect(screen.queryByTestId('probe')).toBeNull()
  })
})

describe('503 authz_unavailable (AC-8.9)', () => {
  it('shows the authorization banner, never the page, and Retry reads both again and then shows the page', async () => {
    let up = false
    const { container } = renderFrame({
      'GET /v1/me': () => (up ? meAnswer() : problem(503, 'authz_unavailable', {}, 'auth at https://internal is down')),
      'GET /v1/accounts': () => (up ? accountsAnswer(accountView()) : problem(503, 'authz_unavailable')),
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.common.authUnavailable.heading)
    expect(banner.textContent).toContain(strings.common.authUnavailable.body)
    expect(container.textContent).not.toContain('internal')
    expect(screen.queryByTestId('probe')).toBeNull()
    expect(screen.queryByRole('navigation')).not.toBeNull()
    await expectNoAxeViolations(container)

    up = true
    await userEvent.click(screen.getByTestId('social-load-error-retry'))
    await screen.findByTestId('probe')
    expect(calls('/v1/me')).toBe(2)
    expect(calls('/v1/accounts')).toBe(2)
  })
})

describe('any other failure', () => {
  it('a 500 is a warning banner with the sentence of its code and Retry, never the server detail', async () => {
    renderFrame({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => problem(500, 'internal_error', {}, 'prisma: relation social_account missing'),
    })
    const banner = await screen.findByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.common.loadErrorTitle)
    expect(banner.textContent).toContain(strings.problem['internal_error'])
    expect(banner.textContent).not.toContain('prisma')
    expect(screen.getByRole('button', { name: strings.common.retry })).not.toBeNull()
  })

  it('a network failure says so, with Retry', async () => {
    apiFetch.mockImplementation(async () => {
      throw new TypeError('Failed to fetch')
    })
    const rootRoute = createRootRoute({ component: SocialShell })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({ getParentRoute: () => rootRoute, path: '/metrics', component: Probe }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/metrics'] }),
    })
    render(<RouterProvider router={router} />)
    expect((await screen.findByTestId('social-load-error')).textContent).toContain(strings.common.networkError)
  })

  it('an unreadable /v1/me fails closed: the page loads with no manage right and Instagram not set up', async () => {
    renderFrame({
      'GET /v1/me': () => ({ status: 200, body: { manageAccounts: 'yes' } }),
      'GET /v1/accounts': () => accountsAnswer(),
    })
    await screen.findByTestId('probe')
    expect(screen.getByTestId('probe-manage').textContent).toBe('false')
    expect(screen.getByTestId('probe-configured').textContent).toBe('false')
  })
})
