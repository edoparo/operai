/**
 * syncApi — Sync now and the runs (specs/20261222-postforge plan § API contracts, AC-4.12 to AC-4.14, AC-7.10).
 *
 *   POST /v1/accounts/{id}/sync       202 { run }; 409 `sync_in_progress` { runId }; 429 `sync_throttled` { nextPossibleAt };
 *                                     409 `account_disconnected`
 *   GET  /v1/runs/{id}                200 RunView (`running` / `interrupted` are derived from the account's live lease, R-B2)
 *   GET  /v1/accounts/{id}/runs       200 { runs: RunView[] } newest first, at most 20
 */
import { ApiError, getJson, sendJson } from './api'
import type { RunView } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const OUTCOMES = new Set(['running', 'ok', 'failed', 'interrupted'])
const TRIGGERS = new Set(['scheduled', 'manual', 'import'])
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** Reads a run; one with no id, no start or an outcome this build does not know is not a run (null). */
export function readRun(value: unknown): RunView | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.startedAt !== 'string' ||
    typeof value.outcome !== 'string' ||
    !OUTCOMES.has(value.outcome)
  ) {
    return null
  }
  return {
    id: value.id,
    accountId: text(value.accountId) ?? '',
    trigger: (typeof value.trigger === 'string' && TRIGGERS.has(value.trigger)
      ? value.trigger
      : 'scheduled') as RunView['trigger'],
    startedAt: value.startedAt,
    endedAt: text(value.endedAt),
    outcome: value.outcome as RunView['outcome'],
    mediaSeen: count(value.mediaSeen),
    storiesSeen: count(value.storiesSeen),
    snapshotsWritten: count(value.snapshotsWritten),
    mediaSkipped: count(value.mediaSkipped),
    thumbnailsStored: count(value.thumbnailsStored),
    warningCode: value.warningCode === 'stories_unavailable' ? 'stories_unavailable' : null,
    errorCode: text(value.errorCode),
  }
}

const unreadable = () => new ApiError({ status: 502, title: 'Unreadable answer' })

/** `POST /v1/accounts/{id}/sync` (AC-4.12): the run that was started. */
export async function startSync(accountId: string): Promise<RunView> {
  const body = await sendJson<unknown>(`/v1/accounts/${encodeURIComponent(accountId)}/sync`, 'POST')
  const run = isRecord(body) ? readRun(body.run) : null
  if (run === null) throw unreadable()
  return run
}

/** `GET /v1/runs/{id}`: one run, to poll it. */
export async function getRun(id: string, init?: RequestInit): Promise<RunView> {
  const run = readRun(await getJson<unknown>(`/v1/runs/${encodeURIComponent(id)}`, init))
  if (run === null) throw unreadable()
  return run
}

/** `GET /v1/accounts/{id}/runs` (AC-4.14): the recent runs, newest first, in the server's order. */
export async function getRuns(accountId: string, init?: RequestInit): Promise<RunView[]> {
  const body = await getJson<unknown>(`/v1/accounts/${encodeURIComponent(accountId)}/runs`, init)
  const list = isRecord(body) && Array.isArray(body.runs) ? body.runs : []
  return list.flatMap((item) => {
    const run = readRun(item)
    return run === null ? [] : [run]
  })
}
