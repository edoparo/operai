import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { getRun, startSync } from '../lib/syncApi'
import type { AccountView } from '../lib/types'
import { strings } from '../strings'

/** The poll's pace and its bound (design F9): every 3 s; still running after 25 minutes it stops and points to Recent runs. */
export const POLL_MS = 3000
export const STALE_MS = 25 * 60 * 1000
const MAX_POLL_FAILURES = 3

/** Why Sync now is not available, or null when it is (design F9). In this order of precedence. */
export type SyncBlock = 'disconnected' | 'running' | 'throttled' | null

const instantOf = (iso: string | null): number => {
  if (iso === null) return 0
  const time = Date.parse(iso)
  return Number.isNaN(time) ? 0 : time
}

/**
 * useSync — Sync now, and following a run to its end (design F9; AC-4.12, AC-7.10, plan R-B2).
 *
 * POLLING IS DRIVEN BY THE ACCOUNT'S LIVE LEASE, not by the click: whenever `account.sync.runningRunId` is set (this person's run,
 * another person's or the scheduler's, at page load or after a re-read) the page polls `GET /v1/runs/{id}` every 3 s until the run no
 * longer reads `running`. An `interrupted` read stops the poll too: it is not `running`, and nothing will change it. A click that
 * starts a run follows it from the 202's id at once. A run that ended is remembered, so the account still saying it was running
 * (until it is read again) never restarts a poll. When a run ends, `onFinished` asks the page to read the account and the metrics
 * again.
 *
 * Sync now is unavailable, with its reason, only for: a disconnected account, a run in progress (`runningRunId`, or this person's
 * POST in flight) or a throttle (`nextManualAt`, or the `nextPossibleAt` of a 429), in that order. Refusals of the start are not
 * errors: `sync_in_progress` follows that run, `sync_throttled` sets the throttle, `account_disconnected` reads the accounts again.
 * The throttle ends at its time by one timeout against the browser clock; a skewed clock costs a refused click or a late re-enable,
 * never a double sync (the server decides).
 */
export function useSync(account: AccountView, handlers: { onFinished: () => void; onAccountChanged: () => void }) {
  const [starting, setStarting] = useState(false)
  const [localRunId, setLocalRunId] = useState<string | null>(null)
  const [finishedIds, setFinishedIds] = useState<readonly string[]>([])
  const [throttleIso, setThrottleIso] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [pollFailedFor, setPollFailedFor] = useState<string | null>(null)
  const [staleFor, setStaleFor] = useState<string | null>(null)
  const [epoch, setEpoch] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  const candidate = localRunId ?? account.sync.runningRunId
  const pollId = candidate !== null && !finishedIds.includes(candidate) ? candidate : null

  const throttledUntil = Math.max(instantOf(throttleIso), instantOf(account.sync.nextManualAt))
  const throttled = throttledUntil > now

  // The clock is read when a throttle appears or moves (a stale `now` could count a long wait), then once more at its end.
  useEffect(() => {
    if (throttledUntil === 0) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    Promise.resolve().then(() => {
      if (cancelled) return
      const current = Date.now()
      setNow(current)
      if (throttledUntil > current) timer = setTimeout(() => setNow(Date.now()), throttledUntil - current + 50)
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [throttledUntil])

  useEffect(() => {
    if (pollId === null) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    const began = Date.now()

    const schedule = () => {
      timer = setTimeout(poll, POLL_MS)
    }
    const poll = () => {
      getRun(pollId)
        .then((run) => {
          if (cancelled) return
          failures = 0
          if (run.outcome === 'running') {
            if (Date.now() - began >= STALE_MS) setStaleFor(pollId)
            else schedule()
            return
          }
          setFinishedIds((ids) => [...ids, pollId])
          setLocalRunId(null)
          setNote(run.outcome === 'ok' ? strings.sync.finishedOk : strings.sync.finishedFailed)
          handlersRef.current.onFinished()
        })
        .catch(() => {
          if (cancelled) return
          failures += 1
          if (failures >= MAX_POLL_FAILURES) setPollFailedFor(pollId)
          else schedule()
        })
    }
    schedule()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [pollId, epoch])

  const block: SyncBlock =
    account.token.state === 'disconnected'
      ? 'disconnected'
      : starting || pollId !== null
        ? 'running'
        : throttled
          ? 'throttled'
          : null

  const start = () => {
    if (block !== null) return
    setStarting(true)
    setStartError(null)
    startSync(account.id)
      .then((run) => {
        setStarting(false)
        setLocalRunId(run.id)
        setNote(strings.sync.started)
        handlersRef.current.onAccountChanged()
      })
      .catch((error: unknown) => {
        setStarting(false)
        if (error instanceof ApiError && error.code === 'sync_in_progress' && typeof error.extras.runId === 'string') {
          setLocalRunId(error.extras.runId)
        } else if (
          error instanceof ApiError &&
          error.code === 'sync_throttled' &&
          typeof error.extras.nextPossibleAt === 'string'
        ) {
          setThrottleIso(error.extras.nextPossibleAt)
        } else if (error instanceof ApiError && error.code === 'account_disconnected') {
          handlersRef.current.onAccountChanged()
        } else {
          setStartError(errorMessage(error) || strings.sync.startFailed)
        }
      })
  }

  return {
    block,
    starting,
    note,
    startError,
    throttledUntil: throttled ? throttledUntil : null,
    pollFailed: pollId !== null && pollFailedFor === pollId,
    stale: pollId !== null && staleFor === pollId,
    start,
    /** Retry after the poll gave up: polls the same run again. */
    retryPoll: () => {
      setPollFailedFor(null)
      setStaleFor(null)
      setEpoch((current) => current + 1)
    },
  }
}
