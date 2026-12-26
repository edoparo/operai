import type { ReactNode } from 'react'
import { Card, formatDate, formatDateTime, formatNumber } from '@operai/ui'
import type { MetricsView } from '../lib/types'
import { signedNumber } from '../lib/rowFormat'
import { strings } from '../strings'

const t = strings.kpi

/** KpiTile — one headline figure and the line under it: a `Card` with typography (design § Component inventory, tokens only). */
function KpiTile({
  title,
  figure,
  children,
  testId,
}: {
  title: string
  figure: string
  children: ReactNode
  testId: string
}) {
  return (
    <Card title={title} data-testid={testId}>
      <p className="font-mono text-2xl" data-testid={`${testId}-figure`}>
        {figure}
      </p>
      <p className="mt-1 text-sm text-soft" data-testid={`${testId}-line`}>
        {children}
      </p>
    </Card>
  )
}

/**
 * KpiCards — the three tiles and the line saying when they were computed (design S3; AC-7.2, AC-7.3, AC-7.12). Every figure is
 * `answer.kpis`, computed by the server at `asOf`; they have a FIXED meaning (the followers against a snapshot at least 7 days old,
 * the 7 days of views and of saves plus shares), identical for every period, and the page says so in each title, in the line under
 * the tiles and in the period's hint. A figure with nothing behind it is a dash, never 0.
 */
export default function KpiCards({ answer }: { answer: MetricsView }) {
  const { followers, views7d, savesShares7d } = answer.kpis
  const dash = strings.common.dash

  let trend: ReactNode
  let trendClass = 'text-soft'
  if (followers.latest === null) trend = t.noMeasure
  else if (followers.change7d === null || followers.baselineAt === null) trend = t.trendLater
  else {
    const since = formatDate(followers.baselineAt)
    if (followers.change7d > 0) {
      trend = t.up(signedNumber(followers.change7d), since)
      trendClass = 'text-grn-text'
    } else if (followers.change7d < 0) {
      trend = t.down(signedNumber(followers.change7d), since)
      trendClass = 'text-red-text'
    } else trend = t.flat(since)
  }

  return (
    <div className="mb-4" data-testid="social-kpis">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiTile
          title={t.followers}
          figure={followers.latest === null ? dash : formatNumber(followers.latest)}
          testId="social-kpi-followers"
        >
          <span className={trendClass}>{trend}</span>
        </KpiTile>
        <KpiTile
          title={t.views}
          figure={views7d.mediaCount === 0 ? dash : formatNumber(views7d.total)}
          testId="social-kpi-views"
        >
          {views7d.mediaCount === 0 ? t.noMedia : t.fromMedia(views7d.mediaCount)}
        </KpiTile>
        <KpiTile
          title={t.savesShares}
          figure={savesShares7d.mediaCount === 0 ? dash : formatNumber(savesShares7d.total)}
          testId="social-kpi-saves-shares"
        >
          {savesShares7d.mediaCount === 0 ? t.noMedia : t.sameMedia(savesShares7d.mediaCount)}
        </KpiTile>
      </div>
      <p className="mt-2 text-xs text-soft" data-testid="social-kpi-as-of">
        {t.asOf(formatDateTime(answer.asOf))} {t.fixedNote}
      </p>
    </div>
  )
}
