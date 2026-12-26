/**
 * The tick (specs/20261222-postforge plan § The tick; AC-4.1, AC-4.5, AC-4.11): due accounts get a run, a disconnected one none, runs do
 * not wait for each other, two instances ticking together start each account once, and the in-process timer is off under test.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { FAKE_ACCOUNTS, startFakeInstagram } from "../../test-support/fakeInstagram";
import { db, env, makeAccount, resetWorld } from "../../test-support/world";
import { createGate, makeConnectedAccount } from "../../test-support/syncWorld";
import { finishRun } from "./run";
import { MAX_CONCURRENT_RUNS, activeRuns, startSyncScheduler, tick } from "./scheduler";

const fake = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = fake.url;
const second = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env["DATABASE_URL"] }) });
afterAll(() => {
  fake.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
});
beforeEach(async () => {
  await resetWorld();
  fake.reset();
});

const emptyStats = { mediaSeen: 0, storiesSeen: 0, snapshotsWritten: 0, mediaSkipped: 0, thumbnailsStored: 0 };
/** A run that ends at once and does nothing else. */
const instantRun = async (claim: { accountId: string; runId: string }) => {
  await finishRun({ accountId: claim.accountId, runId: claim.runId, outcome: "ok", errorCode: null, warningCode: null, errorMessage: null, stats: emptyStats });
  return { outcome: "ok" as const, errorCode: null, warningCode: null };
};

describe("tick (AC-4.1)", () => {
  it("runs a connected due account for real, and records no run for a disconnected one", async () => {
    const connected = await makeConnectedAccount();
    const disconnected = await makeAccount({ platformAccountId: FAKE_ACCOUNTS.other.userId });
    const started = await tick();
    expect(started.map((s) => s.claim.accountId)).toEqual([connected.id]);
    expect((await started[0]!.finished).outcome).toBe("ok");
    expect(await db.syncRun.count({ where: { accountId: disconnected.id } })).toBe(0);
    expect(await db.syncRun.count({ where: { accountId: connected.id, trigger: "scheduled" } })).toBe(1);
    // The same period: nothing is due any more.
    expect(await tick()).toEqual([]);
  });

  it("skips an account that is not due yet", async () => {
    await makeConnectedAccount({ nextSyncAt: new Date(Date.now() + 10 * 60_000) });
    expect(await tick()).toEqual([]);
  });
});

describe("two instances (AC-4.5)", () => {
  it("ticking together start each due account once, in 50 repetitions", async () => {
    const accounts = await Promise.all([makeConnectedAccount(), makeConnectedAccount({ persona: "other" }), makeConnectedAccount({ platformAccountId: "ig-third" })]);
    for (let rep = 1; rep <= 50; rep += 1) {
      await db.socialAccount.updateMany({ data: { nextSyncAt: new Date(Date.now() - 1000), leaseRunId: null, leaseUntil: null } });
      const [a, b] = await Promise.all([tick({ execute: instantRun }), tick({ execute: instantRun, database: second })]);
      const all = [...a, ...b];
      await Promise.all(all.map((s) => s.finished));
      expect(all.map((s) => s.claim.accountId).sort()).toEqual(accounts.map((x) => x.id).sort());
      expect(await db.syncRun.count()).toBe(rep * accounts.length);
    }
  });
});

describe("concurrency (AC-4.11)", () => {
  it("claims no more accounts than there are free slots, and starts the rest on a later tick", async () => {
    const total = MAX_CONCURRENT_RUNS + 2;
    for (let i = 0; i < total; i += 1) await makeConnectedAccount({ platformAccountId: `ig-${i}` });
    const gate = createGate();
    const held = async (claim: { accountId: string; runId: string }) => {
      await gate.hit();
      return instantRun(claim);
    };
    const first = await tick({ execute: held });
    expect(first).toHaveLength(MAX_CONCURRENT_RUNS);
    expect(activeRuns()).toBe(MAX_CONCURRENT_RUNS);
    expect(await tick({ execute: held })).toEqual([]); // full: nothing is claimed, so no claimed run waits for a slot
    expect(await db.syncRun.count()).toBe(MAX_CONCURRENT_RUNS);
    gate.release();
    await Promise.all(first.map((s) => s.finished));
    expect(activeRuns()).toBe(0);
    const rest = await tick({ execute: instantRun });
    expect(rest).toHaveLength(total - MAX_CONCURRENT_RUNS);
    await Promise.all(rest.map((s) => s.finished));
  });

  it("gives a run that throws its own error boundary: the other run is unaffected and the thrower is reported failed", async () => {
    await makeConnectedAccount();
    await makeConnectedAccount({ persona: "other" });
    let first = true;
    const started = await tick({
      execute: async (claim) => {
        if (first) {
          first = false;
          throw new Error("boom");
        }
        return instantRun(claim);
      },
    });
    const results = await Promise.all(started.map((s) => s.finished));
    expect(results.map((r) => r.outcome).sort()).toEqual(["failed", "ok"]);
    expect(activeRuns()).toBe(0);
  });
});

describe("startSyncScheduler", () => {
  it("does nothing under NODE_ENV=test: a due account stays unclaimed", async () => {
    await makeConnectedAccount();
    startSyncScheduler(10);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await db.syncRun.count()).toBe(0);
  });
});
