/**
 * @vitest-environment jsdom
 *
 * ConnectInstagramDialog on its own (design F3, F3b; AC-1.2): the Metrics page (T16) opens it too, with the brands it has read, and
 * with no active brand it is a sentence and a link, never a submit.
 */
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { accountView, brandView, fakeApi, problem } from '../test-support/fakeApi'
import type { BrandView } from '../lib/types'
import { strings } from '../strings'
import { ConnectInstagramDialog, ReconnectDialog } from './ConnectDialogs'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))
vi.mock('../lib/navigate', () => ({ navigateTo: vi.fn() }))

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
})
afterEach(cleanup)

function renderDialog(brands: BrandView[], onCancel = vi.fn()) {
  const root = createRootRoute({
    component: () => (
      <ConnectInstagramDialog brands={brands} onCancel={onCancel} onStale={vi.fn()} onForbidden={vi.fn()} />
    ),
  })
  const accounts = createRoute({ getParentRoute: () => root, path: '/accounts', component: () => <p>accounts</p> })
  const router = createRouter({
    routeTree: root.addChildren([accounts]),
    history: createMemoryHistory({ initialEntries: ['/metrics'] }),
  })
  render(<RouterProvider router={router} />)
  return { onCancel }
}

describe('with no active brand (design F3b)', () => {
  it.each([
    ['no brand at all', [] as BrandView[]],
    ['only archived brands', [brandView({ id: 'bo', name: 'Old', archived: true })]],
  ])('%s: a sentence and a link to Accounts, no brand to choose, no way to start', async (_name, brands) => {
    const { onCancel } = renderDialog(brands)
    const dialog = await screen.findByRole('alertdialog', { name: strings.connect.title })
    expect(within(dialog).getByText(strings.connect.noBrand)).not.toBeNull()
    expect(within(dialog).getByRole('link', { name: strings.connect.noBrandLink }).getAttribute('href')).toBe(
      '/accounts',
    )
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: strings.connect.submit })).toBeNull()
    expect(document.querySelectorAll('form form')).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.understood }))
    expect(onCancel).toHaveBeenCalled()
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('the brand to connect under (design F3)', () => {
  const alpha = brandView({ id: 'b_alpha', name: 'Alpha' })
  const beta = brandView({ id: 'b_beta', name: 'Beta' })

  function Harness() {
    const [brands, setBrands] = useState<BrandView[]>([alpha, beta])
    return (
      <>
        <button
          type="button"
          data-testid="archive-beta"
          onClick={() => setBrands([alpha, { ...beta, archived: true }])}
        />
        <ConnectInstagramDialog brands={brands} onCancel={vi.fn()} onStale={vi.fn()} onForbidden={vi.fn()} />
      </>
    )
  }

  function renderHarness() {
    const root = createRootRoute({ component: Harness })
    const router = createRouter({
      routeTree: root.addChildren([]),
      history: createMemoryHistory({ initialEntries: ['/metrics'] }),
    })
    render(<RouterProvider router={router} />)
  }

  const sentBrand = () => JSON.parse(String((apiFetch.mock.calls[0][1] as RequestInit).body)) as { brandId: string }

  it('preselects the first brand offered and connects under the one chosen', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => problem(503, 'oauth_not_configured') }))
    renderHarness()
    const select = (await screen.findByTestId('social-connect-brand')) as HTMLSelectElement
    expect(select.value).toBe('b_alpha')
    await userEvent.selectOptions(select, 'b_beta')
    await userEvent.click(screen.getByRole('button', { name: strings.connect.submit }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    expect(sentBrand().brandId).toBe('b_beta')
  })

  it('falls back to the first brand offered when the one chosen is archived behind the dialog, and connects under that one', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => problem(503, 'oauth_not_configured') }))
    renderHarness()
    const select = (await screen.findByTestId('social-connect-brand')) as HTMLSelectElement
    await userEvent.selectOptions(select, 'b_beta')
    expect(select.value).toBe('b_beta')
    fireEvent.click(screen.getByTestId('archive-beta'))
    await waitFor(() => expect([...select.options].map((option) => option.value)).toEqual(['b_alpha']))
    expect(select.value).toBe('b_alpha')
    await userEvent.click(screen.getByRole('button', { name: strings.connect.submit }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    expect(sentBrand().brandId).toBe('b_alpha')
  })
})

describe('Reconnect (design F5; AC-2.3, AC-2.4)', () => {
  function renderReconnect() {
    const effects = { onStale: vi.fn(), onForbidden: vi.fn(), onCancel: vi.fn() }
    const root = createRootRoute({
      component: () => <ReconnectDialog account={accountView()} {...effects} />,
    })
    const router = createRouter({
      routeTree: root.addChildren([]),
      history: createMemoryHistory({ initialEntries: ['/accounts'] }),
    })
    render(<RouterProvider router={router} />)
    return effects
  }
  const confirm = async () => userEvent.click(await screen.findByRole('button', { name: strings.reconnect.confirm }))

  it('tells its page the account is gone, and only that, when the server says so', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => problem(404, 'account_not_found') }))
    const effects = renderReconnect()
    await confirm()
    expect((await screen.findByRole('alert')).textContent).toBe(strings.problem.account_not_found)
    expect(effects.onStale).toHaveBeenCalledTimes(1)
    expect(effects.onForbidden).not.toHaveBeenCalled()
  })

  it('tells its page the permission is gone, and only that, for a 403', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => problem(403, 'account_manage_required') }))
    const effects = renderReconnect()
    await confirm()
    expect((await screen.findByRole('alert')).textContent).toBe(strings.accounts.noPermission)
    expect(effects.onForbidden).toHaveBeenCalledTimes(1)
    expect(effects.onStale).not.toHaveBeenCalled()
  })
})
