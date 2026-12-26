/**
 * The fence and the run's lease (specs/20261222-postforge plan § The fence, Running and interrupted; AC-2.15, AC-4.5, AC-4.10, R-B2): a
 * run that no longer holds the account's live lease writes no data, makes no further call, ends `lease_lost`, and reads `interrupted`,
 * never `running`. A credential recreated after a disconnect restarts at generation 1, so the fence is the lease, never the generation.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { createInstagramClient, type InstagramClient } from "../instagram/client";
import { fakeEndpoints } from "../instagram/request";
import { runOutcome } from "../accounts/runView";
import { hashTables, type TableName } from "../accounts/testRowHash";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { FAKE_ACCOUNTS, startFakeInstagram } from "../../test-support/fakeInstagram";
import { PERSONAS, call, db, dueAt, env, resetWorld } from "../../test-support/world";
import { DAY, createGate, makeConnectedAccount } from "../../test-support/syncWorld";
import { claimScheduled } from "./claim";
import { assertLease, withFence } from "./fence";
import { LeaseLost } from "./runErrors";
import { executeRun, finishRun } from "./run";

const auth = startFakeAuth();
const fake = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = fake.url;
afterAll(() => {
  auth.stop();
  fake.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
});
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  fake.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
});

const welldsagl = FAKE_ACCOUNTS.welldsagl;
const VERSIONS = [1];
/** Every table a run writes: media, both snapshot tables, the remembered refusals, and the credential. */
const WRITTEN: readonly TableName[] = ["media", "media_snapshot", "account_snapshot", "refused_metric", "social_credential"];

type Hook = () => Promise<void>;
/** A client that holds the run just after a chosen call has been answered, before anything is written, until the test lets it go. */
function held(signal: AbortSignal, hooks: { afterInsights?: Hook; afterRefresh?: Hook; afterStories?: Hook }): InstagramClient {
  const client = createInstagramClient({ endpoints: fakeEndpoints(fake.url), signal });
  return {
    ...client,
    async insights(token, mediaId, metrics) {
      const answer = await client.insights(token, mediaId, metrics);
      await hooks.afterInsights?.();
      return answer;
    },
    async listStories(token) {
      const stories = await client.listStories(token);
      await hooks.afterStories?.();
      return stories;
    },
    async refreshToken(token) {
      const grant = await client.refreshToken(token);
      await hooks.afterRefresh?.();
      return grant;
    },
  };
}

const disconnect = async (accountId: string) => {
  const version = (await db.socialAccount.findUniqueOrThrow({ where: { id: accountId } })).version;
  const res = await call("POST", `/v1/accounts/${accountId}/disconnect`, { headers: { "If-Match": `"${version}"` } });
  expect(res.status).toBe(200);
  return res;
};

/** The Reconnect of the same Instagram account, through the real routes and the fake. */
async function reconnect(accountId: string) {
  const started = await call("POST", "/v1/connections", { body: { platform: "instagram", accountId } });
  expect(started.status).toBe(201);
  const state = new URL(started.json.authorizeUrl).searchParams.get("state")!;
  const done = await call("POST", "/v1/connections/complete", { body: { state, code: fake.issueCode("welldsagl") } });
  expect(done.status).toBe(200);
}

/** How many runs of the account read `running` right now: never more than one (R-B2). */
async function runningCount(accountId: string): Promise<number> {
  const lease = await db.socialAccount.findUniqueOrThrow({ where: { id: accountId }, select: { leaseRunId: true, leaseUntil: true } });
  const runs = await db.syncRun.findMany({ where: { accountId } });
  return runs.filter((r) => runOutcome(r, lease, new Date()) === "running").length;
}

describe("a disconnect during a run (AC-2.15)", () => {
  it("refuses the run's next data write, reads interrupted in between, ends lease_lost, and wrote nothing after it", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterInsights: () => gate.hit() }) });
    await gate.reached;

    const openRun = async () => runOutcome(await db.syncRun.findUniqueOrThrow({ where: { id: claim.runId } }), await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } }), new Date());
    expect(await openRun()).toBe("running");
    const answer = await disconnect(account.id);
    expect(answer.json.sync.runningRunId).toBeNull();
    expect(await openRun()).toBe("interrupted"); // never `running` once the lease is gone, while the run is still held
    const before = await hashTables(WRITTEN);
    const insightsBefore = fake.callsTo("insights").length;

    gate.release();
    const result = await running;
    expect(result).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(await hashTables(WRITTEN)).toEqual(before);
    expect(fake.callsTo("insights").length).toBe(insightsBefore); // nothing was written, and no further call was made
    const run = await db.syncRun.findUniqueOrThrow({ where: { id: claim.runId } });
    expect(run).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(run.endedAt).not.toBeNull();
    // The run's own fate is not the account's last error, and the disconnect's code stands.
    expect(await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ lastErrorCode: null, disconnectCode: "disconnected_by_user", leaseRunId: null });
  });

  it("makes no Instagram call after the lease is gone, even before the next write", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterInsights: () => gate.hit() }) });
    await gate.reached;
    await disconnect(account.id);
    gate.release();
    await running;
    // One insights call was in flight at the disconnect; the guard before the next media stopped the run before any other.
    expect(fake.callsTo("insights")).toHaveLength(1);
  });

  it("makes no insights call at all when the lease is gone before the first media (held after the listings)", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterStories: () => gate.hit() }) });
    await gate.reached;
    await disconnect(account.id);
    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(fake.callsTo("insights")).toHaveLength(0);
    expect(await db.media.count()).toBe(0);
  });

  it("a Reconnect while the old run is still held starts a new run, and the old one still ends lease_lost; never two running", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    const first = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: first.runId, makeClient: (s) => held(s, { afterInsights: () => gate.hit() }) });
    await gate.reached;
    expect(await runningCount(account.id)).toBe(1);

    await disconnect(account.id);
    expect(await runningCount(account.id)).toBe(0);
    await reconnect(account.id);
    expect(await runningCount(account.id)).toBe(0);
    const credentialAfterReconnect = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    expect(credentialAfterReconnect.generation).toBe(1); // restarted: the fence cannot rest on it
    // A Reconnect schedules the account for "now" by the PROCESS clock (completeConnection), which the database's `now()` may still read as
    // a few milliseconds ahead; this test is about the fence, not about that instant, so it makes the account due by a clear margin.
    await db.socialAccount.update({ where: { id: account.id }, data: { nextSyncAt: dueAt() } });

    const second = (await claimScheduled(account.id, VERSIONS))!;
    expect(second).not.toBeNull();
    expect(await runningCount(account.id)).toBe(1);
    const mid = await hashTables(WRITTEN);

    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(await runningCount(account.id)).toBe(1); // the old run's end did not free the new run's lease
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).leaseRunId).toBe(second.runId);
    expect(await hashTables(WRITTEN)).toEqual(mid);

    expect((await executeRun({ accountId: account.id, runId: second.runId })).outcome).toBe("ok");
    expect(await runningCount(account.id)).toBe(0);
  });

  it("does not let an in-flight refresh overwrite the credential a reconnect created (generation 1 again)", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterRefresh: () => gate.hit() }) });
    await gate.reached; // the refresh has been answered and not yet written
    await disconnect(account.id);
    await reconnect(account.id);
    const created = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });

    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } })).toEqual(created);
  });
});

describe("the credential compare-and-set (AC-2.13)", () => {
  it("fails credential_replaced, writing nothing, when a reconnect replaced the credential while the run still holds its lease", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterRefresh: () => gate.hit() }) });
    await gate.reached;
    await reconnect(account.id); // a Reconnect of a connected account: no disconnect, the lease stays
    const created = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "credential_replaced" });
    expect(await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } })).toEqual(created);
    expect(await db.accountSnapshot.count()).toBe(0);
  });

  it("compares the credential's identity beyond its generation: a replacement with the same generation is still a replacement", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY), generation: 1 });
    const gate = createGate();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: claim.runId, makeClient: (s) => held(s, { afterRefresh: () => gate.hit() }) });
    await gate.reached;
    await db.socialCredential.update({ where: { accountId: account.id }, data: { obtainedAt: new Date(Date.now() + 1000), generation: 1 } });
    const created = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "credential_replaced" });
    expect(await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } })).toEqual(created);
  });

  it("does not disconnect an account whose credential was replaced after Instagram refused the old token", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    fake.setFailure("me", "code190");
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const client = createInstagramClient({ endpoints: fakeEndpoints(fake.url) });
    const running = executeRun({
      accountId: account.id,
      runId: claim.runId,
      makeClient: () => ({
        ...client,
        async account(token) {
          try {
            return await client.account(token);
          } finally {
            await gate.hit();
          }
        },
      }),
    });
    await gate.reached;
    await db.socialCredential.update({ where: { accountId: account.id }, data: { obtainedAt: new Date(Date.now() + 1000) } });
    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "credential_replaced" });
    expect(await db.socialCredential.count()).toBe(1);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).disconnectCode).toBeNull();
  });
});

describe("a lease another run took (AC-4.5, R-B2)", () => {
  it("writes no data and ends lease_lost, never leaving two runs running at a sampled read, and does not free the other run's lease", async () => {
    const account = await makeConnectedAccount();
    const gate = createGate();
    const first = (await claimScheduled(account.id, VERSIONS))!;
    const running = executeRun({ accountId: account.id, runId: first.runId, makeClient: (s) => held(s, { afterInsights: () => gate.hit() }) });
    await gate.reached;
    expect(await runningCount(account.id)).toBe(1);

    // The first run's instance pauses: its lease lapses and a second claim takes the account.
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(Date.now() - 1000), nextSyncAt: new Date(Date.now() - 1000) } });
    expect(await runningCount(account.id)).toBe(0);
    const second = (await claimScheduled(account.id, VERSIONS))!;
    expect(second).not.toBeNull();
    expect(await runningCount(account.id)).toBe(1);
    const before = await hashTables(WRITTEN);

    gate.release();
    expect(await running).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(await hashTables(WRITTEN)).toEqual(before);
    expect(await runningCount(account.id)).toBe(1);
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(row.leaseRunId).toBe(second.runId);
    expect((await db.syncRun.findUniqueOrThrow({ where: { id: first.runId } })).endedAt).not.toBeNull();
    expect((await db.syncRun.findUniqueOrThrow({ where: { id: second.runId } })).endedAt).toBeNull();
  });
});

describe("withFence (AC-4.5, R-B2)", () => {
  it("runs the write for the run holding the live lease, and for no other: a lapsed lease, another run's and a cleared one write nothing", async () => {
    const account = await makeConnectedAccount();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    const wrote: string[] = [];
    const write = (what: string) => async () => {
      wrote.push(what);
      return what;
    };
    expect(await withFence(account.id, claim.runId, write("live"))).toBe("live");

    await expect(withFence(account.id, "someone-else", write("other run"))).rejects.toBeInstanceOf(LeaseLost);
    // Lapsed but not taken by anyone: the lease is still this run's id, and still refuses it.
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(Date.now() - 1000) } });
    await expect(withFence(account.id, claim.runId, write("lapsed"))).rejects.toBeInstanceOf(LeaseLost);
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: null, leaseRunId: null } });
    await expect(withFence(account.id, claim.runId, write("cleared"))).rejects.toBeInstanceOf(LeaseLost);
    expect(wrote).toEqual(["live"]);
  });

  it("holds the account row against a change of the lease for the length of the write (FOR SHARE), so a disconnect cannot slip in between the check and the write", async () => {
    const account = await makeConnectedAccount();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    let cleared = false;
    let clearing: Promise<unknown> = Promise.resolve();
    await withFence(account.id, claim.runId, async () => {
      // Another connection tries to clear the lease while the fenced write is open: it must wait for it.
      clearing = db.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = ${account.id}`.then(() => {
        cleared = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(cleared).toBe(false);
    });
    await clearing;
    expect(cleared).toBe(true);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).leaseRunId).toBeNull();
  });
});

describe("assertLease", () => {
  it("passes for the run holding the live lease and refuses a lapsed one, another run's and a cleared one", async () => {
    const account = await makeConnectedAccount();
    const claim = (await claimScheduled(account.id, VERSIONS))!;
    await assertLease(account.id, claim.runId);
    await expect(assertLease(account.id, "someone-else")).rejects.toBeInstanceOf(LeaseLost);
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(Date.now() - 1000) } });
    await expect(assertLease(account.id, claim.runId)).rejects.toBeInstanceOf(LeaseLost);
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: null, leaseRunId: null } });
    await expect(assertLease(account.id, claim.runId)).rejects.toBeInstanceOf(LeaseLost);
  });
});

describe("the end of a run (R-B2)", () => {
  const stats = { mediaSeen: 0, storiesSeen: 0, snapshotsWritten: 0, mediaSkipped: 0, thumbnailsStored: 0 };

  it.each([
    ["ok", null],
    ["failed", "instagram_unavailable"],
    ["failed", "lease_lost"],
  ] as const)("ends only its own run and frees only a lease still its own (%s %s)", async (outcome, errorCode) => {
    const account = await makeConnectedAccount();
    const first = (await claimScheduled(account.id, VERSIONS))!;
    // Another run took the account.
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: "run-two", leaseUntil: new Date(Date.now() + 600_000), lastErrorCode: "refresh_failed" } });
    await finishRun({ accountId: account.id, runId: first.runId, outcome, errorCode, warningCode: null, errorMessage: null, stats });
    expect(await db.syncRun.findUniqueOrThrow({ where: { id: first.runId } })).toMatchObject({ outcome, errorCode });
    expect(await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ leaseRunId: "run-two", lastErrorCode: "refresh_failed" });
  });

  it("ends a run once: a second end changes nothing", async () => {
    const account = await makeConnectedAccount();
    const first = (await claimScheduled(account.id, VERSIONS))!;
    await finishRun({ accountId: account.id, runId: first.runId, outcome: "ok", errorCode: null, warningCode: null, errorMessage: null, stats });
    const ended = await db.syncRun.findUniqueOrThrow({ where: { id: first.runId } });
    await finishRun({ accountId: account.id, runId: first.runId, outcome: "failed", errorCode: "internal", warningCode: null, errorMessage: "x", stats });
    expect(await db.syncRun.findUniqueOrThrow({ where: { id: first.runId } })).toEqual(ended);
  });
});

describe("an old run (AC-4.10)", () => {
  it("reads interrupted at 31 minutes and does not stop a new claim; at 29 minutes it reads running and a manual claim is refused", async () => {
    const account = await makeConnectedAccount();
    const first = (await claimScheduled(account.id, VERSIONS))!;
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    // 29 minutes ago: the lease the claim took is still live.
    await db.syncRun.update({ where: { id: first.runId }, data: { startedAt: at(29) } });
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(Date.now() + 60_000), nextSyncAt: at(1) } });
    expect(await runningCount(account.id)).toBe(1);
    expect(await claimScheduled(account.id, VERSIONS)).toBeNull();
    // 31 minutes ago: the lease lapsed with the process.
    await db.syncRun.update({ where: { id: first.runId }, data: { startedAt: at(31) } });
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: at(1) } });
    expect(await runningCount(account.id)).toBe(0);
    expect(await claimScheduled(account.id, VERSIONS)).not.toBeNull();
  });
});

void welldsagl;
