import { useId, useState } from 'react'
import { Button, DataTable, formatDateTime, formatNumber } from '@operai/ui'
import type { DataTableColumn } from '@operai/ui'
import type { SeriesPoint } from '../lib/mediaApi'
import { strings } from '../strings'

const t = strings.detail.chart

/** Beyond this many points the line is drawn alone: a reel measured hourly has ~1,400, and a marker each would be noise. */
const MAX_MARKERS = 48

const round2 = (value: number) => Math.round(value * 100) / 100

interface Placed {
  point: SeriesPoint
  /** 0–100, left to right. */
  x: number
  /** 0–100, TOP to bottom: the highest value is 0. */
  y: number
}

/**
 * Where each point goes in the 100 × 100 box: x proportional to time (evenly spread when every point shares one instant, so there is
 * no division by zero), y from 0 at the bottom to the series' maximum at the top (a series of zeros is a flat line at the bottom).
 * A drawing helper only: the figures themselves are the server's.
 */
function place(points: readonly SeriesPoint[]): Placed[] {
  const first = Date.parse(points[0].takenAt)
  const span = Date.parse(points[points.length - 1].takenAt) - first
  const max = Math.max(...points.map((point) => point.value))
  return points.map((point, index) => ({
    point,
    x: round2(span > 0 ? ((Date.parse(point.takenAt) - first) / span) * 100 : (index / (points.length - 1)) * 100),
    y: round2(max > 0 ? 100 - (point.value / max) * 100 : 100),
  }))
}

function summary(points: readonly SeriesPoint[]): string {
  const first = points[0]
  const last = points[points.length - 1]
  const from = formatNumber(first.value)
  const to = formatNumber(last.value)
  const firstTime = formatDateTime(first.takenAt)
  const lastTime = formatDateTime(last.takenAt)
  if (last.value > first.value) return t.rose(from, firstTime, to, lastTime, points.length)
  if (last.value < first.value) return t.fell(from, firstTime, to, lastTime, points.length)
  return t.flat(from, firstTime, lastTime, points.length)
}

/** A measurement and its position in the series, which is its row key (two measurements may share an instant). */
type TableRow = { point: SeriesPoint; index: number }

const COLUMNS: readonly DataTableColumn<TableRow>[] = [
  { id: 'time', header: t.time, rowHeader: true, render: ({ point }) => formatDateTime(point.takenAt) },
  { id: 'views', header: t.views, numeric: true, render: ({ point }) => formatNumber(point.value) },
]

/**
 * ViewsChart — a media's views over time, drawn locally (design S4; AC-7.8, AC-7.9, AC-7.11). One SVG line in token classes, no chart
 * library. The drawing is `aria-hidden` inside an image whose `aria-label` says what it shows; the data itself is a real table behind
 * the visible "Show measurements" button (`aria-expanded` / `aria-controls`, newest first), so nothing depends on seeing the line.
 * The table is mounted only while open (a reel measured hourly has ~1,400 points) and sits OUTSIDE the image, because the children of
 * an image are presentational. Closed, the summary label is the one text alternative; open, the table adds the figures, never a second
 * copy of the summary. The axis labels are HTML around the SVG, so a narrow chart never shrinks them below the 11 px floor. Fewer than two
 * points is not a chart: it is the sentence "at least two measurements are needed".
 */
export default function ViewsChart({ points }: { points: readonly SeriesPoint[] }) {
  const [open, setOpen] = useState(false)
  const tableId = useId()
  if (points.length < 2) {
    return (
      <p className="text-soft" data-testid="social-chart-too-few">
        {t.tooFew}
      </p>
    )
  }
  const placed = place(points)
  const max = Math.max(...points.map((point) => point.value))
  const last = points[points.length - 1]
  const polyline = placed.map(({ x, y }) => `${x},${y}`).join(' ')

  return (
    <div data-testid="social-chart">
      <div role="img" aria-label={summary(points)} className="flex flex-col gap-1">
        <div className="flex gap-2">
          <div className="flex h-40 flex-col justify-between font-mono text-2xs text-soft">
            <span>{formatNumber(max)}</span>
            <span>{formatNumber(0)}</span>
          </div>
          <div className="relative h-40 min-w-0 flex-1 border-b border-l border-rule">
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
            >
              {[0, 50, 100].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="100"
                  y1={y}
                  y2={y}
                  className="stroke-rule"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <polyline
                points={polyline}
                className="fill-none stroke-acc"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {placed.length <= MAX_MARKERS &&
              placed.map(({ x, y }, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-acc"
                  style={{ left: `${x}%`, top: `${y}%` }}
                  data-testid="social-chart-marker"
                />
              ))}
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4 font-mono text-2xs text-soft">
          <span>{formatDateTime(points[0].takenAt)}</span>
          <span>
            {formatDateTime(last.takenAt)} · <span className="text-text">{formatNumber(last.value)}</span>
          </span>
        </div>
      </div>
      <div className="mt-2">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={tableId}
          onClick={() => setOpen((value) => !value)}
          data-testid="social-chart-toggle"
        >
          {open ? t.hide : t.show}
        </Button>
      </div>
      <div id={tableId} className="mt-2" data-testid="social-chart-table">
        {open && (
          <DataTable
            caption={t.tableCaption}
            columns={COLUMNS}
            rows={points.map((point, index) => ({ point, index })).reverse()}
            getRowKey={(row) => String(row.index)}
          />
        )}
      </div>
    </div>
  )
}
