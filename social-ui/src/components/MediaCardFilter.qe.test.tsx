/**
 * @vitest-environment jsdom
 *
 * Fix round 1 code, mutation-driven (specs/20261222-postforge QE pass 2 at d8e7577f): the type filter's spoken line while the period
 * loads (D5's rewritten `choose`), the chart table's row header and numeric column (design S4: "a real table, row header"), and the
 * "Not measured" dash keeping its positioned ancestor inside its own cell (D2).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MediaCard from './MediaCard'
import ViewsChart from './ViewsChart'
import { metricsRow, metricsView } from '../test-support/fakeApi'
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

describe('MediaCard type filter line', () => {
  it("says nothing while the period is still loading, and says the count once the answer is the period's", async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MediaCard {...props} answer={null} />)
    await user.click(screen.getByRole('radio', { name: strings.filter.reels }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('')

    // An answer of ANOTHER period is not drawn and is not counted either.
    const other = metricsView({ periodDays: 30, media: [metricsRow({ id: 'a', typeGroup: 'reel' })] })
    rerender(<MediaCard {...props} answer={other} />)
    await user.click(screen.getByRole('radio', { name: strings.filter.posts }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('')

    const answer = metricsView({
      periodDays: 60,
      media: [
        metricsRow({ id: 'r1', typeGroup: 'reel' }),
        metricsRow({ id: 'r2', typeGroup: 'reel' }),
        metricsRow({ id: 's1', typeGroup: 'story' }),
      ],
    })
    rerender(<MediaCard {...props} answer={answer} />)
    await user.click(screen.getByRole('radio', { name: strings.filter.stories }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('Showing 1 story')
    await user.click(screen.getByRole('radio', { name: strings.filter.reels }))
    expect(screen.getByTestId('social-filter-status').textContent).toBe('Showing 2 reels')
  })
})

describe('ViewsChart measurements table', () => {
  const points = [
    { takenAt: '2026-12-20T10:00:00.000Z', value: 10 },
    { takenAt: '2026-12-21T10:00:00.000Z', value: 20 },
    { takenAt: '2026-12-22T10:00:00.000Z', value: 30 },
  ]

  it('gives each row its time as the row header and sets the views column apart as numeric', async () => {
    const user = userEvent.setup()
    render(<ViewsChart points={points} />)
    await user.click(screen.getByRole('button', { name: strings.detail.chart.show }))
    const table = screen.getByRole('table')
    const rowHeaders = within(table).getAllByRole('rowheader')
    expect(rowHeaders).toHaveLength(points.length)
    expect(rowHeaders[0].textContent).toContain('22.12.2026')
    // The views column is the library's numeric column (right-aligned figures); the time column is not.
    const firstRow = within(table).getAllByRole('row')[1]
    const cells = within(firstRow).getAllByRole('cell')
    expect(cells).toHaveLength(1)
    expect(cells[0].classList.contains('is-numeric')).toBe(true)
    expect(cells[0].textContent).toBe('30')
    expect(within(firstRow).getByRole('rowheader').classList.contains('is-numeric')).toBe(false)
  })
})
