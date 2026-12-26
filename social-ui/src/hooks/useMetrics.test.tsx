/**
 * @vitest-environment jsdom
 *
 * useMetrics (specs/20261222-postforge design F7, F7c, plan R-D18; AC-7.1, AC-7.12): the read of one account's `/metrics` for the
 * chosen period. The hook's own contract — what is read when, what paints, what is announced, which failure is shown — is asserted
 * here with the read replaced by a gate the test opens, because the page-level tests cannot tell "no request" from "a request that
 * was cancelled before it left" (the read waits a timer tick).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { PERIOD_SETTLE_MS, useMetrics } from './useMetrics'
import type { MetricsView, PeriodDays } from '../lib/types'
import { accountView, metricsRow, metricsView } from '../test-support/fakeApi'
import { strings } from '../strings'

const { getMetrics } = vi.hoisted(() => ({ getMetrics: vi.fn() }))
vi.mock('../lib/metricsApi', () => ({ getMetrics }))

interface Gate {
  accountId: string
  period: PeriodDays
  signal: AbortSignal | undefined
  resolve: (view: MetricsView) => void
  reject: (error: unknown) => void
}
let gates: Gate[] = []

beforeEach(() => {
  vi.useFakeTimers()
  gates = []
  getMetrics.mockReset()
  getMetrics.mockImplementation(
    (accountId: string, period: PeriodDays, options?: { signal?: AbortSignal }) =>
      new Promise<MetricsView>((resolve, reject) => {
        gates.push({ accountId, period, signal: options?.signal, resolve, reject })
      }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const view = (periodDays: PeriodDays, mediaCount = 1): MetricsView =>
  metricsView({
    periodDays,
    account: accountView(),
    media: Array.from({ length: mediaCount }, (_, index) => metricsRow({ id: `m_${periodDays}_${index}` })),
  })

/** Runs the timers that are due `ms` from now and lets the promises they started settle. */
const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const settle = (gate: Gate, answer: MetricsView) => act(async () => void gate.resolve(answer))
const fail = (gate: Gate, error: unknown) => act(async () => void gate.reject(error))

describe('when a read is made', () => {
  it('makes no read while it is disabled (an address this build corrects is read only once fixed), and reads when it is enabled', async () => {
    const { result, rerender } = renderHook(({ on }) => useMetrics('acc_1', 60, on), { initialProps: { on: false } })
    await tick(PERIOD_SETTLE_MS * 4)
    expect(getMetrics).not.toHaveBeenCalled()
    expect(result.current.answer).toBeNull()
    expect(result.current.error).toBeNull()
    rerender({ on: true })
    await tick(0)
    expect(getMetrics).toHaveBeenCalledTimes(1)
    expect(getMetrics).toHaveBeenCalledWith('acc_1', 60, expect.anything())
  })

  it('reads by default, and starts the first read, a Retry and a refresh at once, but waits out the settle delay for a changed period', async () => {
    const { result, rerender } = renderHook(({ period }) => useMetrics('acc_1', period), {
      initialProps: { period: 60 as PeriodDays },
    })
    await tick(0)
    expect(gates).toHaveLength(1)
    await settle(gates[0], view(60))

    act(() => result.current.reload())
    await tick(0)
    expect(gates).toHaveLength(2)
    await settle(gates[1], view(60))

    rerender({ period: 90 })
    await tick(PERIOD_SETTLE_MS - 1)
    expect(gates).toHaveLength(2)
    await tick(1)
    expect(gates).toHaveLength(3)
    expect(gates[2].period).toBe(90)
  })

  it('reads again for each reload, with the account and period it was given', async () => {
    const { result } = renderHook(() => useMetrics('acc_7', 30))
    await tick(0)
    await settle(gates[0], view(30))
    act(() => result.current.reload())
    await tick(0)
    act(() => result.current.reload())
    await tick(0)
    expect(gates.map((gate) => [gate.accountId, gate.period])).toEqual([
      ['acc_7', 30],
      ['acc_7', 30],
      ['acc_7', 30],
    ])
  })
})

describe('the last choice wins', () => {
  it('cancels the read of a period left behind, and never paints its late answer or its late failure', async () => {
    const { result, rerender } = renderHook(({ period }) => useMetrics('acc_1', period), {
      initialProps: { period: 60 as PeriodDays },
    })
    await tick(0)
    const first = gates[0]
    expect(first.signal?.aborted).toBe(false)
    rerender({ period: 90 })
    expect(first.signal?.aborted).toBe(true)
    await tick(PERIOD_SETTLE_MS)
    await settle(first, view(60))
    expect(result.current.answer).toBeNull()
    await fail(first, new Error('late'))
    expect(result.current.error).toBeNull()
    await settle(gates[1], view(90, 2))
    expect(result.current.answer?.periodDays).toBe(90)
  })

  it('never lets the late failure of a cancelled read stand as the failure of the same period asked again', async () => {
    const { result, rerender } = renderHook(({ period }) => useMetrics('acc_1', period), {
      initialProps: { period: 60 as PeriodDays },
    })
    await tick(0)
    rerender({ period: 90 })
    rerender({ period: 60 })
    await tick(PERIOD_SETTLE_MS)
    expect(gates).toHaveLength(2)
    await fail(gates[0], new Error('late, cancelled'))
    expect(result.current.error).toBeNull()
    await settle(gates[1], view(60))
    expect(result.current.answer?.periodDays).toBe(60)
    expect(result.current.error).toBeNull()
  })

  it('cancels the read in flight on unmount', async () => {
    const { unmount } = renderHook(() => useMetrics('acc_1', 60))
    await tick(0)
    expect(gates[0].signal?.aborted).toBe(false)
    unmount()
    expect(gates[0].signal?.aborted).toBe(true)
  })
})

describe('the period note (AC-7.12): one polite sentence when a period change has just settled', () => {
  it('says nothing on the first load, nor on a reload of the same period; says how many media after a change of period', async () => {
    const { result, rerender } = renderHook(({ period }) => useMetrics('acc_1', period), {
      initialProps: { period: 60 as PeriodDays },
    })
    await tick(0)
    await settle(gates[0], view(60, 3))
    expect(result.current.answer?.media).toHaveLength(3)
    expect(result.current.note).toBeNull()

    rerender({ period: 90 })
    await tick(PERIOD_SETTLE_MS)
    await settle(gates[1], view(90, 4))
    expect(result.current.note).toBe(strings.period.showing(4, 90))

    act(() => result.current.reload())
    await tick(0)
    await settle(gates[2], view(90, 4))
    expect(result.current.note).toBeNull()
  })
})

describe('the error is the CURRENT period and attempt’s only', () => {
  it('shows a failure, clears it while Retry reads again, and keeps the answer held', async () => {
    const boom = new Error('boom')
    const { result } = renderHook(() => useMetrics('acc_1', 60))
    await tick(0)
    await settle(gates[0], view(60))
    act(() => result.current.reload())
    await tick(0)
    await fail(gates[1], boom)
    expect(result.current.error).toBe(boom)
    expect(result.current.answer?.periodDays).toBe(60)

    act(() => result.current.reload())
    // The Retry is in flight: the older failure is gone from the screen.
    expect(result.current.error).toBeNull()
    await tick(0)
    expect(result.current.error).toBeNull()
    await settle(gates[2], view(60))
    expect(result.current.error).toBeNull()
  })

  it('never shows the failure of one period under another period being read', async () => {
    const boom = new Error('boom')
    const { result, rerender } = renderHook(({ period }) => useMetrics('acc_1', period), {
      initialProps: { period: 60 as PeriodDays },
    })
    await tick(0)
    await fail(gates[0], boom)
    expect(result.current.error).toBe(boom)
    rerender({ period: 30 })
    expect(result.current.error).toBeNull()
    await tick(PERIOD_SETTLE_MS)
    expect(result.current.error).toBeNull()
    await settle(gates[1], view(30))
    expect(result.current.error).toBeNull()
    // Back to the period that failed: it was not read again, so nothing says it failed now.
    rerender({ period: 60 })
    expect(result.current.error).toBeNull()
  })
})
