/** Rate and views-change vectors (AC-7.5, plan § Metrics page figures). */
import { describe, expect, it } from "bun:test";
import { numericMetrics } from "./counts";
import { rateBaseOf, rowRates, tenthsOfPercent } from "./rates";
import { viewsChange } from "./viewsChange";

describe("tenthsOfPercent: round half up, once, over a base of at least 1", () => {
  const vectors: Array<[number, number, number]> = [
    [1, 1000, 1], // 0.1 %
    [3, 7, 429], // 428.57 -> 429
    [1, 8, 125], // 125.0
    [1, 16, 63], // 62.5 -> 63 (a half goes up)
    [1, 3, 333],
    [2, 3, 667],
    [0, 500, 0],
    [5, 0, 5000], // base 0 divides by 1
    [7, 1, 7000],
  ];
  for (const [n, base, expected] of vectors) {
    it(`${n} over ${base} is ${expected}`, () => expect(tenthsOfPercent(n, base)).toBe(expected));
  }
  it("is exact for counts beyond what a float multiplies safely", () => {
    expect(tenthsOfPercent(9_007_199_254_740_991, 9_007_199_254_740_991)).toBe(1000);
  });
});

describe("rowRates", () => {
  it("is over reach when the measurement has it", () => {
    expect(rowRates({ reach: 1000, views: 5000, saved: 12, shares: 3 })).toEqual({ base: "reach", savedTenthsPct: 12, sharesTenthsPct: 3 });
  });
  it("is over views when reach is absent", () => {
    expect(rowRates({ views: 400, saved: 4, shares: 1 })).toEqual({ base: "views", savedTenthsPct: 10, sharesTenthsPct: 3 });
  });
  it("a reach of 0 is a base (of 1), not an absent one", () => {
    expect(rowRates({ reach: 0, views: 100, saved: 2 })).toEqual({ base: "reach", savedTenthsPct: 2000, sharesTenthsPct: null });
  });
  it("an absent metric has no rate, never 0", () => {
    expect(rowRates({ reach: 100 })).toEqual({ base: "reach", savedTenthsPct: null, sharesTenthsPct: null });
  });
  it("has no base without reach and views, and no measurement, no rate", () => {
    expect(rowRates({ saved: 3, likes: 9 })).toEqual({ base: null, savedTenthsPct: null, sharesTenthsPct: null });
    expect(rowRates(null)).toEqual({ base: null, savedTenthsPct: null, sharesTenthsPct: null });
  });
  it("reads a stored value that is not a number as absent", () => {
    const stored = numericMetrics({ reach: "100", views: { a: 1 }, saved: 2, shares: null });
    expect(stored).toEqual({ saved: 2 });
    expect(rateBaseOf(stored)).toBeNull();
  });
  it("a prototype key in the stored JSON becomes no member", () => {
    const stored = numericMetrics(JSON.parse('{"__proto__": 5, "views": 3}'));
    expect(Object.keys(stored)).toEqual(["views"]);
  });
});

describe("viewsChange (AC-7.5)", () => {
  const baseline = { takenAt: new Date("2026-12-19T10:00:00.000Z"), metrics: { views: 120 } };
  it("is the latest views minus the baseline's, with the baseline's instant", () => {
    expect(viewsChange({ metrics: { views: 150 } }, baseline)).toEqual({ baselineTakenAt: "2026-12-19T10:00:00.000Z", delta: 30 });
  });
  it("can be negative or zero", () => {
    expect(viewsChange({ metrics: { views: 100 } }, baseline)?.delta).toBe(-20);
    expect(viewsChange({ metrics: { views: 120 } }, baseline)?.delta).toBe(0);
  });
  it("is null without a baseline, without a latest, or when either lacks views", () => {
    expect(viewsChange({ metrics: { views: 1 } }, null)).toBeNull();
    expect(viewsChange(null, baseline)).toBeNull();
    expect(viewsChange({ metrics: { reach: 5 } }, baseline)).toBeNull();
    expect(viewsChange({ metrics: { views: 5 } }, { takenAt: baseline.takenAt, metrics: { reach: 3 } })).toBeNull();
  });
});
