import { Button } from '@operai/ui'
import type { ButtonVariant } from '@operai/ui'

/** The id of the "not set up" banner that describes every disabled Connect and Reconnect (design F3a, AC-2.9). */
export const NOT_CONFIGURED_ID = 'social-not-configured'

/**
 * InstagramButton — a Connect or Reconnect control (design F3a). When the Meta app's credentials are not set up
 * (`/v1/me` `instagramConnect.configured === false`) it is `aria-disabled="true"`, still reachable by keyboard and described by
 * the "not set up" banner, and a press does nothing; the server answers 503 `oauth_not_configured` to a start anyway (AC-2.9).
 */
export default function InstagramButton({
  label,
  ariaLabel,
  variant = 'secondary',
  size,
  configured,
  onOpen,
  testId,
}: {
  label: string
  ariaLabel?: string
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  configured: boolean
  onOpen: () => void
  testId?: string
}) {
  return (
    <Button
      variant={variant}
      size={size}
      aria-label={ariaLabel}
      aria-disabled={configured ? undefined : true}
      aria-describedby={configured ? undefined : NOT_CONFIGURED_ID}
      onClick={configured ? onOpen : undefined}
      data-testid={testId}
    >
      {label}
    </Button>
  )
}
