/**
 * @vitest-environment jsdom
 *
 * Tests for the `/social/$` tool route (specs/20261222-postforge, T18, AC-8.3, AC-6.4): Postforge appears in the suite only for a
 * caller whose `apps` include `social` (`social:access`), the same gate the other tools sit behind, and the OAuth return
 * `/social/connect/instagram?code=…&state=…` is served by the same splat (ADR 20261222-a-third-party-account-is-connected-…).
 *
 * Mirrors router.accounting.test.tsx: real RouterProvider, `window.history` navigation, federated remotes mocked via
 * `vi.mock`, `./router` re-imported fresh per test.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { RouterProvider } from '@tanstack/react-router'

const { getSession, usePermissions, ensurePermissions, revalidatePermissions, apiFetch } = vi.hoisted(() => ({
  getSession: vi.fn(),
  usePermissions: vi.fn(),
  ensurePermissions: vi.fn(),
  revalidatePermissions: vi.fn(),
  apiFetch: vi.fn(),
}))

vi.mock('./lib/session', () => ({
  getSession,
  useSession: vi.fn(() => ({
    data: { user: { id: 'u1', email: 'consultant@welld.ch', name: 'Consultant' } },
  })),
  signOut: vi.fn(),
  usePermissions,
  ensurePermissions,
  revalidatePermissions,
  getCachedSession: vi.fn(() => null),
  getCachedPermissions: vi.fn(() => null),
  apiFetch,
  onSignOut: vi.fn(),
  getAuthBaseUrl: vi.fn(() => 'http://auth.test'),
}))

vi.mock('estimai/App', () => ({ default: () => <div data-testid="estimai-app">EstimAI mounted</div> }))
vi.mock('refund/App', () => ({ default: () => <div data-testid="refund-app">Refund mounted</div> }))
vi.mock('admin/App', () => ({ default: () => <div data-testid="admin-app">Admin mounted</div> }))
vi.mock('notify/App', () => ({ default: () => <div data-testid="notify-app">Notify mounted</div> }))
vi.mock('inventory/App', () => ({ default: () => <div data-testid="inventory-app">Inventory mounted</div> }))
vi.mock('crm/App', () => ({ default: () => <div data-testid="crm-app">CRM mounted</div> }))
vi.mock('projects/App', () => ({ default: () => <div data-testid="projects-app">Projects mounted</div> }))
vi.mock('letterheads/App', () => ({
  default: () => <div data-testid="letterheads-app">Letterheads mounted</div>,
}))
vi.mock('accounting/App', () => ({
  default: () => <div data-testid="accounting-app">Accounting mounted</div>,
}))
vi.mock('social/App', () => ({
  default: () => <div data-testid="social-app">Postforge mounted</div>,
}))

const permissionsWith = (apps: string[]) => ({
  epoch: 0,
  apps,
  roles: [],
  departments: [],
  permissions: [],
})

function grantApps(apps: string[]) {
  usePermissions.mockReturnValue(permissionsWith(apps))
  ensurePermissions.mockResolvedValue(permissionsWith(apps))
  revalidatePermissions.mockResolvedValue(permissionsWith(apps))
}

async function renderShellAt(path: string) {
  window.history.pushState(null, '', path)
  const mod = await import('./router?t=' + Date.now())
  const utils = render(<RouterProvider router={mod.router} />)
  return { router: mod.router, ...utils }
}

beforeEach(() => {
  vi.stubEnv('VITE_AUTH_URL', 'http://auth.test')
  getSession.mockResolvedValue({
    data: { user: { id: 'u1', email: 'consultant@welld.ch', name: 'Consultant' }, session: {} },
  })
  apiFetch.mockResolvedValue({ ok: true, json: async () => ({}) })
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetModules()
  window.history.pushState(null, '', '/')
  localStorage.clear()
})

describe('/social/$ — the access-gated tool route (AC-8.3)', () => {
  it('mounts social/App for a caller whose apps include social, and records it as the last tool', async () => {
    grantApps(['social'])

    const { router } = await renderShellAt('/social')

    expect(await screen.findByTestId('social-app')).not.toBeNull()
    expect(router.state.location.pathname).toBe('/social')
    expect(localStorage.getItem('operai_last_tool')).toBe('social')
  })

  it('mounts social/App on the OAuth return and keeps the query for the remote to complete the connection (AC-2.2)', async () => {
    grantApps(['social'])

    const { router } = await renderShellAt('/social/connect/instagram?code=abc&state=xyz')

    expect(await screen.findByTestId('social-app')).not.toBeNull()
    expect(router.state.location.pathname).toBe('/social/connect/instagram')
    expect(window.location.search).toBe('?code=abc&state=xyz')
  })

  it('refuses a caller with NO grants at the route: /no-access, nothing mounted, no Postforge link, no last tool', async () => {
    grantApps([])

    const { router } = await renderShellAt('/social')

    expect(await screen.findByRole('heading', { name: 'No apps available yet' })).not.toBeNull()
    expect(router.state.location.pathname).toBe('/no-access')
    expect(screen.queryByTestId('social-app')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Postforge' })).toBeNull()
    expect(localStorage.getItem('operai_last_tool')).toBeNull()
  })

  it('does not mount the remote on the OAuth return for a caller without social: sent to the tool they hold', async () => {
    grantApps(['crm'])

    const { router } = await renderShellAt('/social/connect/instagram?code=abc&state=xyz')

    expect(await screen.findByTestId('crm-app')).not.toBeNull()
    expect(router.state.location.pathname).toBe('/crm')
    expect(screen.queryByTestId('social-app')).toBeNull()
  })

  it('does not let admin or accounting stand in for social', async () => {
    grantApps(['admin', 'accounting'])

    await renderShellAt('/social')

    expect(await screen.findByTestId('admin-app')).not.toBeNull()
    expect(screen.queryByTestId('social-app')).toBeNull()
  })

  it('shows the Postforge sidebar link only to a caller whose apps include it', async () => {
    grantApps(['estimai', 'social'])
    await renderShellAt('/estimai')
    await screen.findByTestId('estimai-app')
    expect(screen.getByRole('link', { name: 'Postforge' }).getAttribute('href')).toBe('/social')
    cleanup()
    vi.resetModules()

    grantApps(['estimai'])
    await renderShellAt('/estimai')
    await screen.findByTestId('estimai-app')
    expect(screen.queryByRole('link', { name: 'Postforge' })).toBeNull()
  })
})
