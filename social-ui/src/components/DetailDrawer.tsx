import { Banner, Drawer, FactList, Icon, SkeletonRows, VisuallyHidden, formatDateTime } from '@operai/ui'
import type { Fact } from '@operai/ui'
import { useLoadedResource } from '../hooks/useLoadedResource'
import { codeOf } from '../lib/errors'
import { getSeries } from '../lib/mediaApi'
import { metricLines } from '../lib/metricFormat'
import { notMeasuredSentence, typeKey } from '../lib/rowFormat'
import type { MetricsRow } from '../lib/types'
import { strings } from '../strings'
import MediaThumb from './MediaThumb'
import ViewsChart from './ViewsChart'

const t = strings.detail

/** The only address a permalink may have to become a link (design S4): a stored `javascript:` or look-alike host is never one. */
const INSTAGRAM = 'https://www.instagram.com/'

/** The line under the heading: when it was last measured, or why there is nothing to say about a measurement (design S4; D19, D21). */
function description(row: MetricsRow): string {
  if (row.latest !== null) return t.lastMeasured(formatDateTime(row.latest.takenAt))
  if (row.diagnosis.kind === 'not_measured') return t.notMeasured(notMeasuredSentence(row.diagnosis.reason))
  return t.notMeasuredYet
}

function Notes({ row }: { row: MetricsRow }) {
  const { carousel, mayStillChange, story } = row.notes
  return (
    <div className="flex flex-col gap-2" data-testid="social-detail-notes">
      <p className="text-xs text-soft">{t.delay}</p>
      {mayStillChange && (
        <Banner tone="info" compact live="off">
          {t.mayChange}
        </Banner>
      )}
      {carousel && (
        <Banner tone="info" compact live="off">
          {t.carousel}
        </Banner>
      )}
      {story?.state === 'live' && (
        <Banner tone="info" compact live="off">
          {t.storyLive}
        </Banner>
      )}
      {story?.final === true && (
        <Banner tone="info" compact live="off">
          {t.storyFinal}
        </Banner>
      )}
    </div>
  )
}

function Figures({ row }: { row: MetricsRow }) {
  if (row.latest === null) return null
  const items: Fact[] = metricLines(row.latest.metrics).map((line) => ({
    id: line.name,
    term: line.known ? line.label : <span className="font-mono">{line.label}</span>,
    value: <span className="font-mono">{line.value}</span>,
  }))
  return (
    <section className="flex flex-col gap-2" aria-labelledby="social-detail-figures-title">
      <h3 id="social-detail-figures-title" className="text-sm font-semibold">
        {t.figures}
      </h3>
      <FactList items={items} testId="social-detail-figures" />
      <p className="text-xs text-soft">{t.figuresMissing}</p>
    </section>
  )
}

/** The views chart section: a skeleton, the chart (or "at least two measurements are needed"), "no longer available", or a warning with Retry. */
function ViewsSection({ mediaId }: { mediaId: string }) {
  const series = useLoadedResource(() => getSeries(mediaId, 'views'))
  let body
  if (series.status === 'loading') {
    body = (
      <div data-testid="social-detail-chart-loading">
        <VisuallyHidden live role="status">
          {t.chart.loading}
        </VisuallyHidden>
        <SkeletonRows rows={3} actions={0} />
      </div>
    )
  } else if (series.status === 'loaded') {
    body = <ViewsChart points={series.data} />
  } else if (series.status === 'error' && codeOf(series.error) === 'media_not_found') {
    body = (
      <p className="text-soft" data-testid="social-detail-chart-gone">
        {t.chart.gone}
      </p>
    )
  } else {
    body = (
      <Banner
        tone="warning"
        onRetry={series.reload}
        retryLabel={strings.common.retry}
        data-testid="social-detail-chart-error"
      >
        {t.chart.loadError}
      </Banner>
    )
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby="social-detail-chart-title">
      <h3 id="social-detail-chart-title" className="text-sm font-semibold">
        {t.chart.title}
      </h3>
      {body}
    </section>
  )
}

/**
 * DetailDrawer — one media's detail, opened from a row of the media table (design S4, F7a; AC-7.8, AC-7.9, AC-7.11, AC-5.5): its
 * thumbnail and full caption (text, never markup), a link to the post on Instagram (only for an `https://www.instagram.com/`
 * address, in a new tab with `noopener noreferrer`), the notes that say how far to trust its figures, every metric the last
 * measurement holds, and its views over time. The row is what the table held when it was opened and stays what the drawer shows
 * (a sync that moves the media out of the period does not empty it); only the chart reads anything, once, when it opens.
 *
 * The library `Drawer` is the dialog: focus moves to its heading, Tab is trapped, Escape, × and the backdrop close it and focus
 * returns to the button that opened it. The caller mounts it to open it and unmounts it to close it.
 */
export default function DetailDrawer({ row, onClose }: { row: MetricsRow; onClose: () => void }) {
  const permalink = row.permalink !== null && row.permalink.startsWith(INSTAGRAM) ? row.permalink : null
  return (
    <Drawer
      title={t.title(strings.type[typeKey(row)], formatDateTime(row.publishedAt))}
      description={description(row)}
      onClose={onClose}
      closeLabel={strings.common.close}
      testIdPrefix="social-detail"
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <MediaThumb mediaId={row.id} link={row.thumbnail} size="lg" />
          <div className="flex min-w-0 flex-col items-start gap-2">
            {row.caption !== null && row.caption !== '' ? (
              <p className="whitespace-pre-line break-words" data-testid="social-detail-caption">
                {row.caption}
              </p>
            ) : (
              <p className="text-soft" data-testid="social-detail-caption">
                {strings.table.noCaption}
              </p>
            )}
            {permalink !== null && (
              <a className="link" href={permalink} target="_blank" rel="noopener noreferrer">
                {t.openOnInstagram} <Icon name="external" />
                <VisuallyHidden> {strings.common.opensNewTab}</VisuallyHidden>
              </a>
            )}
          </div>
        </div>
        <Notes row={row} />
        <Figures row={row} />
        <ViewsSection mediaId={row.id} />
      </div>
    </Drawer>
  )
}
