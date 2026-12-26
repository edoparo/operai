import { describe, expect, it } from "bun:test";
import { inTrackingWindow, TRACKING_DAYS, TRACKING_WINDOW_MS } from "./trackingWindow";

const AT = new Date("2026-12-23T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

describe("inTrackingWindow (AC-5.3: the one window test of the listing's stop and of the diagnosis)", () => {
  it("is 60 days of 24 hours", () => {
    expect(TRACKING_DAYS).toBe(60);
    expect(TRACKING_WINDOW_MS).toBe(60 * DAY);
  });

  it("is out exactly at `at − 60 d` (the bound is strict)", () => {
    expect(inTrackingWindow(new Date(AT.getTime() - 60 * DAY), AT)).toBe(false);
  });

  it("is in one millisecond later", () => {
    expect(inTrackingWindow(new Date(AT.getTime() - 60 * DAY + 1), AT)).toBe(true);
  });

  it("is out one millisecond earlier", () => {
    expect(inTrackingWindow(new Date(AT.getTime() - 60 * DAY - 1), AT)).toBe(false);
  });

  it("is in for now and for a media published after `at` (a clock skew is not a reason to stop)", () => {
    expect(inTrackingWindow(AT, AT)).toBe(true);
    expect(inTrackingWindow(new Date(AT.getTime() + 1000), AT)).toBe(true);
  });

  it("is out for an invalid date, never in", () => {
    expect(inTrackingWindow(new Date(Number.NaN), AT)).toBe(false);
    expect(inTrackingWindow(AT, new Date(Number.NaN))).toBe(false);
  });
});
