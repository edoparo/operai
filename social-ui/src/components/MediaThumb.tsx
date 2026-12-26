import { useEffect, useRef, useState } from 'react'
import { Icon } from '@operai/ui'
import { getThumbnailLink } from '../lib/mediaApi'
import type { ThumbnailLink } from '../lib/mediaApi'

/** The two sizes: the table's 48 px and the drawer's 96 px. Complete class strings, so the sheet generates each. */
const SIZE = {
  sm: { px: 48, box: 'h-12 w-12' },
  lg: { px: 96, box: 'h-24 w-24' },
} as const

type Shown = { kind: 'image'; url: string } | { kind: 'reading' } | { kind: 'placeholder' }

/**
 * MediaThumb — a media's thumbnail (design F10; AC-6.2, AC-6.4, AC-6.5). The `src` is only ever a presigned bucket link the API
 * sent (`thumbnail.url`, or the answer of `GET /v1/media/{id}/thumbnail`): social-ui never holds, builds or requests an Instagram or
 * Facebook address. No link is the neutral placeholder from the start (AC-6.2).
 *
 * A link lives 15 minutes. When an image fails to load (which is how an expired link shows itself: `loading="lazy"` makes the load,
 * and so the failure, happen exactly when a picture is on screen, so the re-reads are as many as the pictures wanted) the API is
 * asked ONCE for a new link; the placeholder shows while it is read. A second failure, an answer that says there is no thumbnail
 * (`thumbnail_not_stored`), or any failed read leaves the placeholder for the rest of the mount: never a loop.
 *
 * The parent keys the component by the link it was given, so a new answer starts it afresh. The picture is decoration: the caption
 * cell beside it carries the meaning, so `alt` is empty.
 */
export default function MediaThumb({
  mediaId,
  link,
  size = 'sm',
}: {
  mediaId: string
  link: ThumbnailLink | null
  size?: keyof typeof SIZE
}) {
  const [shown, setShown] = useState<Shown>(link === null ? { kind: 'placeholder' } : { kind: 'image', url: link.url })
  const asked = useRef(false)
  const controller = useRef<AbortController | null>(null)

  // Unmounting abandons a read in flight; its answer never reaches state.
  useEffect(() => () => controller.current?.abort(), [])

  const onError = () => {
    if (asked.current) {
      setShown({ kind: 'placeholder' })
      return
    }
    asked.current = true
    setShown({ kind: 'reading' })
    controller.current = new AbortController()
    const { signal } = controller.current
    getThumbnailLink(mediaId, { signal })
      .then((fresh) => {
        if (!signal.aborted) setShown({ kind: 'image', url: fresh.url })
      })
      .catch(() => {
        if (!signal.aborted) setShown({ kind: 'placeholder' })
      })
  }

  const { px, box } = SIZE[size]
  return shown.kind === 'image' ? (
    <img
      key={shown.url}
      src={shown.url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      width={px}
      height={px}
      className={`${box} shrink-0 rounded object-cover`}
      onError={onError}
      data-testid="social-thumb"
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${box} flex shrink-0 items-center justify-center rounded bg-ink-mid text-soft`}
      data-testid="social-thumb-placeholder"
    >
      <Icon name="image" />
    </span>
  )
}
