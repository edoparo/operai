/**
 * The Metrics page's period (AC-7.12, R-D18): 30, 60, 90 or 365 days, 60 when none is asked. A media belongs to it when
 * `publishedAt > periodFrom`, `periodFrom = asOf − periodDays × 24 h` (instants, not Zurich calendar days).
 */

import { z } from "@hono/zod-openapi";

export const PERIOD_DAYS = [30, 60, 90, 365] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];
export const DEFAULT_PERIOD_DAYS: PeriodDays = 60;

/**
 * The query. Only the four canonical spellings pass: `060`, `60.0`, `+60`, ` 60`, an empty value and a repeated parameter (an array
 * to the validator) all fail the enum, and the failing member is `periodDays`, which the 400 names as `field`.
 */
export const PeriodQuery = z.object({
  periodDays: z
    .enum(["30", "60", "90", "365"])
    .transform((value) => Number(value) as PeriodDays)
    .optional()
    .openapi({ type: "integer", enum: [30, 60, 90, 365], default: 60, description: "The period in days. 60 when absent. Any other value is a 400 `invalid_request` with `field: \"periodDays\"`." }),
});

export const periodFrom = (asOf: Date, periodDays: number): Date => new Date(asOf.getTime() - periodDays * 24 * 60 * 60 * 1000);

/** In the period: strictly after `periodFrom`. */
export const inPeriod = (publishedAt: Date, from: Date): boolean => publishedAt.getTime() > from.getTime();
