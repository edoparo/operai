import type { ReactElement, ReactNode } from 'react'
import { Banner } from './Banner'
import { SkeletonRows } from './Skeleton'
import { StatePanel } from './StatePanel'
import { VisuallyHidden } from './VisuallyHidden'

/*
 * The four page helpers every tool repeats (specs/20261222-postforge D17): the loading state, the 403 state, the
 * failed-load ladder and the self-dismissing confirmation. They take every string and test id as a prop and know no
 * app's `ApiError`: an app keeps a thin adapter that binds its copy, its `data-testid` prefix and its own
 * `statusOf(error)` / `errorMessage(error)`.
 */

export type LoadingProps = {
  /** The polite status line a screen reader hears ("Loading accounts…"). */
  label: string
  /** Skeleton rows drawn, default 3. */
  rows?: number
  testId?: string
}

/** The loading state: a polite live line plus skeleton rows. */
export function Loading({ label, rows = 3, testId }: LoadingProps): ReactElement {
  return (
    <div data-testid={testId}>
      <VisuallyHidden live role="status">
        {label}
      </VisuallyHidden>
      <SkeletonRows rows={rows} actions={2} />
    </div>
  )
}

export type PermissionDeniedProps = {
  title: string
  children: ReactNode
  testId?: string
  headingTestId?: string
}

/** The 403 state: replaces the page, takes focus on its heading, offers no retry (a denial is not transient). */
export function PermissionDenied({ title, children, testId, headingTestId }: PermissionDeniedProps): ReactElement {
  return (
    <StatePanel
      role="alert"
      focusOnMount
      headingLevel={2}
      title={title}
      testId={testId}
      headingTestId={headingTestId}
    >
      {children}
    </StatePanel>
  )
}

export interface LoadFailureCopy {
  /** The third rung's banner title ("Could not load"). */
  title: string
  authUnavailableTitle: string
  authUnavailableBody: string
  retry: string
  permissionDenied: { title: string; body: string }
}

export type LoadFailureProps = {
  /** The app's HTTP status of the failure, `null` when there is none: 403 → PermissionDenied; 503 → the authorization banner; else `message`. */
  status: number | null
  /** The sentence for any other failure: the card's own, else the app's error text. */
  message: string
  onRetry: () => void
  copy: LoadFailureCopy
  testId?: string
  retryTestId?: string
  deniedTestId?: string
  deniedHeadingTestId?: string
}

/**
 * The failed-load ladder, one for the whole app: 403 → `PermissionDenied` (alert, focus, no Retry); 503 → the
 * "authorization service unavailable" warning banner with Retry (ADR 20260716-refund-api-authorization-enforcing-resource-server);
 * anything else → a warning banner with Retry carrying `message`. Never a `StatePanel` for a failed load.
 */
export function LoadFailure({
  status,
  message,
  onRetry,
  copy,
  testId,
  retryTestId,
  deniedTestId,
  deniedHeadingTestId,
}: LoadFailureProps): ReactElement {
  if (status === 403) {
    return (
      <PermissionDenied title={copy.permissionDenied.title} testId={deniedTestId} headingTestId={deniedHeadingTestId}>
        {copy.permissionDenied.body}
      </PermissionDenied>
    )
  }
  const auth = status === 503
  return (
    <Banner
      tone="warning"
      data-testid={testId}
      title={auth ? copy.authUnavailableTitle : copy.title}
      onRetry={onRetry}
      retryLabel={copy.retry}
      retryTestId={retryTestId}
    >
      {auth ? copy.authUnavailableBody : message}
    </Banner>
  )
}

export type SavedProps = {
  message: string
  onDismiss: () => void
  /** Accessible name of the × button. */
  dismissLabel: string
  testId?: string
}

/** The compact, auto-dismissing confirmation of the person's own action (`CONFIRMATION_DISMISS_MS`). */
export function Saved({ message, onDismiss, dismissLabel, testId }: SavedProps): ReactElement {
  return (
    <Banner tone="success" compact autoDismiss onDismiss={onDismiss} dismissLabel={dismissLabel} data-testid={testId}>
      {message}
    </Banner>
  )
}
