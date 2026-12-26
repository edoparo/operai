import { Link } from '@tanstack/react-router'
import { StatePanel } from '@operai/ui'
import { strings } from '../strings'

/**
 * The router fallback: an unknown path under `/social` (design S6). Focus moves to its heading; the link goes to Metrics, the
 * tool's first page. Modelled on accounting-ui's `NotFoundPage`.
 */
export default function NotFoundPage() {
  return (
    <StatePanel
      role="alert"
      focusOnMount
      headingLevel={2}
      title={strings.common.notFound.heading}
      testId="social-not-found"
      headingTestId="social-not-found-heading"
      action={
        <Link to="/metrics" className="link">
          {strings.common.notFound.link}
        </Link>
      }
    >
      {strings.common.notFound.body}
    </StatePanel>
  )
}
