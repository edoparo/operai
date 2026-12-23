/** The router's own views: the frame, and what stands in it while a page is loading, has failed or does not exist. */
import { Banner, SkeletonRows, StatePanel, VisuallyHidden, buttonClassName } from '@operai/ui'
import { Link, Outlet, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { useStrings } from '../lib/localeContext'
import { PortalFrame } from './PortalFrame'
import { Screen } from './Screen'

export function StartingView() {
  const t = useStrings().states
  return (
    <Screen>
      <VisuallyHidden live>{t.loading}</VisuallyHidden>
      <SkeletonRows actions={0} />
    </Screen>
  )
}

/**
 * A page that could not be shown. It says nothing of the error, and it never leads to sign-in, which would read as
 * being signed out.
 */
export function FailedView({ reset }: ErrorComponentProps) {
  const router = useRouter()
  const t = useStrings().states
  return (
    <Screen>
      <Banner
        tone="warning"
        retryLabel={t.retry}
        onRetry={() => {
          reset()
          void router.invalidate()
        }}
      >
        {t.loadFailed}
      </Banner>
    </Screen>
  )
}

export function NotFoundView() {
  const t = useStrings().states
  return (
    <Screen>
      <StatePanel
        title={t.notFound}
        headingLevel={1}
        focusOnMount
        action={
          <Link to="/" className={buttonClassName({ variant: 'secondary' })}>
            {t.goToDesks}
          </Link>
        }
      />
    </Screen>
  )
}

export function RootView() {
  return (
    <PortalFrame>
      <Outlet />
    </PortalFrame>
  )
}

/** The root's pending and error views REPLACE the root component, so they bring the frame with them. */
export function RootStartingView() {
  return (
    <PortalFrame>
      <StartingView />
    </PortalFrame>
  )
}

export function RootFailedView(props: ErrorComponentProps) {
  return (
    <PortalFrame>
      <FailedView {...props} />
    </PortalFrame>
  )
}
