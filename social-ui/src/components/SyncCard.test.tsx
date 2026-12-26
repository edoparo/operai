/**
 * @vitest-environment jsdom
 *
 * SyncCard and the runs drawer (design F9, S5; AC-4.12, AC-4.13, AC-7.10, plan R-B2), in the real frame over `fakeApi`. The clock is
 * faked but keeps running (`shouldAdvanceTime`), so the 3 s poll, the throttle's end and the 25-minute bound are stepped by the
 * test, not waited for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within, act } from '@testing-library/react'
import { formatDateTime, formatTime } from '@operai/ui'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from './SocialShell'
import { createAppRouter } from '../router'
import { expectNoAxeViolations } from '../test-support/axe'
import {
  accountView,
  accountsAnswer,
  brandsAnswer,
  fakeApi,
  meAnswer,
  metricsView,
  problem,
  runView,
} from '../test-support/fakeApi'
import type { FakeAnswer, FakeHandler } from '../test-support/fakeApi'
import type { AccountView, RunView } from '../lib/types'
import { POLL_MS, STALE_MS } from '../hooks/useSync'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

const NOW = new Date('2026-12-22T14:10:00.000Z')

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

interface World {
  account: () => AccountView
  extra: Record<string, FakeHandler>
}

function mount(world: Partial<World> = {}) {
  const state: World = { account: () => accountView({ lastRun: runView() }), extra: {}, ...world }
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => accountsAnswer(state.account()),
      'GET /v1/brands': () => brandsAnswer(),
      'GET /v1/accounts/acc_1/metrics': () => ({ status: 200, body: metricsView({ account: state.account() }) }),
      ...state.extra,
    }),
  )
  const router = createAppRouter(undefined, SocialShell)
  router.update({ history: createMemoryHistory({ initialEntries: ['/metrics'] }) })
  return { state, ...render(<RouterProvider router={router} />) }
}

const count = (method: string, path: string) =>
  apiFetch.mock.calls.filter(
    ([url, init]) => new URL(String(url)).pathname === path && (init?.method ?? 'GET') === method,
  ).length
const button = () => screen.findByTestId('social-sync-now')
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element)
  })
}
const reason = () => screen.queryByTestId('social-sync-reason')?.textContent ?? null

const started = (overrides: Partial<RunView> = {}): FakeAnswer => ({
  status: 202,
  body: { run: runView({ id: 'run_9', trigger: 'manual', endedAt: null, outcome: 'running', ...overrides }) },
})

describe('the last run (AC-7.10)', () => {
  it('shows the last run outcome, its time and its counts', async () => {
    mount()
    await button()
    const last = screen.getByTestId('social-sync-last')
    expect(within(last).getByText(strings.runs.outcome.ok)).not.toBeNull()
    expect(last.textContent).toContain(strings.sync.counts(23, 2, 25))
    expect(last.textContent).toContain(strings.sync.hint)
  })

  it('says "Not synced yet" for an account that never ran', async () => {
    mount({ account: () => accountView({ lastRun: null }) })
    await button()
    expect(screen.getByTestId('social-sync-last').textContent).toContain(strings.sync.never)
  })

  it('shows a failed last run with its error code in mono and its sentence', async () => {
    mount({
      account: () =>
        accountView({ lastRun: runView({ outcome: 'failed', errorCode: 'rate_limited', snapshotsWritten: null }) }),
    })
    await button()
    const error = screen.getByTestId('social-sync-error')
    expect(error.textContent).toContain(strings.sync.failedLast)
    expect(error.textContent).toContain(strings.runError.rate_limited)
    expect(error.querySelector('.font-mono')?.textContent).toBe('rate_limited')
    expect(screen.getByTestId('social-sync-last').textContent).not.toContain('media,')
  })

  it('shows a code this build does not know as its code alone', async () => {
    mount({ account: () => accountView({ lastRun: runView({ outcome: 'failed', errorCode: 'brand_new_code' }) }) })
    await button()
    expect(screen.getByTestId('social-sync-error').querySelector('.font-mono')?.textContent).toBe('brand_new_code')
  })

  it('shows nothing of a failure, a warning or a reason for a last run that succeeded, and an empty polite region', async () => {
    mount()
    const sync = await button()
    expect(screen.queryByTestId('social-sync-error')).toBeNull()
    expect(screen.queryByTestId('social-sync-warning')).toBeNull()
    expect(screen.queryByTestId('social-sync-reason')).toBeNull()
    expect(sync.getAttribute('aria-describedby')).toBeNull()
    expect(sync.getAttribute('aria-disabled')).toBeNull()
    expect(screen.getByTestId('social-sync-status').textContent).toBe('')
  })

  it('dates the last run by when it ended, and by when it started while it has no end', async () => {
    const ended = runView({ startedAt: '2026-12-22T09:00:00.000Z', endedAt: '2026-12-22T09:07:00.000Z' })
    const first = mount({ account: () => accountView({ lastRun: ended }) })
    await button()
    const last = screen.getByTestId('social-sync-last').textContent ?? ''
    expect(last).toContain(strings.sync.last(formatDateTime(ended.endedAt!)))
    expect(last).not.toContain(formatDateTime(ended.startedAt))
    first.unmount()

    const open = runView({ startedAt: '2026-12-22T09:00:00.000Z', endedAt: null, outcome: 'interrupted' })
    mount({ account: () => accountView({ lastRun: open }) })
    await screen.findByTestId('social-sync-last')
    expect(screen.getByTestId('social-sync-last').textContent).toContain(
      strings.sync.last(formatDateTime(open.startedAt)),
    )
  })

  it.each([
    ['media', { mediaSeen: null }],
    ['stories', { storiesSeen: null }],
    ['snapshots', { snapshotsWritten: null }],
  ])('says no counts at all when the run did not record its %s', async (_name, nulls) => {
    mount({ account: () => accountView({ lastRun: runView(nulls) }) })
    await button()
    const last = screen.getByTestId('social-sync-last').textContent ?? ''
    expect(last).not.toMatch(/media|stor(y|ies)|snapshot|null/i)
    expect(last).toContain(strings.sync.hint)
  })

  it('says a failed run in the card as the plain sentence and its code, and a code it does not know as the code alone with no stray space', async () => {
    mount({ account: () => accountView({ lastRun: runView({ outcome: 'failed', errorCode: 'brand_new_code' }) }) })
    await button()
    expect(screen.getByTestId('social-sync-error').textContent).toBe(`${strings.sync.failedLast} brand_new_code`)
  })

  it('says stories could not be listed when the last run warned of it', async () => {
    mount({ account: () => accountView({ lastRun: runView({ warningCode: 'stories_unavailable' }) }) })
    await button()
    expect(screen.getByTestId('social-sync-warning').textContent).toBe(strings.sync.warning.stories_unavailable)
  })
})

describe('Sync now (AC-4.12, AC-7.10, design F9)', () => {
  it('is available on a connected account with no run, and starts a run: POST, a polite "Sync started", then polls to the end', async () => {
    let runReads = 0
    const { state } = mount({
      extra: {
        'POST /v1/accounts/acc_1/sync': () => started(),
        'GET /v1/runs/run_9': () => {
          runReads += 1
          return runReads < 2
            ? { status: 200, body: runView({ id: 'run_9', outcome: 'running', endedAt: null }) }
            : { status: 200, body: runView({ id: 'run_9', outcome: 'ok' }) }
        },
      },
    })
    const sync = await button()
    expect(sync.getAttribute('aria-disabled')).toBeNull()
    expect(reason()).toBeNull()
    // The first read of the metrics is made after a timer tick: wait for its figures so the count below is of the settled page.
    await screen.findByTestId('social-kpis')

    // The start is asked, the person is told, and the button says why it is unavailable now.
    state.account = () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_9', nextManualAt: null } })
    await click(sync)
    await waitFor(() => expect(count('POST', '/v1/accounts/acc_1/sync')).toBe(1))
    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.started))
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    expect(reason()).toBe(strings.sync.reason.running)

    // Nothing is read before the first 3 s; then the run is polled until it is not running.
    expect(count('GET', '/v1/runs/run_9')).toBe(0)
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_9')).toBe(1)
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    state.account = () =>
      accountView({
        lastRun: runView({ id: 'run_9', trigger: 'manual', snapshotsWritten: 31 }),
        sync: { runningRunId: null, nextManualAt: null },
      })
    // The reads made so far (the start asks for the account too); the run's end adds exactly one of each.
    await waitFor(() => expect(count('GET', '/v1/accounts')).toBeGreaterThan(0))
    const accountReadsBefore = count('GET', '/v1/accounts')
    const metricsReadsBefore = count('GET', '/v1/accounts/acc_1/metrics')
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_9')).toBe(2)

    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.finishedOk))
    // The run's end reads the accounts and the metrics again, and Sync now is back.
    await waitFor(() => expect(count('GET', '/v1/accounts')).toBe(accountReadsBefore + 1))
    await waitFor(() => expect(count('GET', '/v1/accounts/acc_1/metrics')).toBe(metricsReadsBefore + 1))
    await waitFor(() => expect(sync.getAttribute('aria-disabled')).toBeNull())
    expect(reason()).toBeNull()
    // No further polling once it ended.
    await advance(POLL_MS * 3)
    expect(count('GET', '/v1/runs/run_9')).toBe(2)
  })

  it('announces a failed run as failed', async () => {
    mount({
      extra: {
        'POST /v1/accounts/acc_1/sync': () => started(),
        'GET /v1/runs/run_9': () => ({
          status: 200,
          body: runView({ id: 'run_9', outcome: 'failed', errorCode: 'token_invalid' }),
        }),
      },
    })
    await click(await button())
    await advance(POLL_MS)
    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.finishedFailed))
  })

  it('is disabled with its reason, reachable and never `disabled`, while the account says a run is in progress, and a click starts nothing', async () => {
    mount({ account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }) })
    const sync = await button()
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    expect((sync as HTMLButtonElement).disabled).toBe(false)
    expect(sync.getAttribute('aria-describedby')).toBe(screen.getByTestId('social-sync-reason').id)
    expect(reason()).toBe(strings.sync.reason.running)
    await click(sync)
    expect(count('POST', '/v1/accounts/acc_1/sync')).toBe(0)
  })

  it('polls a run it did not start (the scheduler, another person) from the account`s runningRunId, with no click', async () => {
    let state: 'running' | 'ok' = 'running'
    mount({
      account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }),
      extra: {
        'GET /v1/runs/run_5': () => ({
          status: 200,
          body: runView({ id: 'run_5', outcome: state, endedAt: state === 'ok' ? '2026-12-22T14:12:00.000Z' : null }),
        }),
      },
    })
    await button()
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_5')).toBe(1)
    state = 'ok'
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_5')).toBe(2)
    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.finishedOk))
    // The account still says it was running until it is read again: that must not restart the poll.
    await advance(POLL_MS * 4)
    expect(count('GET', '/v1/runs/run_5')).toBe(2)
    expect((await button()).getAttribute('aria-disabled')).toBeNull()
  })

  it('stops polling on an interrupted run: nothing will change it (R-B2)', async () => {
    mount({
      account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }),
      extra: { 'GET /v1/runs/run_5': () => ({ status: 200, body: runView({ id: 'run_5', outcome: 'interrupted' }) }) },
    })
    await button()
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_5')).toBe(1)
    await advance(POLL_MS * 5)
    expect(count('GET', '/v1/runs/run_5')).toBe(1)
    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.finishedFailed))
  })

  it('is disabled for a disconnected account with the reconnect reason, and starts nothing', async () => {
    mount({
      account: () =>
        accountView({
          lastRun: runView(),
          token: {
            state: 'disconnected',
            reason: 'token_invalid',
            expiresAt: null,
            lastRefreshedAt: null,
            lastErrorCode: null,
            lastErrorAt: null,
          },
        }),
    })
    const sync = await button()
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    expect(reason()).toBe(strings.sync.reason.disconnected)
    await click(sync)
    expect(count('POST', '/v1/accounts/acc_1/sync')).toBe(0)
  })

  it('stays available for an expiring account: its token still works', async () => {
    mount({
      account: () =>
        accountView({
          lastRun: runView(),
          token: {
            state: 'expiring',
            reason: null,
            expiresAt: '2027-01-02T10:00:00.000Z',
            lastRefreshedAt: null,
            lastErrorCode: null,
            lastErrorAt: null,
          },
        }),
    })
    expect((await button()).getAttribute('aria-disabled')).toBeNull()
  })

  it('is disabled while throttled, with the time it is available again, and re-enables at that time by one timeout', async () => {
    const until = new Date(NOW.getTime() + 4 * 60 * 1000)
    mount({
      account: () =>
        accountView({ lastRun: runView(), sync: { runningRunId: null, nextManualAt: until.toISOString() } }),
    })
    const sync = await button()
    await waitFor(() => expect(sync.getAttribute('aria-disabled')).toBe('true'))
    expect(reason()).toBe(strings.sync.reason.throttled(formatTime(until)))
    await click(sync)
    expect(count('POST', '/v1/accounts/acc_1/sync')).toBe(0)
    await advance(3 * 60 * 1000)
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    await advance(61 * 1000)
    await waitFor(() => expect(sync.getAttribute('aria-disabled')).toBeNull())
    expect(reason()).toBeNull()
  })

  it('treats a nextManualAt in the past as no throttle', async () => {
    mount({
      account: () =>
        accountView({ lastRun: runView(), sync: { runningRunId: null, nextManualAt: '2026-12-22T13:00:00.000Z' } }),
    })
    expect((await button()).getAttribute('aria-disabled')).toBeNull()
  })

  it('sets the throttle from a 429 sync_throttled and shows the reason line, with no error banner', async () => {
    const until = new Date(NOW.getTime() + 2 * 60 * 1000)
    mount({
      extra: {
        'POST /v1/accounts/acc_1/sync': () => problem(429, 'sync_throttled', { nextPossibleAt: until.toISOString() }),
      },
    })
    const sync = await button()
    await click(sync)
    await waitFor(() => expect(reason()).toBe(strings.sync.reason.throttled(formatTime(until))))
    expect(sync.getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByTestId('social-sync-start-error')).toBeNull()
  })

  it('follows the run named by a 409 sync_in_progress, without an error', async () => {
    mount({
      extra: {
        'POST /v1/accounts/acc_1/sync': () => problem(409, 'sync_in_progress', { runId: 'run_7' }),
        'GET /v1/runs/run_7': () => ({
          status: 200,
          body: runView({ id: 'run_7', outcome: 'running', endedAt: null }),
        }),
      },
    })
    await click(await button())
    await waitFor(() => expect(reason()).toBe(strings.sync.reason.running))
    await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_7')).toBe(1)
    expect(screen.queryByTestId('social-sync-start-error')).toBeNull()
  })

  it('reads the accounts again on a 409 account_disconnected, and the card then shows the account as disconnected', async () => {
    let disconnected = false
    mount({
      account: () =>
        accountView({
          lastRun: runView(),
          token: disconnected
            ? {
                state: 'disconnected',
                reason: 'token_invalid',
                expiresAt: null,
                lastRefreshedAt: null,
                lastErrorCode: null,
                lastErrorAt: null,
              }
            : accountView().token,
        }),
      extra: {
        'POST /v1/accounts/acc_1/sync': () => {
          disconnected = true
          return problem(409, 'account_disconnected')
        },
      },
    })
    const sync = await button()
    // Settle the page's own reads first, so the count below can only grow by this branch's re-read.
    await advance(50)
    const before = count('GET', '/v1/accounts')
    expect(sync.getAttribute('aria-disabled')).toBeNull()
    await click(sync)
    await waitFor(() => expect(reason()).toBe(strings.sync.reason.disconnected))
    expect(count('GET', '/v1/accounts')).toBe(before + 1)
    expect((await button()).getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByTestId('social-sync-start-error')).toBeNull()
  })

  it('says another failure of the start in words, in the card, and the button is usable again', async () => {
    mount({ extra: { 'POST /v1/accounts/acc_1/sync': () => problem(500, 'internal_error') } })
    const sync = await button()
    await click(sync)
    expect((await screen.findByTestId('social-sync-start-error')).textContent).toBe(strings.problem.internal_error)
    expect(sync.getAttribute('aria-disabled')).toBeNull()
  })

  it('shows the button busy while its POST is in flight and unavailable meanwhile, and one click starts one run', async () => {
    let release: (answer: FakeAnswer) => void = () => undefined
    const pending = new Promise<FakeAnswer>((resolve) => {
      release = resolve
    })
    mount({
      extra: {
        'POST /v1/accounts/acc_1/sync': () => pending,
        'GET /v1/runs/run_9': () => ({
          status: 200,
          body: runView({ id: 'run_9', outcome: 'running', endedAt: null }),
        }),
      },
    })
    const sync = await button()
    await click(sync)
    await waitFor(() => expect(sync.getAttribute('aria-busy')).toBe('true'))
    expect(sync.textContent).toContain(strings.sync.busy)
    await click(sync)
    await click(sync)
    expect(count('POST', '/v1/accounts/acc_1/sync')).toBe(1)
    release(started())
    await waitFor(() => expect(sync.getAttribute('aria-busy')).toBeNull())
  })

  it('stops after three failed polls in a row with a warning and Retry, and Retry polls again', async () => {
    let healthy = false
    mount({
      account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }),
      extra: {
        'GET /v1/runs/run_5': () =>
          healthy ? { status: 200, body: runView({ id: 'run_5', outcome: 'ok' }) } : problem(500, 'internal_error'),
      },
    })
    await button()
    await advance(POLL_MS)
    await advance(POLL_MS)
    expect(screen.queryByTestId('social-sync-poll-error')).toBeNull()
    await advance(POLL_MS)
    const banner = await screen.findByTestId('social-sync-poll-error')
    expect(banner.textContent).toContain(strings.sync.pollFailed)
    expect(count('GET', '/v1/runs/run_5')).toBe(3)
    await advance(POLL_MS * 3)
    expect(count('GET', '/v1/runs/run_5')).toBe(3)

    healthy = true
    await click(within(banner).getByRole('button', { name: strings.common.retry }))
    await advance(POLL_MS)
    await waitFor(() => expect(screen.queryByTestId('social-sync-poll-error')).toBeNull())
    await waitFor(() => expect(screen.getByTestId('social-sync-status').textContent).toBe(strings.sync.finishedOk))
  })

  it('resets the failure count after a successful poll', async () => {
    let n = 0
    mount({
      account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }),
      extra: {
        'GET /v1/runs/run_5': () => {
          n += 1
          return n === 3 || n === 6
            ? { status: 200, body: runView({ id: 'run_5', outcome: 'running', endedAt: null }) }
            : problem(500, 'internal_error')
        },
      },
    })
    await button()
    for (let i = 0; i < 6; i += 1) await advance(POLL_MS)
    expect(count('GET', '/v1/runs/run_5')).toBe(6)
    expect(screen.queryByTestId('social-sync-poll-error')).toBeNull()
  })

  it('stops after 25 minutes still running and points to Recent runs', async () => {
    mount({
      account: () => accountView({ lastRun: runView(), sync: { runningRunId: 'run_5', nextManualAt: null } }),
      extra: {
        'GET /v1/runs/run_5': () => ({
          status: 200,
          body: runView({ id: 'run_5', outcome: 'running', endedAt: null }),
        }),
      },
    })
    await button()
    await advance(STALE_MS + POLL_MS)
    expect((await screen.findByTestId('social-sync-stale')).textContent).toBe(strings.sync.stale)
    const reads = count('GET', '/v1/runs/run_5')
    await advance(POLL_MS * 5)
    expect(count('GET', '/v1/runs/run_5')).toBe(reads)
  })

  it('is accessible in its disabled, running and failed states', async () => {
    mount({
      account: () =>
        accountView({
          lastRun: runView({ outcome: 'failed', errorCode: 'token_invalid', warningCode: 'stories_unavailable' }),
          sync: { runningRunId: 'run_5', nextManualAt: null },
        }),
      extra: {
        'GET /v1/runs/run_5': () => ({
          status: 200,
          body: runView({ id: 'run_5', outcome: 'running', endedAt: null }),
        }),
      },
    })
    await button()
    await expectNoAxeViolations(document.body)
  })
})

describe('Recent runs (design S5; AC-4.14)', () => {
  const runs = (): RunView[] => [
    runView({
      id: 'r3',
      trigger: 'manual',
      outcome: 'running',
      endedAt: null,
      mediaSeen: null,
      storiesSeen: null,
      snapshotsWritten: null,
      mediaSkipped: null,
    }),
    runView({
      id: 'r2',
      outcome: 'failed',
      errorCode: 'rate_limited',
      startedAt: '2026-12-22T13:00:00.000Z',
      endedAt: '2026-12-22T13:00:42.000Z',
    }),
    runView({
      id: 'r1',
      trigger: 'import',
      outcome: 'interrupted',
      startedAt: '2026-12-22T12:00:00.000Z',
      endedAt: null,
      warningCode: 'stories_unavailable',
    }),
  ]

  const open = async () => {
    await click(await screen.findByTestId('social-runs-open'))
  }

  it('is a labelled dialog that opens on Recent runs and shows the runs in the server order with every column', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => ({ status: 200, body: { runs: runs() } }) } })
    await open()
    const dialog = await screen.findByRole('dialog', { name: strings.runs.title('@welldsagl') })
    const table = await within(dialog).findByTestId('social-runs-table')
    const rows = [...table.querySelectorAll('tbody tr')]
    expect(rows).toHaveLength(3)
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      strings.runs.col.started,
      strings.runs.col.trigger,
      strings.runs.col.outcome,
      strings.runs.col.duration,
      strings.runs.col.media,
      strings.runs.col.stories,
      strings.runs.col.snapshots,
      strings.runs.col.skipped,
      strings.runs.col.problem,
    ])
    expect(within(rows[0] as HTMLElement).getByText(strings.runs.trigger.manual)).not.toBeNull()
    expect(within(rows[0] as HTMLElement).getByText(strings.runs.outcome.running)).not.toBeNull()
    expect(within(rows[1] as HTMLElement).getByText('00:00:42')).not.toBeNull()
    expect(within(rows[1] as HTMLElement).getByText('rate_limited')).not.toBeNull()
    expect(within(rows[1] as HTMLElement).getByText(strings.runError.rate_limited)).not.toBeNull()
    expect(within(rows[2] as HTMLElement).getByText(strings.runs.trigger.import)).not.toBeNull()
    expect(within(rows[2] as HTMLElement).getByText(strings.runs.interruptedNote)).not.toBeNull()
    expect(within(rows[2] as HTMLElement).getByText('stories_unavailable')).not.toBeNull()
    // Nothing about who asked for a run.
    expect(dialog.textContent).not.toMatch(/requestedBy/i)
  })

  it('reads each cell by the run it describes: counts or a dash, a note only for an interrupted run, a problem only when there is one', async () => {
    const cells = (row: Element) => [...row.querySelectorAll('td')].map((cell) => cell.textContent)
    mount({
      extra: {
        'GET /v1/accounts/acc_1/runs': () => ({
          status: 200,
          body: {
            runs: [
              runView({ id: 'a', mediaSeen: 5, storiesSeen: 0, snapshotsWritten: 7, mediaSkipped: 1 }),
              runView({
                id: 'b',
                outcome: 'interrupted',
                endedAt: null,
                mediaSeen: null,
                storiesSeen: null,
                snapshotsWritten: null,
                mediaSkipped: null,
              }),
              runView({ id: 'c', outcome: 'failed', errorCode: 'brand_new_code' }),
              runView({ id: 'd', warningCode: 'stories_unavailable' }),
            ],
          },
        }),
      },
    })
    await open()
    const rows = [...(await screen.findByTestId('social-runs-table')).querySelectorAll('tbody tr')]
    const dash = strings.common.dash
    // ok: its counts (a zero is a zero, never a dash), no note, no problem.
    const ok = cells(rows[0] as Element)
    expect(ok.slice(3, 7)).toEqual(['5', '0', '7', '1'])
    expect(ok[7]).toBe(dash)
    expect(ok[1]).not.toContain(strings.runs.interruptedNote)
    // interrupted: unknown counts are dashes, the note is there, no duration.
    const interrupted = cells(rows[1] as Element)
    expect(interrupted[1]).toContain(strings.runs.interruptedNote)
    expect(interrupted[2]).toBe(dash)
    expect(interrupted.slice(3, 7)).toEqual([dash, dash, dash, dash])
    // failed with a code this build has no sentence for: the code alone, no note, no warning.
    const failed = cells(rows[2] as Element)
    expect(failed[1]).not.toContain(strings.runs.interruptedNote)
    expect(failed[7]).toBe('brand_new_code')
    expect((rows[2] as Element).querySelector('td .block.text-xs')).toBeNull()
    // a warning alone: its code and sentence, and no error code.
    const warned = cells(rows[3] as Element)
    expect(warned[7]).toBe(`stories_unavailable${strings.sync.warning.stories_unavailable}`)
    expect((rows[3] as Element).querySelectorAll('td .font-mono')).toHaveLength(1)
    // the figures are the numeric columns (right-aligned), the rest are not
    const numeric = [...(rows[0] as Element).querySelectorAll('td')].map((cell) =>
      cell.classList.contains('is-numeric'),
    )
    expect(numeric).toEqual([false, false, true, true, true, true, true, false])
  })

  it('shows a refused read (403) as the same warning with Retry, never as an empty list', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => problem(403, 'forbidden') } })
    await open()
    expect((await screen.findByTestId('social-runs-error')).textContent).toContain(strings.runs.loadError)
    expect(screen.queryByTestId('social-runs-empty')).toBeNull()
  })

  it('shows a skeleton and a polite line while loading', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => new Promise<FakeAnswer>(() => undefined) } })
    await open()
    const loading = await screen.findByTestId('social-runs-loading')
    expect(loading.textContent).toContain(strings.runs.loading)
  })

  it('says there are no runs yet', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => ({ status: 200, body: { runs: [] } }) } })
    await open()
    expect((await screen.findByTestId('social-runs-empty')).textContent).toContain(strings.runs.empty)
  })

  it('shows a failed read as a warning with Retry inside the drawer, and Retry reads again', async () => {
    let fail = true
    mount({
      extra: {
        'GET /v1/accounts/acc_1/runs': () =>
          fail ? problem(500, 'internal_error') : { status: 200, body: { runs: runs() } },
      },
    })
    await open()
    const banner = await screen.findByTestId('social-runs-error')
    expect(banner.textContent).toContain(strings.runs.loadError)
    fail = false
    await click(within(banner).getByRole('button', { name: strings.common.retry }))
    await screen.findByTestId('social-runs-table')
  })

  it('closes with Escape and returns focus to the control that opened it', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => ({ status: 200, body: { runs: runs() } }) } })
    const opener = await screen.findByTestId('social-runs-open')
    opener.focus()
    await click(opener)
    await screen.findByRole('dialog')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(opener)
  })

  it('is accessible when loaded', async () => {
    mount({ extra: { 'GET /v1/accounts/acc_1/runs': () => ({ status: 200, body: { runs: runs() } }) } })
    await open()
    await screen.findByTestId('social-runs-table')
    await expectNoAxeViolations(document.body)
  })
})
