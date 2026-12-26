/**
 * mediaApi — what the media detail reads (specs/20261222-postforge plan § API contracts, T11, T10; AC-6.5, AC-7.8, AC-7.9).
 *
 *   GET /v1/media/{id}/series?metric=views   200 { metric, points: [{ takenAt, value }] } oldest first; 404 `media_not_found`
 *   GET /v1/media/{id}/thumbnail             200 { url, expiresAt } a fresh 15-minute link; 404 `thumbnail_not_stored`,
 *                                            404 `media_not_found`, 503 `storage_unconfigured`
 *
 * Read defensively like `/metrics`: a body that is not what the contract says is a failed load, a point that is not a time and a
 * finite number is dropped (never drawn as 0). The thumbnail link is a presigned address on the suite's own bucket: it is put in
 * an `<img src>` and never stored, logged or shown as text.
 */
import { ApiError, getJson } from './api'

export interface SeriesPoint {
  takenAt: string
  value: number
}

export interface ThumbnailLink {
  url: string
  expiresAt: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const unreadable = () => new ApiError({ status: 502, title: 'Unreadable answer' })

/** Reads a series body into its points in time order; a body that is not a series throws. */
export function readSeries(body: unknown): SeriesPoint[] {
  if (!isRecord(body) || !Array.isArray(body.points)) throw unreadable()
  const points: SeriesPoint[] = []
  for (const item of body.points) {
    if (
      isRecord(item) &&
      typeof item.takenAt === 'string' &&
      !Number.isNaN(Date.parse(item.takenAt)) &&
      typeof item.value === 'number' &&
      Number.isFinite(item.value)
    ) {
      points.push({ takenAt: item.takenAt, value: item.value })
    }
  }
  return points.sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt))
}

/** One metric of one media over time, for the detail's chart. The metric name is the platform's own (`views`). */
export const getSeries = async (mediaId: string, metric: string, init?: RequestInit): Promise<SeriesPoint[]> =>
  readSeries(
    await getJson<unknown>(
      `/v1/media/${encodeURIComponent(mediaId)}/series?metric=${encodeURIComponent(metric)}`,
      init,
    ),
  )

/** A fresh link to a media's stored thumbnail (links live 15 minutes; asked for when one has expired or an image failed). */
export async function getThumbnailLink(mediaId: string, init?: RequestInit): Promise<ThumbnailLink> {
  const body = await getJson<unknown>(`/v1/media/${encodeURIComponent(mediaId)}/thumbnail`, init)
  if (!isRecord(body) || typeof body.url !== 'string' || typeof body.expiresAt !== 'string') throw unreadable()
  return { url: body.url, expiresAt: body.expiresAt }
}
