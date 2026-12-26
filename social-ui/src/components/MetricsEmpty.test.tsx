/**
 * @vitest-environment jsdom
 *
 * MetricsEmpty (design S3, F3a, F3b; AC-7.1, AC-2.9; specs/20261222-postforge QE pass at a0ae8038): the Metrics page with no account.
 * A manager gets Connect Instagram (and the "not set up" note when it is off), everyone else the explanation and no control; the
 * brands are read for a manager only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from './SocialShell'
import { clearFlash } from '../lib/flash'
import { createAppRouter } from '../router'
import { accountsAnswer, brandView, brandsAnswer, fakeApi, meAnswer, problem } from '../test-support/fakeApi'
import type { FakeAnswer } from '../test-support/fakeApi'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))
vi.mock('../lib/navigate', () => ({ navigateTo: vi.fn() }))

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
  clearFlash()
})
afterEach(cleanup)

const brandReads = () => apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/brands')

function mount(me: () => FakeAnswer, brands: () => FakeAnswer = () => brandsAnswer(brandView())) {
  apiFetch.mockImplementation(
    fakeApi({ 'GET /v1/me': me, 'GET /v1/accounts': () => accountsAnswer(), 'GET /v1/brands': brands }),
  )
  const router = createAppRouter(undefined, SocialShell)
  router.update({ history: createMemoryHistory({ initialEntries: ['/metrics'] }) })
  render(<RouterProvider router={router} />)
}

describe('a manager (AC-7.1)', () => {
  it('sees the manager sentence and a primary Connect Instagram, and no "not set up" note when Instagram is configured', async () => {
    mount(() => meAnswer())
    const panel = await screen.findByTestId('social-metrics-empty')
    expect(panel.textContent).toContain(strings.metrics.empty.manager)
    expect(panel.textContent).not.toContain(strings.metrics.empty.other)
    expect(screen.getByTestId('social-connect-instagram').getAttribute('aria-disabled')).toBeNull()
    expect(screen.queryByTestId('social-not-configured')).toBeNull()
  })

  it('opens the Connect dialog only after the brands were read, and a press re-reads nothing', async () => {
    mount(() => meAnswer())
    await screen.findByTestId('social-metrics-empty')
    await waitFor(() => expect(brandReads()).toHaveLength(1))
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    expect(await screen.findByRole('dialog')).not.toBeNull()
    expect(brandReads()).toHaveLength(1)
    // Brands that were read are no failure: no warning beside the dialog.
    expect(screen.queryByText(strings.metrics.brandsFailed)).toBeNull()
  })

  it('closes the dialog on Cancel and opens it again on the next press', async () => {
    mount(() => meAnswer())
    await screen.findByTestId('social-metrics-empty')
    await waitFor(() => expect(brandReads()).toHaveLength(1))
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.common.cancel }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    expect(await screen.findByRole('dialog')).not.toBeNull()
  })

  it('says the brand changed, and reads the brands and the accounts again, when the server refuses the start for an archived brand', async () => {
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(),
        'GET /v1/brands': () => brandsAnswer(brandView()),
        'POST /v1/connections': () => problem(422, 'brand_archived'),
      }),
    )
    const router = createAppRouter(undefined, SocialShell)
    router.update({ history: createMemoryHistory({ initialEntries: ['/metrics'] }) })
    render(<RouterProvider router={router} />)
    await screen.findByTestId('social-metrics-empty')
    await waitFor(() => expect(brandReads()).toHaveLength(1))
    const accountReads = () => apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts')
    expect(accountReads()).toHaveLength(1)
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.problem.brand_archived)
    await waitFor(() => expect(brandReads()).toHaveLength(2))
    await waitFor(() => expect(accountReads()).toHaveLength(2))
  })

  it('reads /v1/me again when the server answers the start with 403: the person’s grant went away', async () => {
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(),
        'GET /v1/brands': () => brandsAnswer(brandView()),
        'POST /v1/connections': () => problem(403, 'account_manage_required'),
      }),
    )
    const router = createAppRouter(undefined, SocialShell)
    router.update({ history: createMemoryHistory({ initialEntries: ['/metrics'] }) })
    render(<RouterProvider router={router} />)
    await screen.findByTestId('social-metrics-empty')
    const meReads = () => apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/me')
    expect(meReads()).toHaveLength(1)
    await waitFor(() => expect(brandReads()).toHaveLength(1))
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    await waitFor(() => expect(meReads()).toHaveLength(2))
  })

  it('says so, with Retry, when the brands cannot be read after a press, and offers no dialog', async () => {
    mount(
      () => meAnswer(),
      () => problem(500, 'internal_error'),
    )
    await screen.findByTestId('social-metrics-empty')
    await userEvent.click(screen.getByTestId('social-connect-instagram'))
    expect(await screen.findByText(strings.metrics.brandsFailed)).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: strings.common.retry }))
    await waitFor(() => expect(brandReads().length).toBeGreaterThanOrEqual(2))
  })

  it('shows no warning about the brands before a press, even when they cannot be read: the empty page is the empty page (AC-7.1)', async () => {
    mount(
      () => meAnswer(),
      () => problem(500, 'internal_error'),
    )
    await screen.findByTestId('social-metrics-empty')
    await waitFor(() => expect(brandReads()).toHaveLength(1))
    // Let the failed read settle, then look.
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.queryByText(strings.metrics.brandsFailed)).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('when Instagram is not set up: the note is shown, Connect is aria-disabled and described by it, and a press opens nothing', async () => {
    mount(() => meAnswer({ instagramConnect: { configured: false } }))
    const note = await screen.findByTestId('social-not-configured')
    expect(note.textContent).toContain(strings.accounts.notConfigured)
    expect(note.id).toBe('social-not-configured')
    // The note describes a state of the environment, not a message to be dismissed.
    expect(within(note).queryByRole('button')).toBeNull()
    const button = screen.getByTestId('social-connect-instagram')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.getAttribute('aria-describedby')).toBe(note.id)
    await userEvent.click(button)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('everyone else (AC-7.1, AC-8.5)', () => {
  it('reads the explanation, has no control, and never reads the brands or shows the not-set-up note', async () => {
    mount(() => meAnswer({ manageAccounts: false, instagramConnect: { configured: false } }))
    const panel = await screen.findByTestId('social-metrics-empty')
    expect(panel.textContent).toContain(strings.metrics.empty.other)
    expect(panel.textContent).not.toContain(strings.metrics.empty.manager)
    expect(screen.queryByTestId('social-connect-instagram')).toBeNull()
    expect(screen.queryByTestId('social-not-configured')).toBeNull()
    expect(brandReads()).toHaveLength(0)
    // Nothing is read for them, so nothing can have failed: no warning about the brands (AC-7.1 empty state).
    expect(screen.queryByText(strings.metrics.brandsFailed)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
