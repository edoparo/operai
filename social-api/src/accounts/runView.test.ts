import { describe, expect, it } from "bun:test";
import { nextManualAt, runOutcome, runningRunId, toRunView, RunViewSchema } from "./runView";

const NOW = new Date("2026-12-23T12:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);
const open = { id: "r1", endedAt: null, outcome: null };

describe("runOutcome (AC-4.10, R-B2): derived from the account's live lease, never from open rows", () => {
  it("an ended run reads its own outcome, whatever the lease says", () => {
    const lease = { leaseRunId: "r1", leaseUntil: at(60_000) };
    expect(runOutcome({ id: "r1", endedAt: NOW, outcome: "ok" }, lease, NOW)).toBe("ok");
    expect(runOutcome({ id: "r1", endedAt: NOW, outcome: "failed" }, lease, NOW)).toBe("failed");
  });
  it("an open run holding the live lease is running", () => {
    expect(runOutcome(open, { leaseRunId: "r1", leaseUntil: at(1) }, NOW)).toBe("running");
  });
  it("an open run with no lease, another run's lease or a lapsed one is interrupted", () => {
    expect(runOutcome(open, { leaseRunId: null, leaseUntil: null }, NOW)).toBe("interrupted");
    expect(runOutcome(open, { leaseRunId: "r2", leaseUntil: at(60_000) }, NOW)).toBe("interrupted");
    expect(runOutcome(open, { leaseRunId: "r1", leaseUntil: at(-1) }, NOW)).toBe("interrupted");
  });
  it("the boundary is leaseUntil > now: at the very instant the lease has lapsed", () => {
    expect(runOutcome(open, { leaseRunId: "r1", leaseUntil: at(0) }, NOW)).toBe("interrupted");
  });
  it("two open runs of one account: only the lease holder reads running", () => {
    const lease = { leaseRunId: "r2", leaseUntil: at(60_000) };
    expect([runOutcome({ ...open, id: "r1" }, lease, NOW), runOutcome({ ...open, id: "r2" }, lease, NOW)]).toEqual(["interrupted", "running"]);
  });
});

describe("runningRunId", () => {
  it("is the lease's run while live, else null", () => {
    expect(runningRunId({ leaseRunId: "r1", leaseUntil: at(1) }, NOW)).toBe("r1");
    expect(runningRunId({ leaseRunId: "r1", leaseUntil: at(0) }, NOW)).toBeNull();
    expect(runningRunId({ leaseRunId: null, leaseUntil: null }, NOW)).toBeNull();
  });
});

describe("nextManualAt", () => {
  it("is the newest run's start plus five minutes while that is in the future", () => {
    expect(nextManualAt(at(-60_000), NOW)).toBe(at(4 * 60_000).toISOString());
    expect(nextManualAt(at(-5 * 60_000), NOW)).toBeNull();
    expect(nextManualAt(null, NOW)).toBeNull();
  });

  // Literal minutes, never the constant: a test written against the constant moves with it and proves nothing (AC-4.12 boundary).
  it("the gap is exactly five minutes: still waiting 1 ms before it ends, free at it and after, reporting the start plus 300 s", () => {
    expect(nextManualAt(at(-(5 * 60_000 - 1)), NOW)).toBe(at(1).toISOString());
    expect(nextManualAt(at(-5 * 60_000), NOW)).toBeNull();
    expect(nextManualAt(at(-(5 * 60_000 + 1)), NOW)).toBeNull();
    expect(nextManualAt(at(-4 * 60_000 - 30_000), NOW)).toBe(at(30_000).toISOString());
    expect(nextManualAt(at(-5 * 60_000 - 30_000), NOW)).toBeNull();
    expect(nextManualAt(at(0), NOW)).toBe("2026-12-23T12:05:00.000Z");
  });
});

describe("toRunView", () => {
  it("has exactly the contract's thirteen members and never the operator-only fields", () => {
    const view = toRunView(
      { id: "r1", accountId: "a", trigger: "manual", startedAt: NOW, endedAt: null, outcome: null, mediaSeen: null, storiesSeen: null, snapshotsWritten: null, mediaSkipped: null, thumbnailsStored: null, warningCode: null, errorCode: null },
      { leaseRunId: "r1", leaseUntil: at(1000) },
      NOW,
    );
    expect(Object.keys(view).sort()).toEqual(
      ["accountId", "endedAt", "errorCode", "id", "mediaSeen", "mediaSkipped", "outcome", "snapshotsWritten", "startedAt", "storiesSeen", "thumbnailsStored", "trigger", "warningCode"],
    );
    expect(view.outcome).toBe("running");
    expect(RunViewSchema.safeParse(view).success).toBe(true);
  });
});
