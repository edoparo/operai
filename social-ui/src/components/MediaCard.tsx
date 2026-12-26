import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  Badge,
  Banner,
  Card,
  DataTable,
  Field,
  RadioGroupField,
  SkeletonRows,
  StatePanel,
  StatusBadge,
  VisuallyHidden,
  formatDate,
  formatDateTime,
  formatNumber,
} from '@operai/ui'
import type { DataTableColumn } from '@operai/ui'
import { PERIODS } from '../lib/period'
import { filterRows, metricOf, rateText, signedNumber, typeKey } from '../lib/rowFormat'
import type { TypeFilter } from '../lib/rowFormat'
import type { MetricsRow, MetricsView, PeriodDays } from '../lib/types'
import { strings } from '../strings'
import DiagnosisCell from './DiagnosisCell'
import MediaThumb from './MediaThumb'

const t = strings.table

const FILTERS: readonly TypeFilter[] = ['all', 'reel', 'post', 'story']
const FILTER_LABEL: Record<TypeFilter, string> = {
  all: strings.filter.all,
  reel: strings.filter.reels,
  post: strings.filter.posts,
  story: strings.filter.stories,
}

/** A figure, or a dash that reads "Not measured" for a metric Instagram did not give: never 0 (AC-5.1, AC-7.5). */
function Figure({ value }: { value: number | null }) {
  if (value !== null) return <>{formatNumber(value)}</>
  // `relative`: the hidden text is absolutely positioned, and its containing block must be this cell, inside the table's scroll region,
  // or a cell scrolled out of view still widens the page (QE D2).
  return (
    <span className="relative">
      <span aria-hidden="true">{strings.common.dash}</span>
      <VisuallyHidden>{strings.common.notMeasured}</VisuallyHidden>
    </span>
  )
}

/** Saves and shares: the figure and, under it, its rate over reach (over views when reach is absent), as the server computed it. */
function RatedFigure({ row, metric, tenths }: { row: MetricsRow; metric: string; tenths: number | null }) {
  const base = row.rates.base
  return (
    <>
      <Figure value={metricOf(row, metric)} />
      {tenths !== null && base !== null && (
        <span className="block text-xs text-soft">
          {base === 'reach' ? t.rateOfReach(rateText(tenths)) : t.rateOfViews(rateText(tenths))}
        </span>
      )}
    </>
  )
}

function ViewsFigure({ row }: { row: MetricsRow }) {
  const change = row.viewsChange
  let line: ReactNode = null
  if (change !== null) {
    const since = formatDateTime(change.baselineTakenAt)
    const label =
      change.delta > 0
        ? t.changeUp(formatNumber(change.delta), since)
        : change.delta < 0
          ? t.changeDown(formatNumber(Math.abs(change.delta)), since)
          : t.changeFlat(since)
    line = (
      <span className="relative block text-xs text-soft">
        <span aria-hidden="true">{change.delta === 0 ? formatNumber(0) : signedNumber(change.delta)}</span>
        <VisuallyHidden>{label}</VisuallyHidden>
      </span>
    )
  }
  return (
    <>
      <Figure value={metricOf(row, 'views')} />
      {line}
    </>
  )
}

/** The one mark under a media (design S3; AC-5.2, AC-5.4): a live story, final figures, or "figures may still change". */
function RowMark({ row }: { row: MetricsRow }) {
  const { story, mayStillChange } = row.notes
  if (story?.state === 'live') return <StatusBadge status="progress">{strings.mark.live}</StatusBadge>
  if (story?.final) return <StatusBadge status="settled">{strings.mark.final}</StatusBadge>
  if (mayStillChange) return <StatusBadge status="pending">{strings.mark.mayChange}</StatusBadge>
  return null
}

/** The caption's first line, or null when there is none: a missing line and an empty one both read "No caption". */
const captionOf = (row: MetricsRow): string | null =>
  row.captionFirstLine !== null && row.captionFirstLine !== '' ? row.captionFirstLine : null

function columnsFor(onOpen: ((row: MetricsRow) => void) | undefined): DataTableColumn<MetricsRow>[] {
  return [
    {
      id: 'media',
      header: t.media,
      rowHeader: true,
      render: (row) => {
        const type = strings.type[typeKey(row)]
        const date = formatDate(row.publishedAt)
        return (
          <div className="flex items-start gap-3">
            <MediaThumb key={row.thumbnail?.url ?? 'none'} mediaId={row.id} link={row.thumbnail} />
            <div className="flex flex-col items-start gap-1">
              {onOpen ? (
                <button
                  type="button"
                  className="link"
                  aria-haspopup="dialog"
                  aria-label={t.open(date, type, captionOf(row) ?? t.noCaption)}
                  onClick={() => onOpen(row)}
                  data-testid={`social-media-open-${row.id}`}
                >
                  {date}
                </button>
              ) : (
                <span>{date}</span>
              )}
              <Badge>{type}</Badge>
              <RowMark row={row} />
            </div>
          </div>
        )
      },
    },
    {
      id: 'caption',
      header: t.captionColumn,
      render: (row) => {
        const caption = captionOf(row)
        return caption !== null ? (
          <span className="line-clamp-2 whitespace-pre-line">{caption}</span>
        ) : (
          <span className="text-soft">{t.noCaption}</span>
        )
      },
    },
    { id: 'views', header: t.views, numeric: true, render: (row) => <ViewsFigure row={row} /> },
    { id: 'reach', header: t.reach, numeric: true, render: (row) => <Figure value={metricOf(row, 'reach')} /> },
    {
      id: 'saves',
      header: t.saves,
      numeric: true,
      render: (row) => <RatedFigure row={row} metric="saved" tenths={row.rates.savedTenthsPct} />,
    },
    {
      id: 'shares',
      header: t.shares,
      numeric: true,
      render: (row) => <RatedFigure row={row} metric="shares" tenths={row.rates.sharesTenthsPct} />,
    },
    {
      id: 'comments',
      header: t.comments,
      numeric: true,
      render: (row) => <Figure value={metricOf(row, 'comments')} />,
    },
    { id: 'diagnosis', header: t.diagnosis, render: (row) => <DiagnosisCell diagnosis={row.diagnosis} /> },
  ]
}

/**
 * MediaCard — the period control, the type filter, the media table and its footnote (design F7b, F7c, S3; AC-7.4, AC-7.5, AC-7.12,
 * AC-5.1, AC-5.2). The PERIOD is the server's parameter: it decides which media the answer holds and what they are compared with,
 * and the control sits here, beside the table it governs, not above the KPI tiles it does not. The TYPE filter is a selection over
 * the answer already read (rows only): KPIs and diagnoses cannot move with it, and its choice survives a period change.
 *
 * `answer` is whatever answer the page holds; it is drawn only when it is the chosen period's, so an old period's rows are never
 * left under the new label (a click would open a media the new period may not hold). While the new period loads the card is
 * `aria-busy` with skeleton rows; a failed period read is a warning banner with Retry inside the card, the controls kept.
 */
export default function MediaCard({
  period,
  onPeriod,
  answer,
  failed,
  onRetry,
  onOpen,
  periodNote,
}: {
  period: PeriodDays
  onPeriod: (period: PeriodDays) => void
  answer: MetricsView | null
  failed: boolean
  onRetry: () => void
  /** Opens a media's detail drawer (design F7a): the row's date becomes a button with `aria-haspopup`. Without it the date is plain text. */
  onOpen?: (row: MetricsRow) => void
  /** One polite sentence once a period change has settled ("Showing 41 media from the last 90 days"). */
  periodNote: string | null
}) {
  const [filter, setFilter] = useState<TypeFilter>('all')
  const [filterNote, setFilterNote] = useState<string | null>(null)

  const current = answer !== null && answer.periodDays === period ? answer : null
  const loading = current === null && !failed
  const rows = current === null ? [] : filterRows(current.media, filter)
  const neverSynced =
    current !== null &&
    current.media.length === 0 &&
    current.account.lastRun === null &&
    current.kpis.followers.latest === null

  const choose = (next: TypeFilter) => {
    setFilter(next)
    if (current === null) {
      setFilterNote(null)
      return
    }
    const count = filterRows(current.media, next).length
    setFilterNote(strings.filter.shown(count, strings.filter.noun(next, count)))
  }

  // A failed read of this period is a warning with Retry inside the card, the controls kept; the rows of an older period are
  // never shown under it. A failed RE-read of the period on screen keeps its rows beneath the same warning.
  const failure = failed ? (
    <Banner tone="warning" onRetry={onRetry} retryLabel={strings.common.retry} data-testid="social-period-error">
      {strings.period.loadError}
    </Banner>
  ) : null

  let body: ReactNode
  if (current === null) {
    body = failed ? null : <SkeletonRows rows={4} actions={0} testId="social-media-skeleton" />
  } else if (neverSynced) {
    body = (
      <StatePanel title={strings.metrics.noData.title} testId="social-media-never-synced">
        {strings.metrics.noData.body}
      </StatePanel>
    )
  } else if (current.media.length === 0) {
    body = (
      <StatePanel title={strings.period.empty.title(current.periodDays)} testId="social-media-empty">
        {current.periodDays === 365 ? strings.period.empty.none(current.periodDays) : strings.period.empty.longer}
      </StatePanel>
    )
  } else if (rows.length === 0) {
    body = (
      <StatePanel
        title={strings.filter.empty(strings.filter.plural[filter], current.periodDays)}
        testId="social-media-filter-empty"
      />
    )
  } else {
    body = (
      <>
        <DataTable
          caption={t.caption(current.periodDays)}
          columns={columnsFor(onOpen)}
          rows={rows}
          getRowKey={(row) => row.id}
          interactiveRows={onOpen !== undefined}
          testId="social-media-table"
          rowTestIdPrefix="social-media-row"
        />
        <p className="mt-3 text-xs text-soft" data-testid="social-media-footnote">
          {t.footnote}
        </p>
      </>
    )
  }

  return (
    <Card title={strings.metrics.mediaTitle} aria-busy={loading || undefined} data-testid="social-media-card">
      <div className="mb-4 flex flex-wrap items-start gap-x-8 gap-y-4">
        <Field label={strings.period.label} hint={strings.period.hint}>
          {(control) => (
            <select
              {...control}
              value={period}
              onChange={(event) => onPeriod(Number(event.target.value) as PeriodDays)}
              data-testid="social-period"
            >
              {PERIODS.map((days) => (
                <option key={days} value={days}>
                  {strings.period.option(days)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <RadioGroupField label={strings.filter.label} hint={strings.filter.hint} testId="social-type-filter">
          {FILTERS.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="social-type-filter"
                checked={filter === value}
                onChange={() => choose(value)}
                data-testid={`social-filter-${value}`}
              />
              {FILTER_LABEL[value]}
            </label>
          ))}
        </RadioGroupField>
      </div>
      <VisuallyHidden live data-testid="social-period-status">
        {periodNote ?? ''}
      </VisuallyHidden>
      <VisuallyHidden live data-testid="social-filter-status">
        {filterNote ?? ''}
      </VisuallyHidden>
      {failure}
      {body}
    </Card>
  )
}
