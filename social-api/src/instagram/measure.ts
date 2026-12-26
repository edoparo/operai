/**
 * Measuring one media (specs/20261222-postforge plan § The Instagram client: metrics per product type, values, refused metrics, carousels;
 * AC-4.4, AC-5.1, AC-5.5).
 *
 * The prototype's "drop the named metric, else the last one, and remember it" would, on any 4xx that is not about a metric (a story archived
 * early, a deleted media), drop and remember every metric of that product type for good. This port remembers a metric only on evidence:
 *
 *  1. ask for every metric not already remembered as refused;
 *  2. code 100 NAMING some (not all) of the requested metrics: ask again without them — if that works, the named ones are refused and
 *     remembered; if it fails again, the naming was not trustworthy (Meta also lists the VALID metrics in some messages) and step 3 decides;
 *  3. any other 4xx that is about a parameter (code 100 naming none, naming all — an echo of the request — or another client error):
 *     ask each metric alone. A metric refused ALONE with code 100 is remembered, but only when at least one metric was answered (the media
 *     is fine, the metric is not); when every single request fails, the MEDIA is the problem: it is skipped and nothing is remembered;
 *  4. code 10 "Not enough viewers" skips the media and remembers nothing; a dead token, a rate limit or an unavailable Instagram stops the
 *     caller (the `IgError` propagates), because no later media would fare better.
 *
 * A metric absent from an answer is "no value" (Meta: an empty data set instead of 0), never 0.
 */

import { measuredProductType, metricsFor } from "./constants";
import { IgError } from "./errors";
import type { IgMedia, InstagramClient } from "./client";
import type { Secret } from "../lib/secret";

export type MeasurementSkip = "not_enough_viewers" | "unmeasurable";

export type Measurement =
  | {
      readonly outcome: "measured";
      /** Metric → value, finite and ≥ 0; flattened `navigation_<part>` entries included. An absent key is "no value". */
      readonly values: Record<string, number>;
      /** Metrics Instagram refused for this product type, to remember for the account (AC-5.1). Empty most of the time. */
      readonly newlyRefused: string[];
      /** Values in an answer that were not a finite number ≥ 0 and were dropped. */
      readonly droppedValues: number;
    }
  | { readonly outcome: "skipped"; readonly reason: MeasurementSkip };

/** `metric` as a whole word of `text`: `views` is not in `ig_reels_video_view_total_time`, and `likes` is not in `likes_total`. */
function names(text: string, metric: string): boolean {
  return new RegExp(`(?<![A-Za-z0-9_])${metric}(?![A-Za-z0-9_])`).test(text);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const usable = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const PART = /^[a-z0-9_]{1,32}$/;

/** Reads one `data` array into a flat metric → value map. */
function parseData(data: readonly unknown[], requested: ReadonlySet<string>): { values: Record<string, number>; dropped: number } {
  const values: Record<string, number> = {};
  let dropped = 0;
  for (const item of data) {
    if (!isRecord(item)) continue;
    const name = item["name"];
    // Only a metric we asked for: an answer cannot add keys of its own.
    if (typeof name !== "string" || !requested.has(name)) continue;
    const total = item["total_value"];
    const series = item["values"];
    const first = Array.isArray(series) && isRecord(series[0]) ? series[0]["value"] : undefined;
    const raw = (isRecord(total) ? total["value"] : undefined) ?? first;
    if (raw === undefined || raw === null) continue;
    if (usable(raw)) {
      values[name] = raw;
    } else if (isRecord(raw)) {
      // `navigation` broken down by action: the parts and their sum.
      let sum = 0;
      let parts = 0;
      for (const [key, part] of Object.entries(raw)) {
        const partName = key.toLowerCase();
        if (!PART.test(partName) || !usable(part)) {
          dropped += 1;
          continue;
        }
        values[`${name}_${partName}`] = part;
        sum += part;
        parts += 1;
      }
      if (parts > 0) values[name] = sum;
    } else {
      dropped += 1;
    }
  }
  return { values, dropped };
}

type Attempt = { readonly ok: true; readonly values: Record<string, number>; readonly dropped: number } | { readonly ok: false; readonly error: IgError };

/**
 * `refused` is what the account already remembers for this media's product type. Throws `IgError` for `token_invalid`, `rate_limited` and
 * `instagram_unavailable` (the run's decision); everything else about this one media is a returned `skipped`.
 */
export async function measureMedia(client: InstagramClient, token: Secret, media: IgMedia, refused: ReadonlySet<string>): Promise<Measurement> {
  const requested = metricsFor(media.productType).filter((metric) => !refused.has(metric));

  const attempt = async (metrics: readonly string[]): Promise<Attempt> => {
    try {
      const answer = await client.insights(token, media.id, metrics);
      return { ok: true, ...parseData(answer.data, new Set(metrics)) };
    } catch (error) {
      if (!(error instanceof IgError)) throw error;
      // Only a failure about THIS media's request is handled here; the others end the run.
      if (error.kind === "invalid_parameter" || error.kind === "client_error" || error.kind === "not_enough_viewers") return { ok: false, error };
      throw error;
    }
  };

  const finish = (values: Record<string, number>, dropped: number, newlyRefused: string[]): Measurement => {
    // A carousel's insights carry no likes or comments (AC-4.4): its own counters are recorded under those names. Only FEED, only when
    // the insight is absent, only when Instagram sent the counter.
    if (measuredProductType(media.productType) === "FEED") {
      if (values["likes"] === undefined && media.likeCount !== null) values["likes"] = media.likeCount;
      if (values["comments"] === undefined && media.commentsCount !== null) values["comments"] = media.commentsCount;
    }
    return { outcome: "measured", values, newlyRefused, droppedValues: dropped };
  };

  if (requested.length === 0) return finish({}, 0, []);

  // 1. Everything not already refused.
  const first = await attempt(requested);
  if (first.ok) return finish(first.values, first.dropped, []);
  if (first.error.kind === "not_enough_viewers") return { outcome: "skipped", reason: "not_enough_viewers" };

  // One metric asked and refused: asking it again alone would be the same request. Its message may be an echo of the request, so it is
  // not remembered on that alone (it is asked again next time, which costs one call, instead of being lost for good).
  if (requested.length === 1) return { outcome: "skipped", reason: "unmeasurable" };

  // 2. Code 100 naming some, not all, of the metrics: try without them. (Naming all is an echo of the request, not a verdict.)
  if (first.error.kind === "invalid_parameter" && first.error.detail !== undefined) {
    const detail = first.error.detail;
    const named = requested.filter((metric) => names(detail, metric));
    if (named.length > 0 && named.length < requested.length) {
      const rest = requested.filter((metric) => !named.includes(metric));
      const second = await attempt(rest);
      if (second.ok) return finish(second.values, second.dropped, named);
      if (second.error.kind === "not_enough_viewers") return { outcome: "skipped", reason: "not_enough_viewers" };
    }
  }

  // 3. Ask each metric alone.
  const values: Record<string, number> = {};
  let dropped = 0;
  let answered = 0;
  const refusedAlone: string[] = [];
  for (const metric of requested) {
    const single = await attempt([metric]);
    if (single.ok) {
      answered += 1;
      dropped += single.dropped;
      Object.assign(values, single.values);
      continue;
    }
    if (single.error.kind === "not_enough_viewers") return { outcome: "skipped", reason: "not_enough_viewers" };
    if (single.error.kind === "invalid_parameter") refusedAlone.push(metric);
  }
  // Nothing answered: the media (deleted, archived, a story that ended) is the problem, not the metrics.
  if (answered === 0) return { outcome: "skipped", reason: "unmeasurable" };
  return finish(values, dropped, refusedAlone);
}
