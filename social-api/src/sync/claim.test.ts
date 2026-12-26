/**
 * The claim (specs/20261222-postforge plan § The sync runner, The claim; AC-4.1, AC-4.5, AC-4.10): one statement decides who runs an
 * account, proved with two real Prisma clients firing together.
 */
import { beforeEach, describe, expect, it } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { db, makeAccount, resetWorld } from "../../test-support/world";
import { makeConnectedAccount } from "../../test-support/syncWorld";
import { claimManual, claimScheduled } from "./claim";

beforeEach(resetWorld);

const second = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env["DATABASE_URL"] }) });
const VERSIONS = [1];
const MINUTE = 60_000;

describe("claimScheduled", () => {
  it("claims a due connected account once: a run row, a lease, and the next sync an hour on (AC-4.1, AC-4.5)", async () => {
    const account = await makeConnectedAccount();
    const claim = await claimScheduled(account.id, VERSIONS);
    expect(claim).not.toBeNull();
    const run = await db.syncRun.findUniqueOrThrow({ where: { id: claim!.runId } });
    expect(run).toMatchObject({ accountId: account.id, trigger: "scheduled", requestedBy: null, endedAt: null, outcome: null });
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(row.leaseRunId).toBe(claim!.runId);
    expect(row.leaseUntil!.getTime() - run.startedAt.getTime()).toBe(30 * MINUTE);
    expect(row.nextSyncAt.getTime() - run.startedAt.getTime()).toBe(60 * MINUTE);
    expect(await claimScheduled(account.id, VERSIONS)).toBeNull();
  });

  it("claims nothing for an account that is not due, has no credential, an expired one or a key version this process lacks", async () => {
    const later = await makeConnectedAccount({ platformAccountId: "ig-1", nextSyncAt: new Date(Date.now() + 5 * MINUTE) });
    const bare = await makeAccount();
    const expired = await makeConnectedAccount({ platformAccountId: "ig-2", expiresAt: new Date(Date.now() - 1000) });
    const unreadable = await makeConnectedAccount({ platformAccountId: "ig-3" });
    expect(await claimScheduled(later.id, VERSIONS)).toBeNull();
    expect(await claimScheduled(bare.id, VERSIONS)).toBeNull();
    expect(await claimScheduled(expired.id, VERSIONS)).toBeNull();
    expect(await claimScheduled(unreadable.id, [2])).toBeNull();
    expect(await claimScheduled(unreadable.id, [])).toBeNull();
    expect(await db.syncRun.count()).toBe(0);
  });

  it("does not claim while another run's lease is live, and claims over a lapsed lease (AC-4.10)", async () => {
    const account = await makeConnectedAccount();
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: "other", leaseUntil: new Date(Date.now() + 5 * MINUTE) } });
    expect(await claimScheduled(account.id, VERSIONS)).toBeNull();
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(Date.now() - 1000) } });
    const claim = await claimScheduled(account.id, VERSIONS);
    expect(claim).not.toBeNull();
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).leaseRunId).toBe(claim!.runId);
  });

  it("two app instances firing together: exactly one run per due account per period, 50 repetitions (AC-4.5)", async () => {
    const accounts = await Promise.all([makeConnectedAccount(), makeConnectedAccount({ persona: "other" }), makeConnectedAccount({ platformAccountId: "ig-third" })]);
    for (let rep = 1; rep <= 50; rep += 1) {
      await db.socialAccount.updateMany({ data: { nextSyncAt: new Date(Date.now() - 1000), leaseRunId: null, leaseUntil: null } });
      const attempts = accounts.flatMap((a) => [claimScheduled(a.id, VERSIONS, db), claimScheduled(a.id, VERSIONS, second), claimScheduled(a.id, VERSIONS, second), claimScheduled(a.id, VERSIONS, db)]);
      const results = await Promise.all(attempts);
      for (const account of accounts) {
        const mine = results.filter((r) => r !== null && r.accountId === account.id);
        expect(mine.length).toBe(1);
      }
      expect(await db.syncRun.count()).toBe(rep * accounts.length);
    }
  });
});

describe("claimManual", () => {
  it("claims without moving nextSyncAt, with requestedBy, and refuses a second one within 5 minutes (AC-4.12, AC-4.13)", async () => {
    const account = await makeConnectedAccount({ nextSyncAt: new Date(Date.now() + 40 * MINUTE) });
    const before = (await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).nextSyncAt;
    const claim = await claimManual(account.id, VERSIONS, "user-alice");
    expect(claim).not.toBeNull();
    expect(await db.syncRun.findUniqueOrThrow({ where: { id: claim!.runId } })).toMatchObject({ trigger: "manual", requestedBy: "user-alice" });
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).nextSyncAt).toEqual(before);
    // The lease is released (the run ended) but the run started less than 5 minutes ago.
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: null, leaseUntil: null } });
    expect(await claimManual(account.id, VERSIONS, "user-alice")).toBeNull();
    await db.syncRun.updateMany({ data: { startedAt: new Date(Date.now() - 6 * MINUTE) } });
    expect(await claimManual(account.id, VERSIONS, "user-alice")).not.toBeNull();
  });

  // AC-4.12 boundary, in literal minutes (not the constant), measured on the database's own clock: a margin of 2 s each side.
  it("the 5-minute gap: a run started 4 min 58 s ago refuses, one started 5 min 2 s ago does not (kills a gap of 4 or 6 minutes)", async () => {
    const account = await makeConnectedAccount();
    await db.syncRun.create({ data: { id: "run-boundary", accountId: account.id, trigger: "scheduled", startedAt: new Date(Date.now() - (5 * MINUTE - 2_000)) } });
    expect(await claimManual(account.id, VERSIONS, "u")).toBeNull();
    await db.syncRun.updateMany({ where: { accountId: account.id }, data: { startedAt: new Date(Date.now() - (5 * MINUTE + 2_000)) } });
    const claim = await claimManual(account.id, VERSIONS, "u");
    expect(claim).not.toBeNull();
    expect(await db.syncRun.count({ where: { accountId: account.id } })).toBe(2);
  });

  it("refuses while a lease is live, and never claims a disconnected account", async () => {
    const live = await makeConnectedAccount();
    await db.socialAccount.update({ where: { id: live.id }, data: { leaseRunId: "r", leaseUntil: new Date(Date.now() + MINUTE) } });
    expect(await claimManual(live.id, VERSIONS, "u")).toBeNull();
    const bare = await makeAccount();
    expect(await claimManual(bare.id, VERSIONS, "u")).toBeNull();
  });

  it("one scheduled and one manual claim together: one run", async () => {
    const account = await makeConnectedAccount();
    const [a, b] = await Promise.all([claimScheduled(account.id, VERSIONS, db), claimManual(account.id, VERSIONS, "u", second)]);
    expect([a, b].filter((r) => r !== null).length).toBe(1);
  });
});
