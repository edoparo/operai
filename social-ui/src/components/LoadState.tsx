import {
  LoadFailure as LibraryLoadFailure,
  Loading as LibraryLoading,
  PermissionDenied as LibraryPermissionDenied,
  Saved as LibrarySaved,
} from '@operai/ui'
import type { LoadFailureCopy } from '@operai/ui'
import { errorMessage, statusOf } from '../lib/errors'
import { strings } from '../strings'

/**
 * The four page states of the suite, bound to social-ui (specs/20261222-postforge plan R-D17; operai-ui README § Adopting,
 * point 5). The helpers themselves live in `@operai/ui` and take every string and test id as a prop; this file only binds
 * `strings.common`, the `social-*` test ids and `statusOf` / `errorMessage`. It holds no markup of its own, so it is an
 * adapter and not a copy.
 */

const failureCopy: LoadFailureCopy = {
  title: strings.common.loadErrorTitle,
  authUnavailableTitle: strings.common.authUnavailable.heading,
  authUnavailableBody: strings.common.authUnavailable.body,
  retry: strings.common.retry,
  permissionDenied: { title: strings.common.denied.heading, body: strings.common.denied.body },
}

/** The loading state: a polite live line plus skeleton rows. */
export function Loading({ label, rows }: { label: string; rows?: number }) {
  return <LibraryLoading label={label} rows={rows} testId="social-loading" />
}

/** The 403 state: replaces the page, takes focus on its heading, offers no retry (not transient). */
export function PermissionDenied() {
  return (
    <LibraryPermissionDenied
      title={strings.common.denied.heading}
      testId="social-denied"
      headingTestId="social-denied-heading"
    >
      {strings.common.denied.body}
    </LibraryPermissionDenied>
  )
}

/**
 * The failed-load ladder, the one of the app: 403 → `PermissionDenied`; 503 → the "authorization service unavailable" warning
 * banner with Retry (AC-8.9: the authorization service not answering is a refusal, never a page); anything else → a warning
 * banner with Retry carrying `message` (the card's own sentence), else the sentence of the Problem `code`. A Problem `detail`
 * is never shown (AC-8.10).
 */
export function LoadFailure({
  error,
  onRetry,
  message,
}: {
  error: unknown
  onRetry: () => void
  /** The card's own sentence for "could not load X", used for the third rung. */
  message?: string
}) {
  return (
    <LibraryLoadFailure
      status={statusOf(error)}
      message={message ?? errorMessage(error)}
      onRetry={onRetry}
      copy={failureCopy}
      testId="social-load-error"
      retryTestId="social-load-error-retry"
      deniedTestId="social-denied"
      deniedHeadingTestId="social-denied-heading"
    />
  )
}

/** The compact, auto-dismissing confirmation of the person's own action. */
export function Saved({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <LibrarySaved message={message} onDismiss={onDismiss} dismissLabel={strings.common.dismiss} testId="social-saved" />
  )
}
