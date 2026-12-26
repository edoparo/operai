import type { PeriodDays } from './types'

/** The four periods of the media card (AC-7.12), the order of its control. */
export const PERIODS: readonly PeriodDays[] = [30, 60, 90, 365]

/** The period when the address names none (AC-7.12). */
export const DEFAULT_PERIOD: PeriodDays = 60

const isPeriod = (value: unknown): value is PeriodDays => PERIODS.some((period) => period === value)

/**
 * The period an address asks for (design F7c, plan R-D18). The router hands over what it parsed from `?period=`: a number for
 * `60`, a string for `060` or `"60"`, an array for a repeated parameter. Only a canonical one of the four values is accepted
 * (a string must be exactly its digits); nothing named at all reads 60 and is left alone; anything else reads 60 and says it was
 * `corrected`, so the page rewrites the address (with `replace`) before any request. The API therefore only ever receives a value
 * the control offered.
 */
export function readPeriod(raw: unknown): { period: PeriodDays; corrected: boolean } {
  if (raw === undefined) return { period: DEFAULT_PERIOD, corrected: false }
  if (isPeriod(raw)) return { period: raw, corrected: false }
  if (typeof raw === 'string') {
    const match = PERIODS.find((period) => String(period) === raw)
    if (match !== undefined) return { period: match, corrected: true }
  }
  return { period: DEFAULT_PERIOD, corrected: true }
}
