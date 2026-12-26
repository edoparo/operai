/**
 * The three KPIs (AC-7.2, AC-7.3). Their meaning is FIXED whatever period the page shows (AC-7.12): the followers difference against a
 * snapshot at least 7 days old, and the views and saves plus shares of the media published in the last 7 days. They are computed over
 * their own sets, never from the period's rows, so the object is identical for every period.
 */

import { countOf } from "./counts";

export const KPI_DAYS = 7;
export const KPI_WINDOW_MS = KPI_DAYS * 24 * 60 * 60 * 1000;

/** The start of the 7-day window: a media belongs to it when `publishedAt > kpiFrom(asOf)`, the same strict bound as the period. */
export const kpiFrom = (asOf: Date): Date => new Date(asOf.getTime() - KPI_WINDOW_MS);

export interface FollowerSnapshot {
  readonly id: string;
  readonly takenAt: Date;
  readonly followersCount: number;
}

export interface FollowersKpi {
  readonly latest: number | null;
  readonly latestAt: string | null;
  readonly change7d: number | null;
  readonly baselineAt: string | null;
}

/**
 * `latest` is the newest snapshot that holds a follower count; `baseline` the newest such snapshot taken at or before `asOf − 7 days`.
 * The change needs two different snapshots: when the newest one is itself the baseline (nothing newer exists) there is no trend to
 * show yet, and the page says it is available after 7 days, rather than a 0 that nobody measured.
 */
export function followersKpi(latest: FollowerSnapshot | null, baseline: FollowerSnapshot | null): FollowersKpi {
  if (latest === null) return { latest: null, latestAt: null, change7d: null, baselineAt: null };
  const trend = baseline !== null && baseline.id !== latest.id;
  return {
    latest: latest.followersCount,
    latestAt: latest.takenAt.toISOString(),
    change7d: trend ? latest.followersCount - baseline.followersCount : null,
    baselineAt: trend ? baseline.takenAt.toISOString() : null,
  };
}

export interface KpiMedia {
  /** The numeric members of the media's latest snapshot, or null when it has none. */
  readonly latestMetrics: Readonly<Record<string, number>> | null;
}

export interface Sum {
  readonly total: number;
  readonly mediaCount: number;
}

/** Sums each media's latest `views` (absent = 0); `mediaCount` counts every media of the set, measured or not (AC-7.3). */
export function viewsSum(media: readonly KpiMedia[]): Sum {
  let total = 0;
  for (const item of media) total += item.latestMetrics === null ? 0 : (countOf(item.latestMetrics, "views") ?? 0);
  return { total, mediaCount: media.length };
}

/** Sums each media's latest `saved` plus `shares` (each absent = 0). */
export function savesSharesSum(media: readonly KpiMedia[]): Sum {
  let total = 0;
  for (const item of media) {
    if (item.latestMetrics === null) continue;
    total += (countOf(item.latestMetrics, "saved") ?? 0) + (countOf(item.latestMetrics, "shares") ?? 0);
  }
  return { total, mediaCount: media.length };
}
