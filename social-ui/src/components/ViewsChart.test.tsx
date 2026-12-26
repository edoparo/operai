/**
 * @vitest-environment jsdom
 *
 * ViewsChart (design S4; AC-7.8, AC-7.9, AC-7.11): an image with a summary label, its data as a real table beside it, and the
 * sentence "at least two measurements are needed" instead of a chart for fewer than two points.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ViewsChart from './ViewsChart'
import { expectNoAxeViolations } from '../test-support/axe'
import { strings } from '../strings'

afterEach(cleanup)

const points = [
  { takenAt: '2026-12-20T10:00:00.000Z', value: 120 },
  { takenAt: '2026-12-21T10:00:00.000Z', value: 900 },
  { takenAt: '2026-12-22T10:00:00.000Z', value: 4380 },
]

describe('ViewsChart', () => {
  it('says "at least two measurements are needed" for none and for one point, and draws no chart', () => {
    for (const some of [[], points.slice(0, 1)]) {
      const { container } = render(<ViewsChart points={some} />)
      expect(screen.getByTestId('social-chart-too-few').textContent).toBe(strings.detail.chart.tooFew)
      expect(screen.queryByRole('img')).toBeNull()
      expect(container.querySelector('svg')).toBeNull()
      cleanup()
    }
  })

  it('is an image with a summary label naming the first and last figure and the count', async () => {
    const { container } = render(<ViewsChart points={points} />)
    const image = screen.getByRole('img')
    const label = image.getAttribute('aria-label') ?? ''
    expect(label).toContain('rose from 120')
    expect(label).toContain('to 4,380')
    expect(label).toContain('over 3 measurements')
    await expectNoAxeViolations(container)
  })

  it('says "fell" for a falling series and "stayed at" for a flat one', () => {
    const fell = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T10:00:00.000Z', value: 50 },
          { takenAt: '2026-12-21T10:00:00.000Z', value: 10 },
        ]}
      />,
    )
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('fell from 50')
    fell.unmount()
    render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T10:00:00.000Z', value: 7 },
          { takenAt: '2026-12-21T10:00:00.000Z', value: 7 },
        ]}
      />,
    )
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('stayed at 7')
  })

  it('keeps the drawing out of the accessibility tree and offers the data as a table behind a visible "Show measurements" button', async () => {
    const user = userEvent.setup()
    const { container } = render(<ViewsChart points={points} />)
    const image = screen.getByRole('img')
    expect(image.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    // Closed: no table at all (nothing announced twice, no 1,400-row hidden table), only the summary label and the button.
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('.visually-hidden')).toBeNull()
    const toggle = screen.getByRole('button', { name: strings.detail.chart.show })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    const controlled = toggle.getAttribute('aria-controls') ?? ''
    expect(controlled).not.toBe('')
    expect(container.querySelector(`[id="${controlled}"]`)).not.toBeNull()

    await user.click(toggle)
    expect(toggle.textContent).toBe(strings.detail.chart.hide)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const table = screen.getByRole('table', { name: strings.detail.chart.tableCaption })
    expect(container.querySelector(`[id="${controlled}"]`)?.contains(table)).toBe(true)
    expect(image.contains(table)).toBe(false)
    expect(within(table).getByText('4,380')).not.toBeNull()
    // Newest first: header row, then 22.12, 21.12, 20.12.
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(points.length + 1)
    expect(rows[1].textContent).toContain('22.12.2026')
    expect(rows[3].textContent).toContain('20.12.2026')

    await user.click(toggle)
    expect(screen.queryByRole('table')).toBeNull()
    expect(toggle.textContent).toBe(strings.detail.chart.show)
  })

  it('is operable from the keyboard and has no axe violation open', async () => {
    const user = userEvent.setup()
    const { container } = render(<ViewsChart points={points} />)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: strings.detail.chart.show }))
    await user.keyboard('{Enter}')
    expect(screen.getByRole('table', { name: strings.detail.chart.tableCaption })).not.toBeNull()
    await expectNoAxeViolations(container)
    await user.keyboard(' ')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('draws one polyline with a point per measurement, x proportional to time, and the highest at the top', () => {
    const { container } = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 0 },
          { takenAt: '2026-12-20T01:00:00.000Z', value: 50 },
          { takenAt: '2026-12-20T04:00:00.000Z', value: 100 },
        ]}
      />,
    )
    const drawn = container.querySelector('polyline')?.getAttribute('points') ?? ''
    expect(drawn.split(' ')).toEqual(['0,100', '25,50', '100,0'])
  })

  it('draws a series of zeros as a flat line at the bottom, never dividing by zero', () => {
    const { container } = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 0 },
          { takenAt: '2026-12-21T00:00:00.000Z', value: 0 },
        ]}
      />,
    )
    expect(container.querySelector('polyline')?.getAttribute('points')).toBe('0,100 100,100')
  })

  it('spreads two measurements taken at the same instant evenly rather than dividing by zero', () => {
    const { container } = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 1 },
          { takenAt: '2026-12-20T00:00:00.000Z', value: 2 },
        ]}
      />,
    )
    expect(container.querySelector('polyline')?.getAttribute('points')).toBe('0,50 100,0')
  })

  it('spreads three or more measurements taken at the same instant evenly, first to last', () => {
    const { container } = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 1 },
          { takenAt: '2026-12-20T00:00:00.000Z', value: 2 },
          { takenAt: '2026-12-20T00:00:00.000Z', value: 4 },
          { takenAt: '2026-12-20T00:00:00.000Z', value: 4 },
        ]}
      />,
    )
    const xs = (container.querySelector('polyline')?.getAttribute('points') ?? '')
      .split(' ')
      .map((p) => p.split(',')[0])
    expect(xs).toEqual(['0', '33.33', '66.67', '100'])
  })

  it('scales to the highest value of the series wherever it falls, and writes that value at the top of the axis', () => {
    const { container } = render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 100 },
          { takenAt: '2026-12-21T00:00:00.000Z', value: 900 },
          { takenAt: '2026-12-22T00:00:00.000Z', value: 300 },
        ]}
      />,
    )
    // 900 is the top (y 0), nothing is above the box, and the axis names the maximum.
    expect(container.querySelector('polyline')?.getAttribute('points')).toBe('0,88.89 50,0 100,66.67')
    const axis = container.querySelector('.justify-between.font-mono')
    expect([...(axis?.children ?? [])].map((label) => label.textContent)).toEqual(['900', '0'])
  })

  it('puts each marker where its point is: left by time, top by value', () => {
    render(
      <ViewsChart
        points={[
          { takenAt: '2026-12-20T00:00:00.000Z', value: 0 },
          { takenAt: '2026-12-20T01:00:00.000Z', value: 50 },
          { takenAt: '2026-12-20T04:00:00.000Z', value: 100 },
        ]}
      />,
    )
    const placed = screen
      .getAllByTestId('social-chart-marker')
      .map((marker) => [(marker as HTMLElement).style.left, (marker as HTMLElement).style.top])
    expect(placed).toEqual([
      ['0%', '100%'],
      ['25%', '50%'],
      ['100%', '0%'],
    ])
  })

  it('marks each point only up to 48 points, and then the line alone', () => {
    const series = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        takenAt: new Date(Date.UTC(2026, 11, 1, index)).toISOString(),
        value: index,
      }))
    const few = render(<ViewsChart points={series(48)} />)
    expect(few.container.querySelectorAll('[data-testid="social-chart-marker"]')).toHaveLength(48)
    few.unmount()
    const many = render(<ViewsChart points={series(49)} />)
    expect(many.container.querySelectorAll('[data-testid="social-chart-marker"]')).toHaveLength(0)
    expect(many.container.querySelector('polyline')).not.toBeNull()
  })

  it('writes the maximum, zero, the first and last time and the last value as text', () => {
    render(<ViewsChart points={points} />)
    const axes = screen.getByRole('img')
    expect(axes.textContent).toContain('4,380')
    expect(axes.textContent).toContain('0')
    expect(axes.textContent).toContain('20.12.2026')
    expect(axes.textContent).toContain('22.12.2026')
  })
})
