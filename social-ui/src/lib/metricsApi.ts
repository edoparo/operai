/**
 * metricsApi — `GET /v1/accounts/{id}/metrics?periodDays=` (specs/20261222-postforge plan § API contracts `MetricsView`, R-D18).
 *
 * Every figure of the page comes from this one answer, computed by social-api at its own `asOf`: the browser formats and selects
 * (the type filter), and sums, compares and judges nothing (plan § Metrics page figures). The answer is read defensively: a body
 * that is not a metrics view is a failed load (never a half-drawn page), a row this build cannot read is dropped, and a member of a
 * row that is missing reads as "no value" (a dash, never a 0: AC-5.1).
 */
import { ApiError, getJson } from './api'
import type { Diagnosis, MetricsRow, MetricsView, PeriodDays } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

function readDiagnosis(value: unknown): Diagnosis {
  if (isRecord(value)) {
    if (value.kind === 'awaiting' || value.kind === 'too_few_peers' || value.kind === 'in_line') {
      return { kind: value.kind }
    }
    if (value.kind === 'flagged') return { kind: 'flagged', rule: text(value.rule) ?? '' }
    if (value.kind === 'not_measured') return { kind: 'not_measured', reason: text(value.reason) ?? '' }
  }
  // A kind this build does not know is never "awaiting the first measurement" (R-D19, R-D21): it reads "Not measured".
  return { kind: 'not_measured', reason: '' }
}

function readMeasurement(value: unknown): MetricsRow['latest'] {
  if (!isRecord(value) || typeof value.takenAt !== 'string' || !isRecord(value.metrics)) return null
  const metrics: Record<string, number> = {}
  for (const [name, figure] of Object.entries(value.metrics)) {
    const n = count(figure)
    if (n !== null) metrics[name] = n
  }
  return { takenAt: value.takenAt, metrics }
}

function readRow(value: unknown): MetricsRow | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.publishedAt !== 'string') return null
  const thumbnail = isRecord(value.thumbnail) ? value.thumbnail : null
  const change = isRecord(value.viewsChange) ? value.viewsChange : null
  const rates = isRecord(value.rates) ? value.rates : {}
  const notes = isRecord(value.notes) ? value.notes : {}
  const story = isRecord(notes.story) ? notes.story : null
  return {
    id: value.id,
    mediaType: text(value.mediaType) ?? '',
    productType: text(value.productType) ?? '',
    typeGroup: (text(value.typeGroup) ?? 'post') as MetricsRow['typeGroup'],
    publishedAt: value.publishedAt,
    caption: text(value.caption),
    captionFirstLine: text(value.captionFirstLine),
    permalink: text(value.permalink),
    thumbnail:
      thumbnail !== null && typeof thumbnail.url === 'string' && typeof thumbnail.expiresAt === 'string'
        ? { url: thumbnail.url, expiresAt: thumbnail.expiresAt }
        : null,
    latest: readMeasurement(value.latest),
    viewsChange:
      change !== null && typeof change.baselineTakenAt === 'string' && count(change.delta) !== null
        ? { baselineTakenAt: change.baselineTakenAt, delta: change.delta as number }
        : null,
    rates: {
      base: rates.base === 'reach' || rates.base === 'views' ? rates.base : null,
      savedTenthsPct: count(rates.savedTenthsPct),
      sharesTenthsPct: count(rates.sharesTenthsPct),
    },
    diagnosis: readDiagnosis(value.diagnosis),
    notes: {
      mayStillChange: notes.mayStillChange === true,
      carousel: notes.carousel === true,
      story:
        story !== null && (story.state === 'live' || story.state === 'ended')
          ? { state: story.state, final: story.final === true, endedUnread: story.endedUnread === true }
          : null,
    },
  }
}

const unreadable = () => new ApiError({ status: 502, title: 'Unreadable answer' })

/** Reads a `/metrics` body into a `MetricsView`; one that is not a metrics view throws (a failed load, never a partial page). */
export function readMetrics(body: unknown): MetricsView {
  if (!isRecord(body) || !isRecord(body.account) || typeof body.account.id !== 'string') throw unreadable()
  const { kpis } = body
  if (!isRecord(kpis) || !isRecord(kpis.followers) || !isRecord(kpis.views7d) || !isRecord(kpis.savesShares7d)) {
    throw unreadable()
  }
  const period = body.periodDays
  if (
    typeof body.asOf !== 'string' ||
    !Array.isArray(body.media) ||
    (period !== 30 && period !== 60 && period !== 90 && period !== 365)
  ) {
    throw unreadable()
  }
  const sum = (value: Record<string, unknown>) => ({
    total: count(value.total) ?? 0,
    mediaCount: count(value.mediaCount) ?? 0,
  })
  return {
    asOf: body.asOf,
    periodDays: period,
    periodFrom: text(body.periodFrom) ?? '',
    account: body.account as unknown as MetricsView['account'],
    kpis: {
      followers: {
        latest: count(kpis.followers.latest),
        latestAt: text(kpis.followers.latestAt),
        change7d: count(kpis.followers.change7d),
        baselineAt: text(kpis.followers.baselineAt),
      },
      views7d: sum(kpis.views7d),
      savesShares7d: sum(kpis.savesShares7d),
    },
    media: body.media.flatMap((item) => {
      const row = readRow(item)
      return row === null ? [] : [row]
    }),
  }
}

/** `GET /v1/accounts/{id}/metrics?periodDays=` — the period is always one of the four the control offers (AC-7.12). */
export const getMetrics = async (accountId: string, periodDays: PeriodDays, init?: RequestInit): Promise<MetricsView> =>
  readMetrics(
    await getJson<unknown>(`/v1/accounts/${encodeURIComponent(accountId)}/metrics?periodDays=${periodDays}`, init),
  )
