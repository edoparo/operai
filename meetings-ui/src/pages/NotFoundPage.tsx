import { Link } from '@tanstack/react-router'
import { StatePanel } from '@operai/ui'
import { strings } from '../strings'

/** The router fallback (S10): an unknown path under `/meetings`; the list is the router's `/`. */
export default function NotFoundPage() {
  return (
    <StatePanel
      role="alert"
      focusOnMount
      headingLevel={2}
      title={strings.nav.notFound.heading}
      testId="meetings-not-found"
      action={
        <Link to="/" className="link">
          {strings.nav.notFound.back}
        </Link>
      }
    >
      {strings.nav.notFound.body}
    </StatePanel>
  )
}
