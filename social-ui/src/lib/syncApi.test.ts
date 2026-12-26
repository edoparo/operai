import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { ApiError } from './api'
import { getRun, getRuns, readRun, startSync } from './syncApi'
import { runView } from '../test-support/fakeApi'

beforeEach(() => apiFetch.mockReset())

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })

describe('startSync', () => {
  it('POSTs to /v1/accounts/{id}/sync with no body and returns the run', async () => {
    apiFetch.mockResolvedValue(answer({ run: runView({ id: 'run_9', outcome: 'running', endedAt: null }) }, 202))
    const run = await startSync('acc/1')
    const [url, init] = apiFetch.mock.calls[0]
    expect(String(url)).toBe('http://social-api.test/v1/accounts/acc%2F1/sync')
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    expect(run.id).toBe('run_9')
  })

  it('keeps the extension members of a refusal: runId of a 409, nextPossibleAt and Retry-After of a 429', async () => {
    apiFetch.mockResolvedValueOnce(answer({ status: 409, title: 'x', code: 'sync_in_progress', runId: 'run_7' }, 409))
    await expect(startSync('a')).rejects.toMatchObject({
      status: 409,
      code: 'sync_in_progress',
      extras: { runId: 'run_7' },
    })
    apiFetch.mockResolvedValueOnce(
      answer({ status: 429, title: 'x', code: 'sync_throttled', nextPossibleAt: '2026-12-22T14:15:00.000Z' }, 429, {
        'Retry-After': '120',
      }),
    )
    await expect(startSync('a')).rejects.toMatchObject({
      status: 429,
      code: 'sync_throttled',
      extras: { nextPossibleAt: '2026-12-22T14:15:00.000Z' },
      retryAfterSeconds: 120,
    })
  })

  it('refuses a 202 that carries no readable run', async () => {
    apiFetch.mockImplementation(async () => answer({}, 202))
    await expect(startSync('a')).rejects.toBeInstanceOf(ApiError)
    await expect(startSync('a')).rejects.toMatchObject({ status: 502 })
  })
})

describe('getRun and getRuns', () => {
  it('reads one run, and the recent runs in the server order', async () => {
    apiFetch.mockResolvedValueOnce(answer(runView({ id: 'run_5' })))
    expect((await getRun('run_5')).id).toBe('run_5')
    expect(String(apiFetch.mock.calls[0][0])).toBe('http://social-api.test/v1/runs/run_5')
    apiFetch.mockResolvedValueOnce(answer({ runs: [runView({ id: 'b' }), null, { id: 'bad' }, runView({ id: 'a' })] }))
    expect((await getRuns('acc_1')).map((run) => run.id)).toEqual(['b', 'a'])
    expect(String(apiFetch.mock.calls[1][0])).toBe('http://social-api.test/v1/accounts/acc_1/runs')
  })

  it('reads no list as no runs, and an unreadable run as a failure', async () => {
    apiFetch.mockResolvedValueOnce(answer({}))
    expect(await getRuns('a')).toEqual([])
    apiFetch.mockResolvedValueOnce(answer({ id: 'x' }))
    await expect(getRun('x')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('readRun', () => {
  it('refuses a run with an outcome this build does not know (it must not be polled forever as "running")', () => {
    expect(readRun({ ...runView(), outcome: 'paused' })).toBeNull()
    expect(readRun({ ...runView(), outcome: undefined })).toBeNull()
  })
  it.each([
    ['no id', { ...runView(), id: undefined }],
    ['a numeric id', { ...runView(), id: 5 }],
    ['no start', { ...runView(), startedAt: undefined }],
    ['a start that is not text', { ...runView(), startedAt: 5 }],
    ['not an object', 'run'],
  ])('is not a run with %s', (_name, value) => {
    expect(readRun(value)).toBeNull()
  })

  it('reads a trigger it knows, and a trigger it does not know as scheduled; a missing account id as empty', () => {
    expect(readRun({ ...runView(), trigger: 'scheduled' })?.trigger).toBe('scheduled')
    expect(readRun({ ...runView(), trigger: 'manual' })?.trigger).toBe('manual')
    expect(readRun({ ...runView(), trigger: 'import' })?.trigger).toBe('import')
    expect(readRun({ ...runView(), trigger: 'from_the_future' })?.trigger).toBe('scheduled')
    expect(readRun({ ...runView(), trigger: 5 })?.trigger).toBe('scheduled')
    expect(readRun({ ...runView(), accountId: 'acc_9' })?.accountId).toBe('acc_9')
    expect(readRun({ ...runView(), accountId: undefined })?.accountId).toBe('')
  })

  it('reads text members as text or null, and a count that is not finite as null', () => {
    const run = readRun({
      ...runView(),
      endedAt: 5,
      errorCode: 7,
      mediaSeen: Number.NaN,
      storiesSeen: Number.POSITIVE_INFINITY,
    })
    expect(run?.endedAt).toBeNull()
    expect(run?.errorCode).toBeNull()
    expect(run?.mediaSeen).toBeNull()
    expect(run?.storiesSeen).toBeNull()
    expect(readRun({ ...runView(), endedAt: '2026-12-22T14:05:00.000Z', errorCode: 'x' })).toMatchObject({
      endedAt: '2026-12-22T14:05:00.000Z',
      errorCode: 'x',
    })
  })

  it('reads the one warning it knows, and none for another', () => {
    expect(readRun({ ...runView(), warningCode: 'stories_unavailable' })?.warningCode).toBe('stories_unavailable')
    expect(readRun({ ...runView(), warningCode: 'other' })?.warningCode).toBeNull()
  })

  it('reads counts as numbers or null', () => {
    const run = readRun({ ...runView(), mediaSeen: '5', storiesSeen: 2 })
    expect(run?.mediaSeen).toBeNull()
    expect(run?.storiesSeen).toBe(2)
  })
})
