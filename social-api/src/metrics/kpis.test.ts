/** The three KPIs (AC-7.2, AC-7.3, AC-7.12). */
import { describe, expect, it } from "bun:test";
import { followersKpi, kpiFrom, savesSharesSum, viewsSum } from "./kpis";

const snap = (id: string, takenAt: string, followersCount: number) => ({ id, takenAt: new Date(takenAt), followersCount });

describe("followersKpi (AC-7.2)", () => {
  it("is the latest count and a signed change against a snapshot at least 7 days old", () => {
    const kpi = followersKpi(snap("b", "2026-12-20T08:00:00.000Z", 1250), snap("a", "2026-12-13T07:00:00.000Z", 1200));
    expect(kpi).toEqual({ latest: 1250, latestAt: "2026-12-20T08:00:00.000Z", change7d: 50, baselineAt: "2026-12-13T07:00:00.000Z" });
  });
  it("is negative when followers fell", () => {
    expect(followersKpi(snap("b", "2026-12-20T08:00:00.000Z", 1180), snap("a", "2026-12-13T07:00:00.000Z", 1200)).change7d).toBe(-20);
  });
  it("has no change without a baseline: the page says the trend is available after 7 days", () => {
    expect(followersKpi(snap("b", "2026-12-20T08:00:00.000Z", 1250), null)).toEqual({ latest: 1250, latestAt: "2026-12-20T08:00:00.000Z", change7d: null, baselineAt: null });
  });
  it("has no change when the only old snapshot is the latest itself (one snapshot is not a trend)", () => {
    const only = snap("a", "2026-12-01T08:00:00.000Z", 900);
    expect(followersKpi(only, only)).toEqual({ latest: 900, latestAt: "2026-12-01T08:00:00.000Z", change7d: null, baselineAt: null });
  });
  it("is all null with no snapshot", () => {
    expect(followersKpi(null, null)).toEqual({ latest: null, latestAt: null, change7d: null, baselineAt: null });
  });
});

describe("the 7-day sums (AC-7.3)", () => {
  const media = [{ latestMetrics: { views: 100, saved: 3, shares: 2 } }, { latestMetrics: { views: 50 } }, { latestMetrics: null }, { latestMetrics: { reach: 9, saved: 1 } }];
  it("sums each media's latest views, absent as 0, and counts every media", () => {
    expect(viewsSum(media)).toEqual({ total: 150, mediaCount: 4 });
  });
  it("sums saved plus shares, each absent as 0, and counts every media", () => {
    expect(savesSharesSum(media)).toEqual({ total: 6, mediaCount: 4 });
  });
  it("an empty set is zero of zero", () => {
    expect(viewsSum([])).toEqual({ total: 0, mediaCount: 0 });
    expect(savesSharesSum([])).toEqual({ total: 0, mediaCount: 0 });
  });
});

describe("kpiFrom", () => {
  it("is 7 x 24 hours before asOf", () => {
    expect(kpiFrom(new Date("2026-12-20T12:00:00.000Z")).toISOString()).toBe("2026-12-13T12:00:00.000Z");
  });
});
