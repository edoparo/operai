/**
 * The rates of a row (AC-7.5): saves and shares over reach, over views when reach is absent. Computed here, once, in tenths of a percent
 * (rounded half up, one rounding), so the page prints `n / 10` and computes nothing. The base is never less than 1.
 *
 * "Absent" is the key's absence: a reach of 0 is a base (of 1), unlike the prototype's `reach || views` (plan § Metrics page figures).
 */

import { countOf, has } from "./counts";

export type RateBase = "reach" | "views";

/** `reach` when the measurement has it, else `views`, else none. The figure is the one the rule divides by, before the floor of 1. */
export function rateBaseOf(metrics: Readonly<Record<string, number>>): { readonly base: RateBase; readonly value: number } | null {
  for (const name of ["reach", "views"] as const) {
    if (!has(metrics, name)) continue;
    const value = countOf(metrics, name);
    if (value !== null) return { base: name, value };
    return null; // present but not a count: no rate rather than a rate of a guess
  }
  return null;
}

/** `round_half_up(n × 1000 / max(1, base))`, exactly, whatever the size of the counts. */
export function tenthsOfPercent(n: number, base: number): number {
  const divisor = BigInt(Math.max(1, base));
  return Number((2n * BigInt(n) * 1000n + divisor) / (2n * divisor));
}

export interface RowRates {
  readonly base: RateBase | null;
  readonly savedTenthsPct: number | null;
  readonly sharesTenthsPct: number | null;
}

/** The rates of a row's latest measurement; all null without a measurement or without a base. A metric that is absent has no rate. */
export function rowRates(metrics: Readonly<Record<string, number>> | null): RowRates {
  const none: RowRates = { base: null, savedTenthsPct: null, sharesTenthsPct: null };
  if (metrics === null) return none;
  const base = rateBaseOf(metrics);
  if (base === null) return none;
  const rate = (name: string): number | null => {
    const n = countOf(metrics, name);
    return n === null ? null : tenthsOfPercent(n, base.value);
  };
  return { base: base.base, savedTenthsPct: rate("saved"), sharesTenthsPct: rate("shares") };
}
