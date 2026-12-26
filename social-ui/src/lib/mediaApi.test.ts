import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { getSeries, getThumbnailLink, readSeries } from './mediaApi'

beforeEach(() => {
  apiFetch.mockReset()
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('getSeries', () => {
  it('calls GET /v1/media/{id}/series?metric=views with the id encoded and reads the points', async () => {
    apiFetch.mockResolvedValue(json({ metric: 'views', points: [{ takenAt: '2026-12-20T10:00:00.000Z', value: 120 }] }))
    const series = await getSeries('m/1', 'views')
    expect(String(apiFetch.mock.calls[0][0])).toBe('http://social-api.test/v1/media/m%2F1/series?metric=views')
    expect(series).toEqual([{ takenAt: '2026-12-20T10:00:00.000Z', value: 120 }])
  })

  it('throws the ApiError of a 404 media_not_found, with its code', async () => {
    apiFetch.mockResolvedValue(json({ status: 404, title: 'x', code: 'media_not_found' }, 404))
    await expect(getSeries('m', 'views')).rejects.toMatchObject({ status: 404, code: 'media_not_found' })
  })
})

describe('readSeries', () => {
  it('keeps the points in time order and drops a point that is not a time and a finite number', () => {
    const points = readSeries({
      metric: 'views',
      points: [
        { takenAt: '2026-12-21T10:00:00.000Z', value: 200 },
        { takenAt: '2026-12-20T10:00:00.000Z', value: 120 },
        { takenAt: 'yesterday', value: 5 },
        { takenAt: '2026-12-22T10:00:00.000Z', value: null },
        { takenAt: '2026-12-22T10:00:00.000Z', value: 'x' },
        // a time that is not a string is no time, even when it would read as one once turned into text
        { takenAt: ['2026-12-19T10:00:00.000Z'], value: 7 },
        { takenAt: 5, value: 8 },
        null,
      ],
    })
    expect(points.map((point) => point.value)).toEqual([120, 200])
  })

  it.each([null, [], 'x', {}, { points: 'x' }])('refuses %j as a failed load, never an empty series', (body) => {
    expect(() => readSeries(body)).toThrow()
  })
})

describe('getThumbnailLink', () => {
  it('calls GET /v1/media/{id}/thumbnail and reads the link', async () => {
    apiFetch.mockResolvedValue(json({ url: 'https://bucket.test/t.jpg?sig=1', expiresAt: '2026-12-22T14:20:00.000Z' }))
    const link = await getThumbnailLink('m1')
    expect(String(apiFetch.mock.calls[0][0])).toBe('http://social-api.test/v1/media/m1/thumbnail')
    expect(link).toEqual({ url: 'https://bucket.test/t.jpg?sig=1', expiresAt: '2026-12-22T14:20:00.000Z' })
  })

  it.each([{}, { url: 5, expiresAt: 'x' }, { url: 'https://b/t' }, null])(
    'refuses the unreadable answer %j',
    async (body) => {
      apiFetch.mockResolvedValue(json(body))
      await expect(getThumbnailLink('m1')).rejects.toBeInstanceOf(Error)
    },
  )

  it('throws the ApiError of thumbnail_not_stored', async () => {
    apiFetch.mockResolvedValue(json({ status: 404, title: 'x', code: 'thumbnail_not_stored' }, 404))
    await expect(getThumbnailLink('m1')).rejects.toMatchObject({ status: 404, code: 'thumbnail_not_stored' })
  })
})
