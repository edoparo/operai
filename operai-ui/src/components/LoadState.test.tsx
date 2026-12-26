import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CONFIRMATION_DISMISS_MS } from './Banner'
import { Loading, LoadFailure, PermissionDenied, Saved } from './LoadState'
import type { LoadFailureCopy } from './LoadState'

// Sentinel copy: every word the DOM shows must come from here (the library holds no string of its own).
const copy: LoadFailureCopy = {
  title: 'T-LOADFAIL',
  authUnavailableTitle: 'T-AUTHDOWN',
  authUnavailableBody: 'B-AUTHDOWN',
  retry: 'L-RETRY',
  permissionDenied: { title: 'T-DENIED', body: 'B-DENIED' },
}

afterEach(cleanup)

describe('Loading', () => {
  it('renders a polite status line with its label and skeleton rows', () => {
    render(<Loading label="L-LOADING" testId="loading" />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('L-LOADING')
    expect(screen.getByTestId('loading')).toContainElement(status)
    expect(document.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0)
    expect(screen.getByTestId('loading').textContent).toBe('L-LOADING')
  })

  it('draws the number of rows asked for', () => {
    const { container: three } = render(<Loading label="x" />)
    const defaults = three.querySelectorAll('.skeleton').length
    cleanup()
    const { container: one } = render(<Loading label="x" rows={1} />)
    expect(one.querySelectorAll('.skeleton').length).toBeLessThan(defaults)
  })
})

describe('PermissionDenied', () => {
  it('is an alert whose heading takes focus, with no Retry', () => {
    render(
      <PermissionDenied title="T-DENIED" testId="denied" headingTestId="denied-h">
        B-DENIED
      </PermissionDenied>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('B-DENIED')
    const heading = screen.getByRole('heading', { level: 2, name: 'T-DENIED' })
    expect(heading).toHaveFocus()
    expect(screen.getByTestId('denied-h')).toBe(heading)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('LoadFailure', () => {
  it('403 shows PermissionDenied: alert, heading focused, no Retry', () => {
    const onRetry = vi.fn()
    render(<LoadFailure status={403} message="M-OTHER" onRetry={onRetry} copy={copy} deniedTestId="d" deniedHeadingTestId="dh" />)
    expect(screen.getByRole('alert')).toHaveTextContent('B-DENIED')
    expect(screen.getByRole('heading', { name: 'T-DENIED' })).toHaveFocus()
    expect(screen.getByTestId('d')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByText('M-OTHER')).toBeNull()
  })

  it('503 shows the authorization banner with Retry, not the message', () => {
    render(<LoadFailure status={503} message="M-OTHER" onRetry={vi.fn()} copy={copy} />)
    const banner = screen.getByRole('alert')
    expect(banner).toHaveTextContent('T-AUTHDOWN')
    expect(banner).toHaveTextContent('B-AUTHDOWN')
    expect(banner).not.toHaveTextContent('M-OTHER')
    expect(banner).not.toHaveTextContent('T-LOADFAIL')
    expect(screen.getByRole('button', { name: 'L-RETRY' })).toBeInTheDocument()
  })

  it.each([500, 404, null])('status %s shows the message under the title with Retry', (status) => {
    render(<LoadFailure status={status} message="M-OTHER" onRetry={vi.fn()} copy={copy} testId="fail" retryTestId="retry" />)
    const banner = screen.getByTestId('fail')
    expect(banner).toHaveAttribute('role', 'alert')
    expect(banner).toHaveTextContent('T-LOADFAIL')
    expect(banner).toHaveTextContent('M-OTHER')
    expect(banner).not.toHaveTextContent('T-AUTHDOWN')
    expect(screen.getByTestId('retry')).toHaveTextContent('L-RETRY')
  })

  it('Retry calls onRetry once', () => {
    const onRetry = vi.fn()
    render(<LoadFailure status={null} message="M" onRetry={onRetry} copy={copy} />)
    fireEvent.click(screen.getByRole('button', { name: 'L-RETRY' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('renders no text that did not come from a prop', () => {
    render(<LoadFailure status={503} message="M" onRetry={vi.fn()} copy={copy} />)
    expect(screen.getByRole('alert').textContent).toBe('T-AUTHDOWNB-AUTHDOWNL-RETRY')
  })
})

describe('Saved', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('is a polite status with its message and dismisses itself after CONFIRMATION_DISMISS_MS', () => {
    const onDismiss = vi.fn()
    render(<Saved message="M-SAVED" onDismiss={onDismiss} dismissLabel="L-DISMISS" testId="saved" />)
    expect(screen.getByRole('status')).toHaveTextContent('M-SAVED')
    expect(screen.getByTestId('saved')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(CONFIRMATION_DISMISS_MS - 1)
    })
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('dismisses by its button, named by dismissLabel', () => {
    const onDismiss = vi.fn()
    render(<Saved message="M-SAVED" onDismiss={onDismiss} dismissLabel="L-DISMISS" />)
    fireEvent.click(screen.getByRole('button', { name: 'L-DISMISS' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
