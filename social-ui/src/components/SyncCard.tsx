import { useId, useState } from 'react'
import { Banner, Button, Card, StatusBadge, VisuallyHidden, formatDateTime, formatTime } from '@operai/ui'
import { useSync } from '../hooks/useSync'
import { RUN_STATUS } from '../lib/runStatus'
import type { AccountView } from '../lib/types'
import { strings } from '../strings'
import RunsDrawer from './RunsDrawer'

const t = strings.sync

/**
 * SyncCard — the account's last run, **Sync now** and **Recent runs** (design F9, S3; AC-4.12, AC-4.13, AC-7.10).
 *
 * Sync now is `aria-disabled` (reachable by keyboard, never `disabled`) and described by a visible reason line while a run is in
 * progress, the account is disconnected or the manual sync is throttled; the server still decides every start. Every `social:access`
 * holder sees it (AC-8.5). The result is followed by polling the run (`useSync`) and announced in a polite region; when it ends the
 * page reads the account and the metrics again.
 */
export default function SyncCard({
  account,
  onFinished,
  onAccountChanged,
}: {
  account: AccountView
  onFinished: () => void
  onAccountChanged: () => void
}) {
  const sync = useSync(account, { onFinished, onAccountChanged })
  const [runsOpen, setRunsOpen] = useState(false)
  const reasonId = useId()
  const { lastRun } = account

  const reason =
    sync.block === 'disconnected'
      ? t.reason.disconnected
      : sync.block === 'running'
        ? t.reason.running
        : sync.block === 'throttled' && sync.throttledUntil !== null
          ? t.reason.throttled(formatTime(new Date(sync.throttledUntil)))
          : null

  const errorCode = lastRun?.outcome === 'failed' ? lastRun.errorCode : null
  const errorSentence =
    errorCode !== null && Object.hasOwn(strings.runError, errorCode) ? strings.runError[errorCode] : null

  return (
    <Card title={t.title} className="mb-4" data-testid="social-sync-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1" data-testid="social-sync-last">
          {lastRun === null ? (
            <p>{t.never}</p>
          ) : (
            <>
              <p className="flex flex-wrap items-center gap-2">
                <StatusBadge status={RUN_STATUS[lastRun.outcome]}>{strings.runs.outcome[lastRun.outcome]}</StatusBadge>
                <span>{t.last(formatDateTime(lastRun.endedAt ?? lastRun.startedAt))}</span>
              </p>
              {lastRun.mediaSeen !== null && lastRun.storiesSeen !== null && lastRun.snapshotsWritten !== null && (
                <p className="text-sm text-soft">
                  {t.counts(lastRun.mediaSeen, lastRun.storiesSeen, lastRun.snapshotsWritten)}
                </p>
              )}
              {errorCode !== null && (
                <p className="text-sm" data-testid="social-sync-error">
                  {t.failedLast} {errorSentence !== null && <span>{errorSentence} </span>}
                  <span className="font-mono">{errorCode}</span>
                </p>
              )}
              {lastRun.warningCode === 'stories_unavailable' && (
                <p className="text-sm text-soft" data-testid="social-sync-warning">
                  {t.warning.stories_unavailable}
                </p>
              )}
            </>
          )}
          <p className="text-sm text-soft">{t.hint}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            busy={sync.starting}
            aria-disabled={sync.block !== null ? true : undefined}
            aria-describedby={reason !== null ? reasonId : undefined}
            onClick={sync.start}
            data-testid="social-sync-now"
          >
            {sync.starting ? t.busy : t.now}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => setRunsOpen(true)}
            data-testid="social-runs-open"
          >
            {strings.runs.open}
          </Button>
        </div>
      </div>
      {reason !== null && (
        <p id={reasonId} className="mt-2 text-sm" data-testid="social-sync-reason">
          {reason}
        </p>
      )}
      <VisuallyHidden live data-testid="social-sync-status">
        {sync.note ?? ''}
      </VisuallyHidden>
      {sync.startError !== null && (
        <Banner tone="warning" className="mt-3" data-testid="social-sync-start-error">
          {sync.startError}
        </Banner>
      )}
      {sync.pollFailed && (
        <Banner
          tone="warning"
          className="mt-3"
          onRetry={sync.retryPoll}
          retryLabel={strings.common.retry}
          data-testid="social-sync-poll-error"
        >
          {t.pollFailed}
        </Banner>
      )}
      {sync.stale && (
        <Banner tone="info" className="mt-3" live="polite" data-testid="social-sync-stale">
          {t.stale}
        </Banner>
      )}
      {runsOpen && <RunsDrawer account={account} onClose={() => setRunsOpen(false)} />}
    </Card>
  )
}
