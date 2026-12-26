/**
 * @vitest-environment jsdom
 *
 * DetailDrawer (design S4, F7a; AC-7.8, AC-7.9, AC-7.11, AC-5.5): the dialog contract (focus in, Escape and × close, focus back to
 * the opener), the caption as TEXT, the permalink only for an Instagram address, every measured metric labelled with the two watch
 * times in their units, the notes, and the views chart in its four states.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { formatDateTime } from '@operai/ui'
import DetailDrawer from './DetailDrawer'
import { expectNoAxeViolations } from '../test-support/axe'
import { fakeApi, metricsRow, problem } from '../test-support/fakeApi'
import type { FakeAnswer, FakeHandler } from '../test-support/fakeApi'
import type { MetricsRow } from '../lib/types'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

beforeEach(() => {
  apiFetch.mockReset()
})
afterEach(cleanup)

const POINTS = [
  { takenAt: '2026-12-20T10:00:00.000Z', value: 120 },
  { takenAt: '2026-12-21T10:00:00.000Z', value: 900 },
  { takenAt: '2026-12-22T10:00:00.000Z', value: 4380 },
]

const series = (points = POINTS): FakeAnswer => ({ status: 200, body: { metric: 'views', points } })

function serve(handlers: Record<string, FakeHandler> = {}) {
  apiFetch.mockImplementation(fakeApi({ 'GET /v1/media/media_1/series': () => series(), ...handlers }))
}

function open(row: MetricsRow = metricsRow(), onClose = vi.fn()) {
  return { onClose, ...render(<DetailDrawer row={row} onClose={onClose} />) }
}

/** A page with an opener button, as the table has: to prove focus goes in and comes back. */
function Page({ row }: { row: MetricsRow }) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setShown(true)} data-testid="opener">
        open
      </button>
      {shown && <DetailDrawer row={row} onClose={() => setShown(false)} />}
    </>
  )
}

describe('the dialog contract (AC-7.8, AC-7.11)', () => {
  it('is a modal dialog named by its heading, with focus moved to the heading', async () => {
    serve()
    open()
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const heading = within(dialog).getByRole('heading', { level: 2 })
    expect(heading.textContent).toBe(
      strings.detail.title(strings.type.reel, formatDateTime('2026-12-15T10:00:00.000Z')),
    )
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id)
    expect(document.activeElement).toBe(heading)
    await screen.findByTestId('social-chart')
  })

  it('closes on Escape and on the close button, and gives focus back to the button that opened it', async () => {
    serve()
    render(<Page row={metricsRow()} />)
    const opener = screen.getByTestId('opener')
    opener.focus()
    await userEvent.click(opener)
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(opener)

    await userEvent.click(opener)
    await screen.findByRole('dialog')
    await userEvent.click(screen.getByRole('button', { name: strings.common.close }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(opener)
  })

  it('has no axe violation with the chart loaded', async () => {
    serve()
    open()
    await screen.findByTestId('social-chart')
    await expectNoAxeViolations()
  })
})

describe('the caption and the permalink (AC-7.8; security: stored XSS)', () => {
  it('shows the caption as text, whole, line breaks kept: markup in it is never parsed', async () => {
    serve()
    const caption = 'Hello <b>world</b> <img src=x onerror=alert(1)>\nSecond line https://example.com'
    open(metricsRow({ caption }))
    const shown = screen.getByTestId('social-detail-caption')
    expect(shown.textContent).toBe(caption)
    expect(shown.querySelector('b, img, a')).toBeNull()
    expect(shown.className).toContain('whitespace-pre-line')
    await screen.findByTestId('social-chart')
  })

  it.each([[null], ['']])('says "No caption" for a media whose caption is %j', async (caption) => {
    serve()
    open(metricsRow({ caption, captionFirstLine: caption }))
    const shown = screen.getByTestId('social-detail-caption')
    expect(shown.textContent).toBe(strings.table.noCaption)
    expect(shown.className).toContain('text-soft')
    await screen.findByTestId('social-chart')
  })

  it('links to the post on Instagram in a new tab with noopener noreferrer, and says it opens a new tab', async () => {
    serve()
    open(metricsRow({ permalink: 'https://www.instagram.com/reel/abc/' }))
    const link = screen.getByRole('link', { name: new RegExp(strings.detail.openOnInstagram) })
    expect(link.getAttribute('href')).toBe('https://www.instagram.com/reel/abc/')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toContain(strings.common.opensNewTab)
    await screen.findByTestId('social-chart')
  })

  it.each([
    ['javascript:alert(1)'],
    ['http://www.instagram.com/p/abc/'],
    ['https://www.instagram.com.evil.example/p/abc/'],
    ['https://instagram.com/p/abc/'],
    ['https://evil.example/https://www.instagram.com/'],
    ['data:text/html,<script>alert(1)</script>'],
    [''],
    [null],
  ])('shows no link at all for the permalink %j', async (permalink) => {
    serve()
    open(metricsRow({ permalink }))
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('dialog').querySelector('a')).toBeNull()
    await screen.findByTestId('social-chart')
  })
})

describe('the measurement and the figures (AC-7.8)', () => {
  it('says when the media was last measured', async () => {
    serve()
    open()
    expect(screen.getByRole('dialog').getAttribute('aria-describedby')).not.toBeNull()
    expect(screen.getByRole('dialog').textContent).toContain(
      strings.detail.lastMeasured(formatDateTime('2026-12-22T14:05:00.000Z')),
    )
    await screen.findByTestId('social-chart')
  })

  it('lists every metric the measurement holds, each labelled, and a metric it does not hold is not listed (never 0)', async () => {
    serve()
    open(
      metricsRow({
        latest: {
          takenAt: '2026-12-22T14:05:00.000Z',
          metrics: { views: 1200, reach: 800, likes: 90, comments: 5, saved: 24, shares: 12, total_interactions: 131 },
        },
      }),
    )
    const figures = screen.getByTestId('social-detail-figures')
    for (const name of ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions']) {
      expect(within(figures).getByText(strings.detail.metric[name])).not.toBeNull()
    }
    expect(within(figures).queryByText(strings.detail.metric.replies)).toBeNull()
    expect(within(figures).getByText('1,200')).not.toBeNull()
    expect(screen.getByText(strings.detail.figuresMissing)).not.toBeNull()
    await screen.findByTestId('social-chart')
  })

  it('shows the average watch time in seconds with one decimal and the total watch time in minutes', async () => {
    serve()
    open(
      metricsRow({
        latest: {
          takenAt: '2026-12-22T14:05:00.000Z',
          metrics: { views: 10, ig_reels_avg_watch_time: 8200, ig_reels_video_view_total_time: 3_600_000 },
        },
      }),
    )
    const figures = screen.getByTestId('social-detail-figures')
    expect(within(figures).getByText('8.2 s')).not.toBeNull()
    expect(within(figures).getByText('60 min')).not.toBeNull()
    expect(within(figures).getByText(strings.detail.metric.ig_reels_avg_watch_time)).not.toBeNull()
    expect(within(figures).getByText(strings.detail.metric.ig_reels_video_view_total_time)).not.toBeNull()
    await screen.findByTestId('social-chart')
  })

  it('shows a metric this build has no label for under its own name, in mono', async () => {
    serve()
    open(metricsRow({ latest: { takenAt: '2026-12-22T14:05:00.000Z', metrics: { views: 1, brand_new_metric: 3 } } }))
    const name = within(screen.getByTestId('social-detail-figures')).getByText('brand_new_metric')
    expect(name.className).toContain('font-mono')
    await screen.findByTestId('social-chart')
  })

  it('lists no figures and says "Not measured yet" for a media awaiting its first measurement', async () => {
    serve({ 'GET /v1/media/media_1/series': () => series([]) })
    open(metricsRow({ latest: null, diagnosis: { kind: 'awaiting' } }))
    expect(screen.getByRole('dialog').textContent).toContain(strings.detail.notMeasuredYet)
    expect(screen.queryByTestId('social-detail-figures')).toBeNull()
    await screen.findByTestId('social-chart-too-few')
  })

  it('says "Not measured." with the reason sentence for a media that cannot be measured', async () => {
    serve({ 'GET /v1/media/media_1/series': () => series([]) })
    open(metricsRow({ latest: null, diagnosis: { kind: 'not_measured', reason: 'story_ended_unread' } }))
    expect(screen.getByRole('dialog').textContent).toContain(
      strings.detail.notMeasured(strings.diag.reason.story_ended_unread),
    )
    await screen.findByTestId('social-chart-too-few')
  })

  it('says "Not measured." with the generic sentence for a reason this build does not know', async () => {
    serve({ 'GET /v1/media/media_1/series': () => series([]) })
    open(metricsRow({ latest: null, diagnosis: { kind: 'not_measured', reason: 'from_the_future' } }))
    expect(screen.getByRole('dialog').textContent).toContain(strings.detail.notMeasured(strings.diag.generic))
    await screen.findByTestId('social-chart-too-few')
  })
})

describe('the notes (AC-5.2, AC-5.4, AC-5.5)', () => {
  it('always says Instagram can be 48 hours late, and adds nothing else for a settled media', async () => {
    serve()
    open()
    const notes = screen.getByTestId('social-detail-notes')
    expect(notes.textContent).toContain(strings.detail.delay)
    expect(within(notes).queryByRole('note')).toBeNull()
    await screen.findByTestId('social-chart')
  })

  it('says a carousel is one item and individual slides have no figures (AC-5.5)', async () => {
    serve()
    open(
      metricsRow({
        mediaType: 'CAROUSEL_ALBUM',
        productType: 'FEED',
        typeGroup: 'post',
        notes: { mayStillChange: false, carousel: true, story: null },
      }),
    )
    expect(screen.getByTestId('social-detail-notes').textContent).toContain(strings.detail.carousel)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain(strings.type.carousel)
    await screen.findByTestId('social-chart')
  })

  it('says the figures may still change for a media under 48 hours old', async () => {
    serve()
    open(metricsRow({ notes: { mayStillChange: true, carousel: false, story: null } }))
    expect(screen.getByTestId('social-detail-notes').textContent).toContain(strings.detail.mayChange)
    await screen.findByTestId('social-chart')
  })

  it('says a live story is measured on every sync, and an ended one has its final measurement', async () => {
    serve()
    const live = open(
      metricsRow({
        productType: 'STORY',
        typeGroup: 'story',
        notes: { mayStillChange: false, carousel: false, story: { state: 'live', final: false, endedUnread: false } },
      }),
    )
    expect(screen.getByTestId('social-detail-notes').textContent).toContain(strings.detail.storyLive)
    live.unmount()
    open(
      metricsRow({
        productType: 'STORY',
        typeGroup: 'story',
        notes: { mayStillChange: false, carousel: false, story: { state: 'ended', final: true, endedUnread: false } },
      }),
    )
    expect(screen.getByTestId('social-detail-notes').textContent).toContain(strings.detail.storyFinal)
    await screen.findByTestId('social-chart')
  })
})

describe('the views chart (AC-7.8, AC-7.9)', () => {
  it('reads GET /v1/media/{id}/series?metric=views when it opens, shows a skeleton, then the chart', async () => {
    serve()
    open()
    expect(screen.getByTestId('social-detail-chart-loading')).not.toBeNull()
    const chart = await screen.findByTestId('social-chart')
    expect(within(chart).getByRole('img').getAttribute('aria-label')).toContain('over 3 measurements')
    const call = apiFetch.mock.calls.find(([url]) => String(url).includes('/series'))!
    expect(String(call[0])).toBe('http://social-api.test/v1/media/media_1/series?metric=views')
    expect(screen.getByRole('heading', { level: 3, name: strings.detail.chart.title })).not.toBeNull()
  })

  it('replaces the chart with "at least two measurements are needed" for one measurement', async () => {
    serve({ 'GET /v1/media/media_1/series': () => series(POINTS.slice(0, 1)) })
    open()
    expect((await screen.findByTestId('social-chart-too-few')).textContent).toBe(strings.detail.chart.tooFew)
    expect(screen.queryByRole('img', { name: /views/i })).toBeNull()
  })

  it('says the media is no longer available on 404 media_not_found, and the drawer stays', async () => {
    serve({ 'GET /v1/media/media_1/series': () => problem(404, 'media_not_found') })
    open()
    expect((await screen.findByTestId('social-detail-chart-gone')).textContent).toBe(strings.detail.chart.gone)
    expect(screen.getByRole('dialog')).not.toBeNull()
    expect(screen.queryByRole('button', { name: strings.common.retry })).toBeNull()
  })

  it('shows a warning with Retry for any other failure, and Retry reads the series again', async () => {
    let fail = true
    serve({ 'GET /v1/media/media_1/series': () => (fail ? problem(500, 'internal_error') : series()) })
    open()
    const banner = await screen.findByTestId('social-detail-chart-error')
    expect(banner.textContent).toContain(strings.detail.chart.loadError)
    fail = false
    fireEvent.click(within(banner).getByRole('button', { name: strings.common.retry }))
    await screen.findByTestId('social-chart')
    expect(screen.queryByTestId('social-detail-chart-error')).toBeNull()
  })

  it('keeps the rest of the drawer when the chart fails to load', async () => {
    serve({ 'GET /v1/media/media_1/series': () => problem(503, 'authz_unavailable') })
    open()
    await screen.findByTestId('social-detail-chart-error')
    expect(screen.getByTestId('social-detail-figures')).not.toBeNull()
  })
})

describe('the thumbnail', () => {
  it('shows the bucket link of the row, larger than in the table, and the placeholder when the row has none', async () => {
    serve()
    const shown = open(
      metricsRow({ thumbnail: { url: 'https://bucket.test/a.jpg', expiresAt: '2026-12-22T14:20:00.000Z' } }),
    )
    expect(screen.getByTestId('social-thumb').getAttribute('src')).toBe('https://bucket.test/a.jpg')
    expect(screen.getByTestId('social-thumb').getAttribute('width')).toBe('96')
    shown.unmount()
    open(metricsRow({ thumbnail: null }))
    expect(screen.getByTestId('social-thumb-placeholder')).not.toBeNull()
    await screen.findByTestId('social-chart')
  })
})
