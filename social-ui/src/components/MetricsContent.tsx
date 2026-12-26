import { useEffect, useState } from 'react'
import { LoadFailure, Loading } from './LoadState'
import { useMetrics } from '../hooks/useMetrics'
import { codeOf, statusOf } from '../lib/errors'
import type { AccountView, MetricsRow, PeriodDays } from '../lib/types'
import { strings } from '../strings'
import DetailDrawer from './DetailDrawer'
import KpiCards from './KpiCards'
import MediaCard from './MediaCard'
import SyncCard from './SyncCard'
import TokenBanners from './TokenBanners'

/**
 * MetricsContent — everything of the Metrics page that is about ONE account (design F7, S3): the lead line, the token banners, the
 * Sync card, the three KPI tiles and the media card. The page keys it by the account id, so a late answer of the account that was
 * on screen before can never paint (AC-7.1: every figure is about the chosen account only).
 *
 * The read is `useMetrics`; its failures are drawn as the design says: with no answer at all the common ladder replaces the figures
 * (the banners, the Sync card and the header stay), with an answer held a failed period read is a warning inside the media card
 * and the KPIs stay. Banners are for EVERY account needing attention, the chosen one's first from the freshest read (R-D20). A row's
 * date opens the media's detail drawer (T17).
 */
export default function MetricsContent({
  account,
  accounts,
  period,
  onPeriod,
  enabled,
  canManage,
  configured,
  onReconnect,
  reloadAccounts,
}: {
  account: AccountView
  accounts: readonly AccountView[]
  period: PeriodDays
  onPeriod: (period: PeriodDays) => void
  /** False while the address still holds a period this build corrected: no request is made before it is fixed. */
  enabled: boolean
  canManage: boolean
  configured: boolean
  onReconnect: (account: AccountView) => void
  reloadAccounts: () => void
}) {
  const metrics = useMetrics(account.id, period, enabled)
  const { answer, error } = metrics
  // The media whose detail is open: the row as the table held it when it was chosen, which the drawer keeps (design S4).
  const [opened, setOpened] = useState<MetricsRow | null>(null)

  // A 404 on the account: the page's list is older than the server's. Read the accounts again; the page falls back if it is gone.
  const missing = statusOf(error) === 404 && codeOf(error) === 'account_not_found'
  useEffect(() => {
    if (missing) reloadAccounts()
  }, [missing, reloadAccounts])

  const bannerAccounts = accounts.map((candidate) =>
    candidate.id === account.id && answer !== null ? answer.account : candidate,
  )
  const current = answer !== null && answer.periodDays === period
  // The lead names the period of the answer it counts; while another period loads it says so, and after a failed read of the
  // chosen period it says nothing (the older answer's count would sit under the new label). The first read has its own status line.
  const lead =
    answer === null
      ? ''
      : current
        ? strings.metrics.lead(answer.media.length, answer.periodDays)
        : error === null
          ? strings.period.loading(period)
          : ''

  return (
    <div data-testid={`social-metrics-${account.id}`}>
      {lead !== '' && (
        <p className="mb-4 text-sm text-soft" data-testid="social-metrics-lead">
          {lead}
        </p>
      )}
      <TokenBanners
        accounts={bannerAccounts}
        chosenId={account.id}
        canManage={canManage}
        configured={configured}
        onReconnect={onReconnect}
      />
      <SyncCard
        account={account}
        onFinished={() => {
          reloadAccounts()
          metrics.reload()
        }}
        onAccountChanged={reloadAccounts}
      />
      {answer === null ? (
        error === null ? (
          <Loading label={strings.metrics.loading} />
        ) : (
          <LoadFailure error={error} onRetry={metrics.reload} message={strings.common.loadError} />
        )
      ) : (
        <>
          <KpiCards answer={answer} />
          <MediaCard
            period={period}
            onPeriod={onPeriod}
            answer={answer}
            failed={error !== null}
            onRetry={metrics.reload}
            onOpen={setOpened}
            periodNote={metrics.note}
          />
          {opened !== null && <DetailDrawer row={opened} onClose={() => setOpened(null)} />}
        </>
      )}
    </div>
  )
}
