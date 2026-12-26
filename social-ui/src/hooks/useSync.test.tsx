/**
 * @vitest-environment jsdom
 *
 * useSync on its own (design F9; AC-4.12, AC-4.13, AC-7.10, plan R-B2): the poll, its bounds, the refusals of the start and the throttle,
 * with the clock fully frozen (no `shouldAdvanceTime`), so every boundary is exact. `SyncCard.test.tsx` covers the same hook through
 * the real frame; these are the cases that only an exact clock or a counted call can tell apart.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { ApiError } from '../lib/api'
import { accountView, runView } from '../test-support/fakeApi'
import type { AccountView, RunView } from '../lib/types'
import { POLL_MS, STALE_MS, useSync } from './useSync'

const { getRun, startSync } = vi.hoisted(() => ({ getRun: vi.fn(), startSync: vi.fn() }))
vi.mock('../lib/syncApi', () => ({ getRun, startSync }))

const NOW = new Date('2026-12-22T14:10:00.000Z')

beforeEach(() => {
  getRun.mockReset()
  startSync.mockReset()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
})

const running = (id = 'run_1'): RunView => runView({ id, outcome: 'running', endedAt: null })
const done = (id = 'run_1'): RunView => runView({ id, outcome: 'ok' })
const accountRunning = (id: string | null): AccountView =>
  accountView({ sync: { runningRunId: id, nextManualAt: null } })
const accountThrottled = (at: number | null): AccountView =>
  accountView({ sync: { runningRunId: null, nextManualAt: at === null ? null : new Date(at).toISOString() } })

const handlers = () => ({ onFinished: vi.fn(), onAccountChanged: vi.fn() })
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))

function mount(account: AccountView, h = handlers()) {
  const hook = renderHook(
    ({ current, hs }: { current: AccountView; hs: ReturnType<typeof handlers> }) => useSync(current, hs),
    { initialProps: { current: account, hs: h } },
  )
  return { ...hook, h }
}
const start = (result: { current: ReturnType<typeof useSync> }) =>
  act(async () => {
    result.current.start()
    await vi.advanceTimersByTimeAsync(0)
  })

describe('the poll', () => {
  it('reads no run while nothing is running', async () => {
    const { result } = mount(accountRunning(null))
    await advance(10 * POLL_MS)
    expect(getRun).not.toHaveBeenCalled()
    expect(result.current.block).toBeNull()
    expect(result.current.stale).toBe(false)
    expect(result.current.pollFailed).toBe(false)
  })

  it('reads the running run every POLL_MS, is blocked as running meanwhile, and says nothing is stale before the bound', async () => {
    getRun.mockResolvedValue(running())
    const { result } = mount(accountRunning('run_1'))
    expect(result.current.block).toBe('running')
    await advance(POLL_MS - 1)
    expect(getRun).not.toHaveBeenCalled()
    await advance(1)
    expect(getRun).toHaveBeenCalledTimes(1)
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(2)
    expect(result.current.stale).toBe(false)
  })

  it('on the end of the run tells the CURRENT handler once, notes it, stops, and does not restart on the account still saying running', async () => {
    getRun.mockResolvedValue(done())
    const first = handlers()
    const second = handlers()
    const account = accountRunning('run_1')
    const { result, rerender } = mount(account, first)
    rerender({ current: account, hs: second })
    await advance(POLL_MS)
    expect(second.onFinished).toHaveBeenCalledTimes(1)
    expect(first.onFinished).not.toHaveBeenCalled()
    expect(result.current.note).not.toBeNull()
    expect(result.current.block).toBeNull()
    // The account is read again and still says it runs (until the server catches up): no new poll.
    rerender({ current: accountRunning('run_1'), hs: second })
    await advance(5 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(1)
  })

  it("follows a later run the account reports after this person's own run ended", async () => {
    startSync.mockResolvedValue(running('run_1'))
    getRun.mockImplementation(async (id: string) => (id === 'run_1' ? done('run_1') : running(id)))
    const account = accountRunning(null)
    const { result, rerender, h } = mount(account)
    await start(result)
    await advance(POLL_MS)
    expect(h.onFinished).toHaveBeenCalledTimes(1)
    expect(getRun).toHaveBeenCalledTimes(1)
    rerender({ current: accountRunning('run_2'), hs: h })
    await advance(POLL_MS)
    expect(getRun).toHaveBeenLastCalledWith('run_2')
    expect(result.current.block).toBe('running')
  })

  it('marks the poll stale at exactly the bound, not a poll before it, and a retry clears it and polls again', async () => {
    getRun.mockResolvedValue(running())
    const { result } = mount(accountRunning('run_1'))
    await advance(STALE_MS - POLL_MS)
    expect(result.current.stale).toBe(false)
    await advance(POLL_MS)
    expect(result.current.stale).toBe(true)
    const reads = getRun.mock.calls.length
    await advance(2 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(reads)
    act(() => result.current.retryPoll())
    expect(result.current.stale).toBe(false)
    await advance(POLL_MS)
    expect(getRun.mock.calls.length).toBeGreaterThan(reads)
  })

  it('gives up after three failed reads in a row, and Retry clears that and reads again', async () => {
    getRun.mockRejectedValue(new Error('network'))
    const { result } = mount(accountRunning('run_1'))
    await advance(2 * POLL_MS)
    expect(result.current.pollFailed).toBe(false)
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(3)
    expect(result.current.pollFailed).toBe(true)
    await advance(3 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(3)
    getRun.mockResolvedValue(done())
    act(() => result.current.retryPoll())
    expect(result.current.pollFailed).toBe(false)
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(4)
  })

  it('Retry works every time: a second give-up is retried too', async () => {
    getRun.mockRejectedValue(new Error('network'))
    const { result } = mount(accountRunning('run_1'))
    await advance(3 * POLL_MS)
    expect(result.current.pollFailed).toBe(true)
    act(() => result.current.retryPoll())
    await advance(3 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(6)
    expect(result.current.pollFailed).toBe(true)
    act(() => result.current.retryPoll())
    expect(result.current.pollFailed).toBe(false)
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(7)
  })

  it('reads nothing more once the card is gone while the next read is still waiting', async () => {
    getRun.mockResolvedValue(running())
    const { unmount } = mount(accountRunning('run_1'))
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    await advance(5 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(1)
  })

  it('does nothing when a read answers after the card is gone', async () => {
    let resolve: (run: RunView) => void = () => undefined
    getRun.mockReturnValue(new Promise<RunView>((r) => (resolve = r)))
    const { unmount, h } = mount(accountRunning('run_1'))
    await advance(POLL_MS)
    unmount()
    await act(async () => resolve(done()))
    expect(h.onFinished).not.toHaveBeenCalled()
  })

  it('does not poll again when a read fails after the card is gone', async () => {
    let reject: (error: Error) => void = () => undefined
    getRun.mockReturnValue(new Promise<RunView>((_, r) => (reject = r)))
    const { unmount } = mount(accountRunning('run_1'))
    await advance(POLL_MS)
    unmount()
    await act(async () => reject(new Error('network')))
    await advance(5 * POLL_MS)
    expect(getRun).toHaveBeenCalledTimes(1)
  })
})

describe('Sync now and the refusals of the start (AC-4.12, AC-4.13)', () => {
  it('on success follows the run and asks for the accounts again, once', async () => {
    startSync.mockResolvedValue(running('run_7'))
    getRun.mockResolvedValue(running('run_7'))
    const { result, h } = mount(accountRunning(null))
    await start(result)
    expect(startSync).toHaveBeenCalledWith('acc_1')
    expect(h.onAccountChanged).toHaveBeenCalledTimes(1)
    expect(result.current.starting).toBe(false)
    expect(result.current.block).toBe('running')
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledWith('run_7')
  })

  it('a second start clears the error the first left', async () => {
    startSync.mockRejectedValueOnce(new ApiError({ status: 500, title: 'x', code: 'internal_error' }))
    const { result } = mount(accountRunning(null))
    await start(result)
    expect(result.current.startError).not.toBeNull()
    startSync.mockResolvedValue(running('run_8'))
    getRun.mockResolvedValue(running('run_8'))
    await start(result)
    expect(result.current.startError).toBeNull()
  })

  it('does not start while blocked', async () => {
    const { result } = mount(accountRunning('run_1'))
    getRun.mockResolvedValue(running())
    await start(result)
    expect(startSync).not.toHaveBeenCalled()
  })

  it('a 409 account_disconnected asks for the accounts again and shows no error', async () => {
    startSync.mockRejectedValue(new ApiError({ status: 409, title: 'x', code: 'account_disconnected' }))
    const { result, h } = mount(accountRunning(null))
    await start(result)
    expect(h.onAccountChanged).toHaveBeenCalledTimes(1)
    expect(result.current.startError).toBeNull()
  })

  it('a 409 sync_in_progress names the run to follow, with no error and no re-read of the accounts', async () => {
    startSync.mockRejectedValue(
      new ApiError({ status: 409, title: 'x', code: 'sync_in_progress', extras: { runId: 'run_3' } }),
    )
    getRun.mockResolvedValue(running('run_3'))
    const { result, h } = mount(accountRunning(null))
    await start(result)
    expect(result.current.startError).toBeNull()
    expect(result.current.block).toBe('running')
    expect(h.onAccountChanged).not.toHaveBeenCalled()
    await advance(POLL_MS)
    expect(getRun).toHaveBeenCalledWith('run_3')
  })

  it('a 429 sync_throttled names when to come back, with no error', async () => {
    const until = new Date(NOW.getTime() + 60_000)
    startSync.mockRejectedValue(
      new ApiError({
        status: 429,
        title: 'x',
        code: 'sync_throttled',
        extras: { nextPossibleAt: until.toISOString() },
      }),
    )
    const { result, h } = mount(accountRunning(null))
    await start(result)
    await settle()
    expect(result.current.startError).toBeNull()
    expect(result.current.block).toBe('throttled')
    expect(result.current.throttledUntil).toBe(until.getTime())
    expect(h.onAccountChanged).not.toHaveBeenCalled()
  })

  it.each([
    ['a sync_in_progress with no run id', new ApiError({ status: 409, title: 'x', code: 'sync_in_progress' })],
    [
      'a sync_in_progress whose run id is not text',
      new ApiError({ status: 409, title: 'x', code: 'sync_in_progress', extras: { runId: 7 } }),
    ],
    ['a sync_throttled with no time', new ApiError({ status: 429, title: 'x', code: 'sync_throttled' })],
    [
      'a sync_throttled whose time is not text',
      new ApiError({ status: 429, title: 'x', code: 'sync_throttled', extras: { nextPossibleAt: 5 } }),
    ],
    ['another problem', new ApiError({ status: 500, title: 'x', code: 'internal_error' })],
    ['a failure that is not a problem answer', new TypeError('network')],
  ])('says %s in the card, follows nothing and re-reads nothing', async (_name, failure) => {
    startSync.mockRejectedValue(failure)
    const { result, h } = mount(accountRunning(null))
    await start(result)
    await settle()
    expect(result.current.startError).not.toBeNull()
    expect(result.current.block).toBeNull()
    expect(h.onAccountChanged).not.toHaveBeenCalled()
    expect(getRun).not.toHaveBeenCalled()
  })

  it('a problem that is not sync_throttled is not a throttle, even when it carries a time', async () => {
    startSync.mockRejectedValue(
      new ApiError({
        status: 500,
        title: 'x',
        code: 'internal_error',
        extras: { nextPossibleAt: new Date(NOW.getTime() + 60_000).toISOString() },
      }),
    )
    const { result } = mount(accountRunning(null))
    await start(result)
    await settle()
    expect(result.current.startError).not.toBeNull()
    expect(result.current.block).toBeNull()
  })

  it('an unreadable nextPossibleAt blocks nothing and a stray run id on a sync_throttled is not followed', async () => {
    startSync.mockRejectedValue(
      new ApiError({
        status: 429,
        title: 'x',
        code: 'sync_throttled',
        extras: { runId: 'run_9', nextPossibleAt: 'not a date' },
      }),
    )
    const { result } = mount(accountRunning(null))
    await start(result)
    await settle()
    expect(getRun).not.toHaveBeenCalled()
    expect(result.current.block).toBeNull()
  })
})

describe('the throttle (AC-4.12)', () => {
  it('is over at the very instant it names, and on before it', async () => {
    const at = NOW.getTime()
    const { result } = mount(accountThrottled(at))
    await settle()
    expect(result.current.block).toBeNull()
    const { result: before } = mount(accountThrottled(at + 1))
    await settle()
    expect(before.current.block).toBe('throttled')
  })

  it('ends at its time by itself, and leaves no timer behind', async () => {
    const { result, unmount } = mount(accountThrottled(NOW.getTime() + 10_000))
    await settle()
    expect(result.current.block).toBe('throttled')
    expect(result.current.throttledUntil).toBe(NOW.getTime() + 10_000)
    await advance(9_999)
    expect(result.current.block).toBe('throttled')
    await advance(100)
    expect(result.current.block).toBeNull()
    expect(result.current.throttledUntil).toBeNull()
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears its timer when the card goes while the throttle still runs', async () => {
    const { unmount } = mount(accountThrottled(NOW.getTime() + 60_000))
    await settle()
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reads the clock again when the throttle moves, so a long wait is not counted from a stale reading', async () => {
    const { result, rerender, h } = mount(accountThrottled(null))
    await settle()
    // An hour passes with nothing re-rendering; then the account says a throttle that ended 30 minutes ago.
    vi.setSystemTime(new Date(NOW.getTime() + 60 * 60_000))
    rerender({ current: accountThrottled(NOW.getTime() + 30 * 60_000), hs: h })
    await settle()
    expect(result.current.block).toBeNull()
  })

  it('follows a throttle that is moved later', async () => {
    const { result, rerender, h } = mount(accountThrottled(NOW.getTime() + 10_000))
    await settle()
    rerender({ current: accountThrottled(NOW.getTime() + 60_000), hs: h })
    await settle()
    await advance(30_000)
    expect(result.current.block).toBe('throttled')
    await advance(31_000)
    expect(result.current.block).toBeNull()
  })

  it('a disconnected account is blocked as disconnected before anything else', async () => {
    const account = accountView({
      token: { ...accountView().token, state: 'disconnected', reason: 'token_invalid' },
      sync: { runningRunId: 'run_1', nextManualAt: new Date(NOW.getTime() + 60_000).toISOString() },
    })
    getRun.mockResolvedValue(running())
    const { result } = mount(account)
    expect(result.current.block).toBe('disconnected')
  })
})
