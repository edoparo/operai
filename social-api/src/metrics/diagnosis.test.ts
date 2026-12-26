/**
 * The diagnosis against its golden vectors (AC-5.4, AC-7.6, AC-7.7, AC-7.12). The vectors are data (`diagnosis-vectors.json`), each with
 * its own `asOf` and period, and are run through `judgePeriod`, the function the answer itself is built with.
 */
import { describe, expect, it } from "bun:test";
import vectorFile from "./diagnosis-vectors.json";
import { isEndedUnread, judgePeriod, noRunWillMeasure, hasUsableMeasurement, type Diagnosis, type MediaFact } from "./diagnosis";
import { numericMetrics } from "./counts";
import { inTrackingWindow, TRACKING_WINDOW_MS } from "../sync/trackingWindow";

interface Vector {
  name: string;
  asOf: string;
  periodDays: number;
  subject: string;
  media: Array<{ id: string; productType: string; publishedAt: string; storyEndedAt: string | null; snapshots: Array<{ takenAt: string; metrics: Record<string, number> }> }>;
  peers?: Array<{ metrics: Record<string, number> }>;
  expect: Diagnosis;
}

/** `-60d+1ms`, `+2h`, `-1d`: instants relative to `asOf`. Anything else is an ISO instant. */
function at(asOf: Date, text: string): Date {
  if (!/^[+-]/.test(text)) return new Date(text);
  const unit = { d: 86_400_000, h: 3_600_000, ms: 1 } as const;
  let ms = asOf.getTime();
  for (const [, sign, amount, u] of text.matchAll(/([+-])(\d+)(d|h|ms)/g)) ms += (sign === "-" ? -1 : 1) * Number(amount) * unit[u as keyof typeof unit];
  return new Date(ms);
}

function factsOf(vector: Vector): { asOf: Date; facts: MediaFact[] } {
  const asOf = new Date(vector.asOf);
  const subject = vector.media.find((m) => m.id === vector.subject)!;
  const items = [
    ...vector.media,
    ...(vector.peers ?? []).map((p, i) => ({
      id: `peer-${i}`,
      productType: subject.productType,
      publishedAt: "-1d",
      storyEndedAt: null,
      snapshots: [{ takenAt: "-1h", metrics: p.metrics }],
    })),
  ];
  const facts = items.map((m): MediaFact => {
    const snapshots = m.snapshots.map((s) => ({ takenAt: at(asOf, s.takenAt), metrics: numericMetrics(s.metrics) })).sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime());
    return { id: m.id, productType: m.productType, publishedAt: at(asOf, m.publishedAt), storyEndedAt: m.storyEndedAt === null ? null : at(asOf, m.storyEndedAt), latest: snapshots.at(-1) ?? null };
  });
  return { asOf, facts };
}

const vectors = vectorFile.vectors as unknown as Vector[];
const PERIODS = [30, 60, 90, 365] as const;

describe("diagnosis vectors (AC-5.4, AC-7.6, AC-7.7)", () => {
  it("holds a vector for every case the AC-7.6 row lists", () => {
    const names = vectors.map((v) => v.name);
    const reasons = (kind: string, reason?: string) => vectors.filter((v) => v.expect.kind === kind && (reason === undefined || (v.expect as { reason?: string }).reason === reason)).length;
    expect(reasons("not_measured", "story_ended_unread")).toBeGreaterThanOrEqual(2);
    expect(reasons("not_measured", "no_platform_data")).toBeGreaterThanOrEqual(7);
    expect(reasons("not_measured", "outside_tracking_window")).toBeGreaterThanOrEqual(3);
    expect(reasons("awaiting")).toBeGreaterThanOrEqual(8);
    expect(names.filter((n) => n.startsWith("period:")).length).toBeGreaterThanOrEqual(4);
    expect(new Set(names).size).toBe(names.length);
  });

  for (const vector of vectors) {
    it(vector.name, () => {
      const { asOf, facts } = factsOf(vector);
      expect(judgePeriod(facts, asOf, vector.periodDays).get(vector.subject)).toEqual(vector.expect);
    });
  }

  it("partition: for a media without a usable measurement, `not_measured` holds exactly when no run will measure it again", () => {
    let checked = 0;
    for (const vector of vectors) {
      const { asOf, facts } = factsOf(vector);
      const subject = facts.find((f) => f.id === vector.subject)!;
      if (hasUsableMeasurement(subject)) continue;
      const diagnosis = judgePeriod(facts, asOf, vector.periodDays).get(subject.id)!;
      expect([vector.name, diagnosis.kind === "not_measured"]).toEqual([vector.name, noRunWillMeasure(subject, asOf)]);
      expect([vector.name, diagnosis.kind === "awaiting"]).toEqual([vector.name, !noRunWillMeasure(subject, asOf)]);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });

  it("`endedUnread` holds exactly for the reason story_ended_unread, over every vector", () => {
    for (const vector of vectors) {
      const { asOf, facts } = factsOf(vector);
      const subject = facts.find((f) => f.id === vector.subject)!;
      const diagnosis = judgePeriod(facts, asOf, vector.periodDays).get(subject.id)!;
      const unread = diagnosis.kind === "not_measured" && diagnosis.reason === "story_ended_unread";
      expect([vector.name, isEndedUnread(subject)]).toEqual([vector.name, unread]);
    }
  });

  it("a media that is not measured or awaiting reads the same under every period that keeps it in the rows", () => {
    let compared = 0;
    for (const vector of vectors) {
      if (vector.expect.kind !== "awaiting" && vector.expect.kind !== "not_measured") continue;
      const { asOf, facts } = factsOf(vector);
      const seen = PERIODS.flatMap((days) => {
        const diagnosis = judgePeriod(facts, asOf, days).get(vector.subject);
        return diagnosis === undefined ? [] : [diagnosis];
      });
      for (const diagnosis of seen) expect([vector.name, diagnosis]).toEqual([vector.name, vector.expect]);
      compared += seen.length;
    }
    expect(compared).toBeGreaterThan(40);
  });

  it("a media outside the period has no diagnosis at all", () => {
    const vector = vectors.find((v) => v.name.startsWith("outside_tracking_window: REELS published 200"))!;
    const { asOf, facts } = factsOf(vector);
    expect(judgePeriod(facts, asOf, 90).has(vector.subject)).toBe(false);
    expect(judgePeriod(facts, asOf, 365).has(vector.subject)).toBe(true);
  });
});

describe("inTrackingWindow, the function the run's listing stop also calls (AC-5.3)", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  it("is out at exactly 60 days and in a millisecond later", () => {
    expect(inTrackingWindow(new Date(now.getTime() - TRACKING_WINDOW_MS), now)).toBe(false);
    expect(inTrackingWindow(new Date(now.getTime() - TRACKING_WINDOW_MS + 1), now)).toBe(true);
  });
  it("is what noRunWillMeasure reads: a FEED media at the boundary", () => {
    const base = { productType: "FEED", storyEndedAt: null };
    expect(noRunWillMeasure({ ...base, publishedAt: new Date(now.getTime() - TRACKING_WINDOW_MS) }, now)).toBe(true);
    expect(noRunWillMeasure({ ...base, publishedAt: new Date(now.getTime() - TRACKING_WINDOW_MS + 1) }, now)).toBe(false);
  });
  it("an ended story is never measured again at any age; a live story ages out like any media", () => {
    const published = new Date(now.getTime() - 1000);
    expect(noRunWillMeasure({ productType: "STORY", storyEndedAt: new Date(), publishedAt: published }, now)).toBe(true);
    expect(noRunWillMeasure({ productType: "STORY", storyEndedAt: null, publishedAt: published }, now)).toBe(false);
  });
});
