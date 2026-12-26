import { useEffect, useRef, useState } from 'react'
import { getMetrics } from '../lib/metricsApi'
import type { MetricsView, PeriodDays } from '../lib/types'
import { strings } from '../strings'

/**
 * How long the address must stay on a period before its answer is read (design F7c, plan R-D18): a closed native `select` fires
 * `change` on every arrow key in Chromium and Firefox, and each value passed over would otherwise be a read. The address follows
 * at once; only the READ waits. The first read of a page, a Retry and the refresh after a sync start at once.
 */
export const PERIOD_SETTLE_MS = 250

interface MetricsState {
  answer: MetricsView | null
  /** The failed read, tied to the (period, retry) it was for so a later choice never shows an older failure. */
  failed: { attempt: string; error: unknown } | null
  note: string | null
}

/**
 * useMetrics — the read of one account's `/metrics` for the chosen period (specs/20261222-postforge F7, F7c, R-D18).
 *
 * The page below it is keyed by the account id, so one hook instance only ever reads one account and a late answer of another can
 * never paint. Within the account an answer is painted only when it is still the one asked for: a period changed meanwhile cancels
 * the earlier read (the last choice wins). The answer held stays on screen while the next loads (the KPIs are identical for every
 * period); the page decides, by `answer.periodDays`, whether its rows may be drawn.
 *
 *   answer  the last answer read, of any period (null before the first)
 *   error   what the read for the CURRENT period failed with, else null
 *   note    one polite sentence when a period change has just settled ("Showing 41 media from the last 90 days")
 *   reload  read the current period again (Retry; the refresh after a sync): the held answer stays on screen
 */
export function useMetrics(accountId: string, period: PeriodDays, enabled = true) {
  const [token, setToken] = useState(0)
  const [state, setState] = useState<MetricsState>({ answer: null, failed: null, note: null })
  const lastPeriod = useRef<PeriodDays | null>(null)
  const attempt = `${period}.${token}`

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const controller = new AbortController()
    const changed = lastPeriod.current !== null && lastPeriod.current !== period
    lastPeriod.current = period
    const timer = setTimeout(
      () => {
        getMetrics(accountId, period, { signal: controller.signal })
          .then((answer) => {
            if (cancelled) return
            setState((previous) => ({
              answer,
              failed: null,
              note:
                previous.answer !== null && previous.answer.periodDays !== answer.periodDays
                  ? strings.period.showing(answer.media.length, answer.periodDays)
                  : null,
            }))
          })
          .catch((error: unknown) => {
            if (cancelled) return
            setState((previous) => ({ ...previous, failed: { attempt, error } }))
          })
      },
      changed ? PERIOD_SETTLE_MS : 0,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [accountId, period, token, enabled, attempt])

  return {
    answer: state.answer,
    error: state.failed !== null && state.failed.attempt === attempt ? state.failed.error : null,
    note: state.note,
    reload: () => setToken((current) => current + 1),
  }
}
