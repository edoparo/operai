/**
 * @vitest-environment jsdom
 *
 * The page-state adapter (plan R-D17, operai-ui README § Adopting, point 5): `LoadState.tsx` binds `strings.common`, the
 * `social-*` test ids and `statusOf` / `errorMessage` to the library's four helpers and draws nothing of its own. These tests
 * prove the binding (the words and the ids), the ladder's three rungs through an `ApiError`, and axe on each state.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../lib/api'
import { expectNoAxeViolations } from '../test-support/axe'
import { strings } from '../strings'
import { LoadFailure, Loading, PermissionDenied, Saved } from './LoadState'

vi.mock('shell/session', () => ({ apiFetch: vi.fn(), getSocialApiBaseUrl: () => 'http://social-api.test' }))

afterEach(cleanup)

const problem = (status: number, code?: string, detail?: string) =>
  new ApiError({ status, title: 'Problem', code, detail })

describe('Loading', () => {
  it('announces the given label politely, with the social-loading test id and skeleton rows', async () => {
    const { container } = render(<Loading label={strings.nav.loading} />)
    expect(screen.getByRole('status').textContent).toBe(strings.nav.loading)
    expect(screen.getByTestId('social-loading')).not.toBeNull()
    await expectNoAxeViolations(container)
  })
})

describe('PermissionDenied', () => {
  it('is an alert with the catalog heading and body, the social-denied test ids, focus on its heading and no retry', async () => {
    const { container } = render(<PermissionDenied />)
    expect(screen.getByRole('alert')).not.toBeNull()
    expect(screen.getByTestId('social-denied')).not.toBeNull()
    const heading = screen.getByTestId('social-denied-heading')
    expect(heading.textContent).toBe(strings.common.denied.heading)
    expect(screen.getByText(strings.common.denied.body)).not.toBeNull()
    expect(document.activeElement).toBe(heading)
    expect(screen.queryByRole('button')).toBeNull()
    await expectNoAxeViolations(container)
  })
})

describe('LoadFailure — the one failure ladder (AC-8.9, AC-8.10)', () => {
  it('403: the PermissionDenied panel with the denied test ids, no retry', async () => {
    const onRetry = vi.fn()
    const { container } = render(<LoadFailure error={problem(403, 'forbidden')} onRetry={onRetry} />)
    expect(screen.getByTestId('social-denied-heading').textContent).toBe(strings.common.denied.heading)
    expect(screen.queryByRole('button', { name: strings.common.retry })).toBeNull()
    await expectNoAxeViolations(container)
  })

  it('503: the authorization-unavailable banner, never the Problem detail, with a Retry that retries', async () => {
    const onRetry = vi.fn()
    const { container } = render(
      <LoadFailure error={problem(503, 'authz_unavailable', 'auth is down at https://internal')} onRetry={onRetry} />,
    )
    const banner = screen.getByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.common.authUnavailable.heading)
    expect(banner.textContent).toContain(strings.common.authUnavailable.body)
    expect(container.textContent).not.toContain('internal')
    await userEvent.click(screen.getByTestId('social-load-error-retry'))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: strings.common.retry })).not.toBeNull()
    await expectNoAxeViolations(container)
  })

  it('any other failure: a warning banner titled by the catalog, with the card sentence, else the code sentence', async () => {
    const own = render(
      <LoadFailure
        error={problem(500, 'internal_error', 'stack trace')}
        onRetry={() => undefined}
        message="Could not load accounts."
      />,
    )
    const banner = screen.getByTestId('social-load-error')
    expect(banner.textContent).toContain(strings.common.loadErrorTitle)
    expect(banner.textContent).toContain('Could not load accounts.')
    expect(banner.textContent).not.toContain('stack trace')
    await expectNoAxeViolations(own.container)
    own.unmount()

    const byCode = render(
      <LoadFailure error={problem(404, 'not_found', 'acc_42 is not yours')} onRetry={() => undefined} />,
    )
    expect(screen.getByTestId('social-load-error').textContent).toContain(strings.problem['not_found'])
    expect(byCode.container.textContent).not.toContain('acc_42')
    byCode.unmount()

    const network = render(<LoadFailure error={new TypeError('Failed to fetch')} onRetry={() => undefined} />)
    expect(screen.getByText(strings.common.networkError)).not.toBeNull()
    expect(screen.getByRole('button', { name: strings.common.retry })).not.toBeNull()
    network.unmount()
  })
})

describe('Saved', () => {
  it('is the compact success confirmation with the catalog dismiss label and the social-saved test id', async () => {
    const onDismiss = vi.fn()
    const { container } = render(<Saved message="Brand created." onDismiss={onDismiss} />)
    expect(screen.getByTestId('social-saved').textContent).toContain('Brand created.')
    await userEvent.click(screen.getByRole('button', { name: strings.common.dismiss }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    await expectNoAxeViolations(container)
  })
})
