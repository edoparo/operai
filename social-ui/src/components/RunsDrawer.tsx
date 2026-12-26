import {
  Banner,
  DataTable,
  Drawer,
  SkeletonRows,
  StatePanel,
  StatusBadge,
  VisuallyHidden,
  formatDateTime,
  formatDuration,
} from '@operai/ui'
import type { DataTableColumn } from '@operai/ui'
import { useLoadedResource } from '../hooks/useLoadedResource'
import { RUN_STATUS } from '../lib/runStatus'
import { getRuns } from '../lib/syncApi'
import type { AccountView, RunView } from '../lib/types'
import { strings } from '../strings'

const t = strings.runs

const count = (value: number | null) => (value === null ? strings.common.dash : String(value))

const COLUMNS: DataTableColumn<RunView>[] = [
  {
    id: 'started',
    header: t.col.started,
    rowHeader: true,
    render: (run) => formatDateTime(run.startedAt),
  },
  { id: 'trigger', header: t.col.trigger, render: (run) => t.trigger[run.trigger] },
  {
    id: 'outcome',
    header: t.col.outcome,
    render: (run) => (
      <div className="flex flex-col items-start gap-1">
        <StatusBadge status={RUN_STATUS[run.outcome]}>{t.outcome[run.outcome]}</StatusBadge>
        {run.outcome === 'interrupted' && <span className="text-xs text-soft">{t.interruptedNote}</span>}
      </div>
    ),
  },
  {
    id: 'duration',
    header: t.col.duration,
    numeric: true,
    render: (run) =>
      run.endedAt === null
        ? strings.common.dash
        : formatDuration(Math.max(0, Date.parse(run.endedAt) - Date.parse(run.startedAt)), { style: 'clock' }),
  },
  { id: 'media', header: t.col.media, numeric: true, render: (run) => count(run.mediaSeen) },
  { id: 'stories', header: t.col.stories, numeric: true, render: (run) => count(run.storiesSeen) },
  { id: 'snapshots', header: t.col.snapshots, numeric: true, render: (run) => count(run.snapshotsWritten) },
  { id: 'skipped', header: t.col.skipped, numeric: true, render: (run) => count(run.mediaSkipped) },
  {
    id: 'problem',
    header: t.col.problem,
    render: (run) => {
      if (run.errorCode === null && run.warningCode === null) return strings.common.dash
      const sentence =
        run.errorCode !== null && Object.hasOwn(strings.runError, run.errorCode)
          ? strings.runError[run.errorCode]
          : null
      return (
        <div className="flex flex-col items-start gap-1">
          {run.errorCode !== null && (
            <span>
              <span className="font-mono">{run.errorCode}</span>
              {sentence !== null && <span className="block text-xs text-soft">{sentence}</span>}
            </span>
          )}
          {run.warningCode !== null && (
            <span>
              <span className="font-mono">{run.warningCode}</span>
              <span className="block text-xs text-soft">{strings.sync.warning[run.warningCode]}</span>
            </span>
          )}
        </div>
      )
    },
  },
]

/**
 * RunsDrawer — the account's last 20 runs, newest first (design S5; AC-4.14, AC-7.10): `GET /v1/accounts/{id}/runs`, read when it
 * opens. Loading is a skeleton, no runs a `StatePanel`, a failure a warning with Retry. Who asked for a manual run is never shown.
 * The `Drawer` returns focus to the control that opened it.
 */
export default function RunsDrawer({ account, onClose }: { account: AccountView; onClose: () => void }) {
  const runs = useLoadedResource(() => getRuns(account.id))
  let body
  if (runs.status === 'loading') {
    body = (
      <div data-testid="social-runs-loading">
        <VisuallyHidden live role="status">
          {t.loading}
        </VisuallyHidden>
        <SkeletonRows rows={5} actions={0} />
      </div>
    )
  } else if (runs.status === 'error' || runs.status === 'forbidden') {
    body = (
      <Banner tone="warning" onRetry={runs.reload} retryLabel={strings.common.retry} data-testid="social-runs-error">
        {t.loadError}
      </Banner>
    )
  } else if (runs.data.length === 0) {
    body = <StatePanel title={t.empty} testId="social-runs-empty" />
  } else {
    body = (
      <DataTable
        caption={t.caption}
        columns={COLUMNS}
        rows={runs.data}
        getRowKey={(run) => run.id}
        testId="social-runs-table"
      />
    )
  }
  return (
    <Drawer
      title={t.title(strings.accounts.handle(account.username))}
      description={t.caption}
      onClose={onClose}
      closeLabel={strings.common.close}
      testIdPrefix="social-runs-drawer"
    >
      {body}
    </Drawer>
  )
}
