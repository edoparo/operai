/**
 * The diagnosis of a media (AC-5.4, AC-7.6, AC-7.7; plan § Metrics page figures, R-D18, R-D19, R-D21, R-D22): ONE implementation, with
 * golden vectors (`diagnosis-vectors.json`), because spec B and any later reader of a media's metrics must read it identically.
 *
 * A media with a usable measurement is judged against the other media of its account and product type published in the chosen period
 * that also have one, itself included. A media without one gets the FIRST of: `story_ended_unread`, `no_platform_data`,
 * `outside_tracking_window`, else `awaiting`. For a media without a usable measurement `not_measured` holds exactly when no run will
 * measure it again (`noRunWillMeasure`), so nothing reads `awaiting` forever.
 *
 * Arithmetic is exact: every value is a fraction of non-negative integers compared by cross-multiplication in BigInt, so the strict
 * `< 0.6 × median` never turns on a float rounding.
 */

import { countOf, has } from "./counts";
import { rateBaseOf } from "./rates";
import { inTrackingWindow } from "../sync/trackingWindow";
import { inPeriod, periodFrom } from "./period";

export const RULES = ["views", "saved", "comments", "likes", "shares"] as const;
export type Rule = (typeof RULES)[number];

/** Peers needed, the media itself included (AC-7.6). */
export const MIN_PEERS = 3;

export type NotMeasuredReason = "story_ended_unread" | "no_platform_data" | "outside_tracking_window";

export type Diagnosis =
  | { readonly kind: "awaiting" | "too_few_peers" | "in_line" }
  | { readonly kind: "not_measured"; readonly reason: NotMeasuredReason }
  | { readonly kind: "flagged"; readonly rule: Rule };

/** What the diagnosis reads of a media: nothing else is looked at. */
export interface MediaFact {
  readonly id: string;
  readonly productType: string;
  readonly publishedAt: Date;
  readonly storyEndedAt: Date | null;
  /** The newest snapshot, its numeric members only; `null` when the media has no snapshot. */
  readonly latest: { readonly takenAt: Date; readonly metrics: Readonly<Record<string, number>> } | null;
}

const isStory = (fact: Pick<MediaFact, "productType">): boolean => fact.productType === "STORY";

/**
 * Whether a run will measure this media again: an ended story's snapshots are final (AC-5.4), and a media past the tracking window is
 * never listed again (AC-5.3). The window test is the run's own function, at `asOf`.
 */
export function noRunWillMeasure(fact: Pick<MediaFact, "productType" | "storyEndedAt" | "publishedAt">, asOf: Date): boolean {
  return (isStory(fact) && fact.storyEndedAt !== null) || !inTrackingWindow(fact.publishedAt, asOf);
}

/** The LATEST snapshot holds `views` or `reach` (the key present, 0 included). An earlier snapshot never counts. */
export function hasUsableMeasurement(fact: Pick<MediaFact, "latest">): boolean {
  return fact.latest !== null && (has(fact.latest.metrics, "views") || has(fact.latest.metrics, "reach"));
}

// ─── Exact fractions ─────────────────────────────────────────────────────────

interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

const compare = (a: Fraction, b: Fraction): number => {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
};

/** The value of a rule for a measurement, or `undefined` when the measurement has no figure for it (a missing metric is not a 0). */
function valueOf(rule: Rule, metrics: Readonly<Record<string, number>>): Fraction | undefined {
  if (rule === "views") {
    const views = countOf(metrics, "views");
    return views === null ? undefined : { n: BigInt(views), d: 1n };
  }
  const n = countOf(metrics, rule);
  const base = rateBaseOf(metrics);
  if (n === null || base === null) return undefined;
  return { n: BigInt(n), d: BigInt(Math.max(1, base.value)) };
}

/** The upper of the two middle values for an even count. */
const median = (values: Fraction[]): Fraction => [...values].sort(compare)[Math.floor(values.length / 2)]!;

// ─── The peers of a period ───────────────────────────────────────────────────

interface TypePeers {
  readonly count: number;
  /** Per rule, the median of the peers' values; `null` when no peer has one or the median is 0 (the rule is ignored). */
  readonly medians: Readonly<Record<Rule, Fraction | null>>;
}

export interface DiagnosisContext {
  readonly byProductType: ReadonlyMap<string, TypePeers>;
}

/**
 * Builds the references once for a whole period: `facts` are the account's media published in the period, any type, measured or not.
 * Judging a media afterwards is constant work, so a 365-day answer of thousands of rows stays linear.
 */
export function buildDiagnosisContext(facts: readonly MediaFact[]): DiagnosisContext {
  const groups = new Map<string, MediaFact[]>();
  for (const fact of facts) {
    if (!hasUsableMeasurement(fact)) continue;
    const group = groups.get(fact.productType);
    if (group) group.push(fact);
    else groups.set(fact.productType, [fact]);
  }
  const byProductType = new Map<string, TypePeers>();
  for (const [productType, peers] of groups) {
    const medians = {} as Record<Rule, Fraction | null>;
    for (const rule of RULES) {
      const values = peers.flatMap((peer) => {
        const value = valueOf(rule, peer.latest!.metrics);
        return value === undefined ? [] : [value];
      });
      const middle = values.length === 0 ? null : median(values);
      medians[rule] = middle === null || middle.n === 0n ? null : middle;
    }
    byProductType.set(productType, { count: peers.length, medians });
  }
  return { byProductType };
}

/** `value < 0.6 × median`, strictly, as `10·vn·md < 6·mn·vd`. */
const belowThreshold = (value: Fraction, middle: Fraction): boolean => 10n * value.n * middle.d < 6n * middle.n * value.d;

/** Compares `value / median` of two flagged rules: negative when `a` is the lower ratio. */
const compareRatios = (a: { value: Fraction; middle: Fraction }, b: { value: Fraction; middle: Fraction }): number =>
  compare({ n: a.value.n * a.middle.d, d: a.value.d * a.middle.n }, { n: b.value.n * b.middle.d, d: b.value.d * b.middle.n });

/**
 * The diagnosis of one media within the period `context` was built from. `fact` must be one of the facts the context was built from
 * (its measurement is part of its own peers).
 */
export function diagnose(fact: MediaFact, context: DiagnosisContext, asOf: Date): Diagnosis {
  if (!hasUsableMeasurement(fact)) return unmeasured(fact, asOf);

  const peers = context.byProductType.get(fact.productType);
  if (peers === undefined || peers.count < MIN_PEERS) return { kind: "too_few_peers" };

  let lowest: { rule: Rule; value: Fraction; middle: Fraction } | null = null;
  for (const rule of RULES) {
    const middle = peers.medians[rule];
    if (middle === null) continue;
    const value = valueOf(rule, fact.latest!.metrics);
    if (value === undefined || !belowThreshold(value, middle)) continue;
    // Strictly lower wins, so a tie goes to the earlier rule in RULES' order.
    if (lowest === null || compareRatios({ value, middle }, lowest) < 0) lowest = { rule, value, middle };
  }
  return lowest === null ? { kind: "in_line" } : { kind: "flagged", rule: lowest.rule };
}

/** A media without a usable measurement: the first case that applies (AC-7.6's order). Depends on the media and `asOf` only. */
function unmeasured(fact: MediaFact, asOf: Date): Diagnosis {
  const hasSnapshot = fact.latest !== null;
  if (isStory(fact) && fact.storyEndedAt !== null && !hasSnapshot) return { kind: "not_measured", reason: "story_ended_unread" };
  if (noRunWillMeasure(fact, asOf) && hasSnapshot) return { kind: "not_measured", reason: "no_platform_data" };
  if (!hasSnapshot && !inTrackingWindow(fact.publishedAt, asOf)) return { kind: "not_measured", reason: "outside_tracking_window" };
  return { kind: "awaiting" };
}

/** `notes.story.endedUnread` ⟺ the reason `story_ended_unread`: computed from the one rule, never from the diagnosis text. */
export const isEndedUnread = (fact: MediaFact): boolean => isStory(fact) && fact.storyEndedAt !== null && fact.latest === null;

/**
 * The diagnosis of every media of a period, by id: the peers are the media of `facts` published within `periodDays` of `asOf`
 * (`publishedAt > periodFrom`). A fact outside the period has no entry. The production path and the golden vectors both come here.
 */
export function judgePeriod(facts: readonly MediaFact[], asOf: Date, periodDays: number): Map<string, Diagnosis> {
  const from = periodFrom(asOf, periodDays);
  const inside = facts.filter((fact) => inPeriod(fact.publishedAt, from));
  const context = buildDiagnosisContext(inside);
  return new Map(inside.map((fact) => [fact.id, diagnose(fact, context, asOf)]));
}
