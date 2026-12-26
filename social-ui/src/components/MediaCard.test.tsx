/**
 * @vitest-environment jsdom
 *
 * MediaCard on its own (design S3; AC-5.1, AC-7.4, AC-7.5): what each row says about its rates and its caption, the numeric columns, the
 * three empty states told apart by what the answer holds, and the spoken lines kept silent until there is something to say.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MediaCard from './MediaCard'
import { accountView, metricsRow, metricsView, runView } from '../test-support/fakeApi'
import { strings } from '../strings'

vi.mock('shell/session', () => ({ apiFetch: vi.fn(), getSocialApiBaseUrl: () => 'http://social-api.test' }))
afterEach(cleanup)

const props = {
  period: 60 as const,
  onPeriod: () => undefined,
  failed: false,
  onRetry: () => undefined,
  periodNote: null,
}
const row = (id: string) => screen.getByTestId(`social-media-row-${id}`)

describe('rates under saves and shares (AC-7.5)', () => {
  it('prints a rate only when the server sent both its figure and its base', () => {
    const answer = metricsView({
      media: [
        metricsRow({ id: 'full', rates: { base: 'reach', savedTenthsPct: 30, sharesTenthsPct: 15 } }),
        metricsRow({ id: 'noShares', rates: { base: 'views', savedTenthsPct: 12, sharesTenthsPct: null } }),
        metricsRow({ id: 'noBase', rates: { base: null, savedTenthsPct: 30, sharesTenthsPct: 15 } }),
        metricsRow({ id: 'none', rates: { base: null, savedTenthsPct: null, sharesTenthsPct: null } }),
      ],
    })
    render(<MediaCard {...props} answer={answer} />)
    const rates = (id: string) => within(row(id)).queryAllByText(/ of (reach|views)$/)
    expect(rates('full').map((node) => node.textContent)).toEqual([
      strings.table.rateOfReach('3.0%'),
      strings.table.rateOfReach('1.5%'),
    ])
    expect(rates('noShares').map((node) => node.textContent)).toEqual([strings.table.rateOfViews('1.2%')])
    expect(rates('noBase')).toHaveLength(0)
    expect(rates('none')).toHaveLength(0)
    expect(row('noShares').textContent).not.toMatch(/NaN|null|undefined/)
  })
})

describe('the caption column and the open button', () => {
  it('says "No caption" for an empty or missing first line, in the cell and in the opener\'s name', () => {
    const answer = metricsView({
      media: [
        metricsRow({ id: 'empty', caption: '', captionFirstLine: '' }),
        metricsRow({ id: 'missing', caption: null, captionFirstLine: null }),
        metricsRow({ id: 'some', captionFirstLine: 'Hello there' }),
      ],
    })
    render(<MediaCard {...props} answer={answer} onOpen={() => undefined} />)
    for (const id of ['empty', 'missing']) {
      expect(within(row(id)).getByText(strings.table.noCaption).className).toContain('text-soft')
      expect(within(row(id)).getByTestId(`social-media-open-${id}`).getAttribute('aria-label')).toContain(
        strings.table.noCaption,
      )
    }
    expect(within(row('some')).queryByText(strings.table.noCaption)).toBeNull()
    expect(within(row('some')).getByText('Hello there').className).toContain('line-clamp-2')
    expect(within(row('some')).getByTestId('social-media-open-some').getAttribute('aria-label')).toContain(
      'Hello there',
    )
  })

  it('shows the date as plain text, not a button, when nothing opens a row', () => {
    render(<MediaCard {...props} answer={metricsView()} />)
    expect(screen.queryByTestId('social-media-open-media_1')).toBeNull()
  })
})

describe('the figures columns', () => {
  it('sets the five figure columns apart as numeric and leaves media, caption and diagnosis alone', () => {
    render(<MediaCard {...props} answer={metricsView()} />)
    const cells = [...row('media_1').children]
    const numeric = cells.map((cell) => cell.classList.contains('is-numeric'))
    // media (th), caption, views, reach, saves, shares, comments, diagnosis
    expect(cells).toHaveLength(8)
    expect(numeric).toEqual([false, false, true, true, true, true, true, false])
  })
})

describe('the empty states are told apart by what the answer holds', () => {
  const never = () =>
    metricsView({
      media: [],
      account: accountView({ lastRun: null }),
      kpis: { ...metricsView().kpis, followers: { latest: null, latestAt: null, change7d: null, baselineAt: null } },
    })

  it('"never synced" only when there is no media, no run and no follower count', () => {
    render(<MediaCard {...props} answer={never()} />)
    expect(screen.getByTestId('social-media-never-synced')).not.toBeNull()
    expect(screen.queryByTestId('social-media-empty')).toBeNull()
  })

  it.each([
    ['a run has happened', { account: accountView({ lastRun: runView() }) }],
    [
      'a follower count exists',
      {
        kpis: {
          ...never().kpis,
          followers: { latest: 10, latestAt: '2026-12-22T14:05:00.000Z', change7d: null, baselineAt: null },
        },
      },
    ],
    ['media exists', { media: [metricsRow()] }],
  ])('is not "never synced" when %s', (_name, change) => {
    render(<MediaCard {...props} answer={{ ...never(), ...change }} />)
    expect(screen.queryByTestId('social-media-never-synced')).toBeNull()
  })

  it('says the period holds no media (not "never synced") for an empty period of an account that has run', () => {
    render(<MediaCard {...props} answer={{ ...never(), account: accountView({ lastRun: runView() }) }} />)
    expect(screen.getByTestId('social-media-empty')).not.toBeNull()
  })
})

describe('the spoken lines', () => {
  it('start empty: the period line holds nothing until there is a note, then the note', () => {
    const { rerender } = render(<MediaCard {...props} answer={metricsView()} />)
    expect(screen.getByTestId('social-period-status').textContent).toBe('')
    rerender(<MediaCard {...props} answer={metricsView()} periodNote="Showing 1 media from the last 60 days" />)
    expect(screen.getByTestId('social-period-status').textContent).toBe('Showing 1 media from the last 60 days')
  })

  it('drop a filter count that was said for an answer once the period is loading again', async () => {
    const user = userEvent.setup()
    const answer = metricsView({ periodDays: 60, media: [metricsRow({ id: 'r1', typeGroup: 'reel' })] })
    const { rerender } = render(<MediaCard {...props} answer={answer} />)
    await user.click(screen.getByRole('radio', { name: strings.filter.reels }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('Showing 1 reel')
    rerender(<MediaCard {...props} period={90} answer={answer} />)
    await user.click(screen.getByRole('radio', { name: strings.filter.stories }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('')
  })
})

describe('rows and thumbnails', () => {
  it('marks the rows as interactive only when a row can be opened', () => {
    const { rerender } = render(<MediaCard {...props} answer={metricsView()} />)
    expect(row('media_1').classList.contains('is-interactive')).toBe(false)
    rerender(<MediaCard {...props} answer={metricsView()} onOpen={() => undefined} />)
    expect(row('media_1').classList.contains('is-interactive')).toBe(true)
  })

  it('draws a new thumbnail link from scratch when a new answer brings one', () => {
    const withLink = (url: string) =>
      metricsView({ media: [metricsRow({ thumbnail: { url, expiresAt: '2026-12-22T14:20:00.000Z' } })] })
    const { rerender } = render(<MediaCard {...props} answer={withLink('https://bucket.test/a.jpg?sig=1')} />)
    expect(screen.getByTestId('social-thumb').getAttribute('src')).toBe('https://bucket.test/a.jpg?sig=1')
    rerender(<MediaCard {...props} answer={withLink('https://bucket.test/a.jpg?sig=2')} />)
    expect(screen.getByTestId('social-thumb').getAttribute('src')).toBe('https://bucket.test/a.jpg?sig=2')
  })
})
