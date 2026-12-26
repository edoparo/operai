/**
 * Presentation helpers of the media table (design S3). Nothing here measures, compares or judges: every figure and every verdict is
 * the server's (plan § Metrics page figures). These only pick a label, read one metric out of a measurement, or print a value the
 * server already computed.
 */
import { formatNumber } from '@operai/ui'
import { strings } from '../strings'
import type { MetricsRow, TypeGroup } from './types'

/** The type word of a row (Reel, Post, Carousel, Story): the server's `typeGroup`, a carousel from its own note (AC-5.5). */
export type TypeKey = 'reel' | 'post' | 'carousel' | 'story'

export function typeKey(row: MetricsRow): TypeKey {
  if (row.typeGroup === 'reel') return 'reel'
  if (row.typeGroup === 'story') return 'story'
  return row.notes.carousel ? 'carousel' : 'post'
}

/** The type filter's choices; a carousel is a post (AC-7.4). */
export type TypeFilter = 'all' | TypeGroup

/** The rows the filter keeps. A selection over the answer already read: it never touches a figure or a diagnosis (AC-7.4). */
export const filterRows = (rows: readonly MetricsRow[], filter: TypeFilter): readonly MetricsRow[] =>
  filter === 'all' ? rows : rows.filter((row) => row.typeGroup === filter)

/** One metric of the latest measurement, or `null` for a metric Instagram did not give: shown as a dash, never 0 (AC-5.1). */
export function metricOf(row: MetricsRow, name: string): number | null {
  const metrics = row.latest?.metrics
  if (metrics === undefined || !Object.hasOwn(metrics, name)) return null
  const value = metrics[name]
  return typeof value === 'number' ? value : null
}

/** A rate the server sent in tenths of a percent (`12` is 1.2 %), printed with one decimal by the library formatter. */
export const rateText = (tenths: number): string =>
  formatNumber(tenths / 1000, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** A change with its sign in the text, so colour is never the only signal (design S3): `+120`, `−3`. */
export const signedNumber = (value: number): string => (value > 0 ? `+${formatNumber(value)}` : formatNumber(value))

/** The sentence of a "not measured" reason; a reason this build does not know reads the generic one, never "awaiting" (R-D21). */
export const notMeasuredSentence = (reason: string): string =>
  Object.hasOwn(strings.diag.reason, reason)
    ? strings.diag.reason[reason as keyof typeof strings.diag.reason]
    : strings.diag.generic
