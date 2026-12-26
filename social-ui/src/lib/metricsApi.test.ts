import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { ApiError } from './api'
import { getMetrics, readMetrics } from './metricsApi'
import { metricsRow, metricsView } from '../test-support/fakeApi'

beforeEach(() => apiFetch.mockReset())

describe('getMetrics', () => {
  it('calls GET /v1/accounts/{id}/metrics?periodDays=n, with the id encoded', async () => {
    apiFetch.mockResolvedValue(new Response(JSON.stringify(metricsView({ periodDays: 90 }))))
    const answer = await getMetrics('acc/1', 90)
    expect(String(apiFetch.mock.calls[0][0])).toBe('http://social-api.test/v1/accounts/acc%2F1/metrics?periodDays=90')
    expect(answer.periodDays).toBe(90)
  })

  it('throws the ApiError of a refusal', async () => {
    apiFetch.mockResolvedValue(
      new Response(JSON.stringify({ status: 404, title: 'x', code: 'account_not_found' }), { status: 404 }),
    )
    await expect(getMetrics('a', 60)).rejects.toMatchObject({ status: 404, code: 'account_not_found' })
  })
})

describe('readMetrics', () => {
  it('passes a well-formed answer through, with the rows in the server order', () => {
    const view = metricsView({ media: [metricsRow({ id: 'b' }), metricsRow({ id: 'a' })] })
    const read = readMetrics(JSON.parse(JSON.stringify(view)))
    expect(read.media.map((row) => row.id)).toEqual(['b', 'a'])
    expect(read.kpis).toEqual(view.kpis)
    expect(read.account.id).toBe('acc_1')
    expect(read.media[0].diagnosis).toEqual({ kind: 'in_line' })
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['no account', { ...metricsView(), account: undefined }],
    ['no kpis', { ...metricsView(), kpis: undefined }],
    ['no media list', { ...metricsView(), media: 'none' }],
    ['a period this build does not offer', { ...metricsView(), periodDays: 45 }],
    ['no asOf', { ...metricsView(), asOf: undefined }],
  ])('refuses %s as a failed load, never a partial page', (_name, body) => {
    expect(() => readMetrics(body)).toThrow(ApiError)
  })

  it('refuses an answer whose account has no id, as a server fault and never as a missing account (a 404 would re-read the accounts)', () => {
    const body = { ...metricsView(), account: { ...metricsView().account, id: 7 } }
    expect(() => readMetrics(body)).toThrow(expect.objectContaining({ status: 502 }))
  })

  it('reads the member of the answer the page prints: the period start, and a missing one as empty text', () => {
    expect(readMetrics(JSON.parse(JSON.stringify(metricsView()))).periodFrom).toBe('2026-10-23T14:10:00.000Z')
    expect(readMetrics({ ...metricsView(), periodFrom: undefined }).periodFrom).toBe('')
    expect(readMetrics({ ...metricsView(), periodFrom: 5 }).periodFrom).toBe('')
  })

  it('drops a row without a text id or a text publication time, and keeps the next one', () => {
    const next = metricsRow({ id: 'ok' })
    const read = readMetrics({
      ...metricsView(),
      media: [
        { ...metricsRow(), id: 7 },
        { ...metricsRow(), publishedAt: undefined },
        { ...metricsRow(), publishedAt: 5 },
        next,
      ],
    })
    expect(read.media.map((row) => row.id)).toEqual(['ok'])
  })

  it('reads the type words of a row as given, and a missing one as empty text, never a placeholder', () => {
    const [given] = readMetrics({ ...metricsView(), media: [metricsRow()] }).media
    expect(given.mediaType).toBe('VIDEO')
    expect(given.productType).toBe('REELS')
    const [bare] = readMetrics({
      ...metricsView(),
      media: [{ id: 'bare', publishedAt: '2026-12-15T10:00:00.000Z' }],
    }).media
    expect(bare.mediaType).toBe('')
    expect(bare.productType).toBe('')
    expect(bare.caption).toBeNull()
  })

  it('reads text members as text or no value: a number is never a caption', () => {
    const [read] = readMetrics({
      ...metricsView(),
      media: [{ ...metricsRow(), caption: 5, captionFirstLine: 6, permalink: 7, typeGroup: 8 }],
    }).media
    expect(read.caption).toBeNull()
    expect(read.captionFirstLine).toBeNull()
    expect(read.permalink).toBeNull()
    expect(read.typeGroup).toBe('post')
  })

  it('reads a measurement only with a text time and a metrics object, and a figure that is not finite as no figure', () => {
    const latest = (value: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), latest: value }] }).media[0].latest
    expect(latest({ takenAt: 5, metrics: { views: 1 } })).toBeNull()
    expect(latest({ metrics: { views: 1 } })).toBeNull()
    expect(latest({ takenAt: 't', metrics: 'none' })).toBeNull()
    expect(latest({ takenAt: 't' })).toBeNull()
    expect(latest({ takenAt: 't', metrics: { views: Number.NaN, reach: Number.POSITIVE_INFINITY, saved: 2 } })).toEqual(
      {
        takenAt: 't',
        metrics: { saved: 2 },
      },
    )
  })

  it('reads a thumbnail only with a text link AND a text expiry', () => {
    const thumbnail = (value: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), thumbnail: value }] }).media[0].thumbnail
    expect(thumbnail({ url: 'https://b.test/t.jpg', expiresAt: 'x' })).toEqual({
      url: 'https://b.test/t.jpg',
      expiresAt: 'x',
    })
    expect(thumbnail({ url: 'https://b.test/t.jpg' })).toBeNull()
    expect(thumbnail({ url: 'https://b.test/t.jpg', expiresAt: 5 })).toBeNull()
    expect(thumbnail({ expiresAt: 'x' })).toBeNull()
    expect(thumbnail({ url: 5, expiresAt: 'x' })).toBeNull()
  })

  it('reads a views change only with a text baseline AND a finite delta (0 is a delta)', () => {
    const change = (value: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), viewsChange: value }] }).media[0].viewsChange
    expect(change({ baselineTakenAt: 't', delta: 0 })).toEqual({ baselineTakenAt: 't', delta: 0 })
    expect(change({ baselineTakenAt: 5, delta: 3 })).toBeNull()
    expect(change({ delta: 3 })).toBeNull()
    expect(change({ baselineTakenAt: 't', delta: '3' })).toBeNull()
    expect(change({ baselineTakenAt: 't' })).toBeNull()
  })

  it('reads a story note only for a state it knows, and each flag only when it is exactly true', () => {
    const story = (value: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), notes: { story: value } }] }).media[0].notes.story
    expect(story({ state: 'live', final: true, endedUnread: true })).toEqual({
      state: 'live',
      final: true,
      endedUnread: true,
    })
    expect(story({ state: 'ended', final: false, endedUnread: true })).toEqual({
      state: 'ended',
      final: false,
      endedUnread: true,
    })
    expect(story({ state: 'ended', final: true, endedUnread: false })).toEqual({
      state: 'ended',
      final: true,
      endedUnread: false,
    })
    expect(story({ state: 'ended', final: 'yes', endedUnread: 1 })).toEqual({
      state: 'ended',
      final: false,
      endedUnread: false,
    })
    expect(story({ state: 'ended' })).toEqual({ state: 'ended', final: false, endedUnread: false })
    expect(story({ state: 'archived', final: true })).toBeNull()
    expect(story({ final: true })).toBeNull()
  })

  it('never carries a reason or a rule it was not given: an unknown kind reads "not measured" with no reason', () => {
    const read = (diagnosis: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), diagnosis }] }).media[0].diagnosis
    expect(read({ kind: 'from_the_future', reason: 'no_platform_data' })).toEqual({ kind: 'not_measured', reason: '' })
    expect(read({ kind: 'flagged' })).toEqual({ kind: 'flagged', rule: '' })
    expect(read({ kind: 'too_few_peers' })).toEqual({ kind: 'too_few_peers' })
    expect(read({ kind: 'in_line' })).toEqual({ kind: 'in_line' })
  })

  it('reads the rates base as reach or views and nothing else, and a rate that is not finite as no rate', () => {
    const rates = (value: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), rates: value }] }).media[0].rates
    expect(rates({ base: 'views', savedTenthsPct: 0, sharesTenthsPct: 5 })).toEqual({
      base: 'views',
      savedTenthsPct: 0,
      sharesTenthsPct: 5,
    })
    expect(rates({ base: 'reach' }).base).toBe('reach')
    expect(rates({ base: 'impressions', savedTenthsPct: '3', sharesTenthsPct: Number.NaN })).toEqual({
      base: null,
      savedTenthsPct: null,
      sharesTenthsPct: null,
    })
  })

  it('refuses an unreadable answer as a server fault (502), never as a missing account (404) or a lost permission (403)', () => {
    expect(() => readMetrics({ hello: 'world' })).toThrow(expect.objectContaining({ status: 502 }))
  })

  it('drops a row that is not a row and keeps the rest', () => {
    const read = readMetrics({ ...metricsView(), media: [null, 'x', { id: 7 }, metricsRow({ id: 'ok' })] })
    expect(read.media.map((row) => row.id)).toEqual(['ok'])
  })

  it('reads a missing member of a row as no value, never as 0', () => {
    const bare = { id: 'bare', publishedAt: '2026-12-15T10:00:00.000Z' }
    const [row] = readMetrics({ ...metricsView(), media: [bare] }).media
    expect(row.latest).toBeNull()
    expect(row.viewsChange).toBeNull()
    expect(row.thumbnail).toBeNull()
    expect(row.rates).toEqual({ base: null, savedTenthsPct: null, sharesTenthsPct: null })
    expect(row.notes).toEqual({ mayStillChange: false, carousel: false, story: null })
  })

  it('keeps only numeric metrics of a measurement', () => {
    const row = { ...metricsRow(), latest: { takenAt: 't', metrics: { views: 5, reach: '7', saved: null, shares: 0 } } }
    const [read] = readMetrics({ ...metricsView(), media: [row] }).media
    expect(read.latest?.metrics).toEqual({ views: 5, shares: 0 })
  })

  it('reads a diagnosis it cannot read as "not measured", never "awaiting the first measurement"', () => {
    const read = (diagnosis: unknown) =>
      readMetrics({ ...metricsView(), media: [{ ...metricsRow(), diagnosis }] }).media[0].diagnosis
    expect(read({ kind: 'from_the_future' })).toEqual({ kind: 'not_measured', reason: '' })
    expect(read(null)).toEqual({ kind: 'not_measured', reason: '' })
    expect(read({ kind: 'not_measured', reason: 'new_reason' })).toEqual({ kind: 'not_measured', reason: 'new_reason' })
    expect(read({ kind: 'not_measured' })).toEqual({ kind: 'not_measured', reason: '' })
    expect(read({ kind: 'flagged', rule: 'saved' })).toEqual({ kind: 'flagged', rule: 'saved' })
    expect(read({ kind: 'awaiting' })).toEqual({ kind: 'awaiting' })
  })

  it('does not carry anything it was not asked to read (no member of a row beyond the contract)', () => {
    const [read] = readMetrics({
      ...metricsView(),
      media: [{ ...metricsRow(), accessToken: 'secret-token', tracked: true }],
    }).media
    expect(JSON.stringify(read)).not.toContain('secret-token')
    expect(read).not.toHaveProperty('tracked')
  })
})
