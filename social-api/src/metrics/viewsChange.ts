/**
 * The change of a row's views (AC-7.5): the latest `views` minus the `views` of the latest snapshot taken at least 20 hours before the
 * latest one (the loader finds that snapshot; the prototype's lateral join). Null when either snapshot is missing or lacks `views`:
 * the figure is a difference of two measurements, never of a measurement and a guess.
 */

import { countOf } from "./counts";

export const VIEWS_CHANGE_BASELINE_HOURS = 20;

export interface ViewsChange {
  readonly baselineTakenAt: string;
  readonly delta: number;
}

export function viewsChange(
  latest: { readonly metrics: Readonly<Record<string, number>> } | null,
  baseline: { readonly takenAt: Date; readonly metrics: Readonly<Record<string, number>> } | null,
): ViewsChange | null {
  if (latest === null || baseline === null) return null;
  const now = countOf(latest.metrics, "views");
  const before = countOf(baseline.metrics, "views");
  if (now === null || before === null) return null;
  return { baselineTakenAt: baseline.takenAt.toISOString(), delta: now - before };
}
