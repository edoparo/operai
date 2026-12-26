/**
 * Presentation of a measurement's metrics in the detail drawer (design S4 "Figures"; AC-7.8). A fixed order, a label from the
 * catalog, and the two units of the reels' watch times; nothing here measures, compares or judges, and a metric the measurement
 * does not hold is not listed at all (never a 0, AC-5.1).
 *
 * Units, until the live check (T-live) confirms them: Instagram reports the average watch time and the total watch time of a reel in
 * MILLISECONDS. The average is shown in seconds with one decimal ("8.2 s"), the total in whole minutes ("60 min"). If T-live finds
 * another unit, the two divisors below are the only things to change.
 */
import { formatNumber } from '@operai/ui'
import { strings } from '../strings'

/** The metrics this build knows, in the order the drawer lists them. */
export const METRIC_ORDER = [
  'views',
  'reach',
  'likes',
  'comments',
  'saved',
  'shares',
  'total_interactions',
  'ig_reels_avg_watch_time',
  'ig_reels_video_view_total_time',
  'replies',
  'navigation',
] as const

/** The metrics listed after the navigation parts (`navigation_<part>`), still in a fixed order. */
const AFTER_NAVIGATION = ['follows', 'profile_visits'] as const

const AVG_WATCH_TIME = 'ig_reels_avg_watch_time'
const TOTAL_WATCH_TIME = 'ig_reels_video_view_total_time'
const NAVIGATION_PART = /^navigation_(.+)$/

export interface MetricLine {
  /** The platform's own metric name. */
  name: string
  /** The catalog label of a known metric; the name itself for one this build does not know. */
  label: string
  /** False for a name this build has no label for: the drawer shows it in mono, as it is. */
  known: boolean
  /** The figure, formatted for the language, with its unit when it has one. */
  value: string
}

const known = (name: string) => Object.hasOwn(strings.detail.metric, name)

function valueText(name: string, value: number): string {
  if (name === AVG_WATCH_TIME) {
    return strings.detail.seconds(formatNumber(value / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))
  }
  if (name === TOTAL_WATCH_TIME) return strings.detail.minutes(formatNumber(Math.round(value / 60_000)))
  return formatNumber(value)
}

function line(name: string, value: number): MetricLine {
  const part = NAVIGATION_PART.exec(name)?.[1]
  if (part !== undefined) {
    return {
      name,
      label: strings.detail.navigationPart(part.replaceAll('_', ' ')),
      known: true,
      value: valueText(name, value),
    }
  }
  const isKnown = known(name)
  return { name, label: isKnown ? strings.detail.metric[name] : name, known: isKnown, value: valueText(name, value) }
}

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Every metric of a measurement, in the fixed order: the known ones, the navigation parts, follows and profile visits, then any other by name. */
export function metricLines(metrics: Readonly<Record<string, number>>): MetricLine[] {
  const present = Object.keys(metrics)
  const placed = new Set<string>()
  const ordered: string[] = []
  const take = (name: string) => {
    if (Object.hasOwn(metrics, name) && !placed.has(name)) {
      placed.add(name)
      ordered.push(name)
    }
  }
  for (const name of METRIC_ORDER) take(name)
  present
    .filter((name) => NAVIGATION_PART.test(name))
    .sort(byName)
    .forEach(take)
  for (const name of AFTER_NAVIGATION) take(name)
  present
    .filter((name) => !placed.has(name))
    .sort(byName)
    .forEach(take)
  return ordered.map((name) => line(name, metrics[name]))
}
