/**
 * Runs and manual sync (specs/20261222-postforge T9; AC-4.6, AC-4.12, AC-4.13, AC-4.14, AC-7.10) over the assembled app, the real
 * database and the fake `auth`. The run itself is replaced by a recording starter: what a run does is T8's; what the route claims,
 * refuses and answers is here.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, makeAccount, resetWorld } from "../../test-support/world";
import { putCredential } from "../../test-support/syncWorld";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import type { Claim } from "../sync/claim";
import { setRunStarter } from "./runStarter";

const auth = startFakeAuth();
afterAll(() => auth.stop());

const started: Claim[] = [];
let restore: () => void = () => {};
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
  auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
  started.length = 0;
  restore = setRunStarter((claim) => void started.push(claim));
});
afterEach(() => restore());

const MIN = 60_000;
let runCounter = 0;

async function connected() {
  const account = await makeAccount();
  await putCredential(account.id, "IGAA-test-token");
  return account;
}

const makeRun = (accountId: string, options: { startedAt?: Date; ended?: "ok" | "failed"; trigger?: string; errorCode?: string } = {}) =>
  db.syncRun.create({
    data: {
      id: `run-${++runCounter}`,
      accountId,
      trigger: options.trigger ?? "scheduled",
      requestedBy: "user-secret-requester",
      startedAt: options.startedAt ?? new Date(Date.now() - 30 * MIN),
      ...(options.ended
        ? { endedAt: new Date(), outcome: options.ended, mediaSeen: 4, snapshotsWritten: 3, errorMessage: "internal text that is never returned", ...(options.errorCode ? { errorCode: options.errorCode } : {}) }
        : {}),
    },
  });

const hold = (accountId: string, runId: string, ms = 10 * MIN) =>
  db.socialAccount.update({ where: { id: accountId }, data: { leaseRunId: runId, leaseUntil: new Date(Date.now() + ms) } });

describe("POST /v1/accounts/{id}/sync (AC-4.12)", () => {
  it("claims the account and answers 202 with a manual run in progress, and starts it", async () => {
    const account = await connected();
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect(res.status).toBe(202);
    expect(res.json.run).toMatchObject({ accountId: account.id, trigger: "manual", outcome: "running", endedAt: null, errorCode: null });
    expect(Object.keys(res.json)).toEqual(["run"]);
    expect(Object.keys(res.json.run)).toHaveLength(13);
    expect(started).toEqual([{ runId: res.json.run.id, accountId: account.id, trigger: "manual" }]);
  });

  it("records who asked on the run, and never shows it (AC-4.12, AC-4.6)", async () => {
    const account = await connected();
    const res = await call("POST", `/v1/accounts/${account.id}/sync`, { as: "bob" });
    const row = await db.syncRun.findUniqueOrThrow({ where: { id: res.json.run.id } });
    expect([row.trigger, row.requestedBy]).toEqual(["manual", PERSONAS.bob.sub]);
    expect(res.text).not.toContain(PERSONAS.bob.sub);
    expect(res.text).not.toMatch(/requestedBy|errorMessage/);
  });

  it("needs social:access only, not account:manage (the plan's table has no M on it)", async () => {
    const account = await connected();
    expect((await call("POST", `/v1/accounts/${account.id}/sync`, { as: "alice" })).status).toBe(202);
  });

  it("takes the lease for the run: the account's sync shows it, and the next read agrees (AC-7.10)", async () => {
    const account = await connected();
    const run = (await call("POST", `/v1/accounts/${account.id}/sync`)).json.run;
    const view = (await call("GET", `/v1/accounts/${account.id}`)).json;
    expect(view.sync.runningRunId).toBe(run.id);
    expect(view.lastRun).toMatchObject({ id: run.id, outcome: "running", trigger: "manual" });
    expect(view.sync.nextManualAt).toBe(new Date(Date.parse(run.startedAt) + 5 * MIN).toISOString());
  });

  it("does not move the account's schedule", async () => {
    const account = await connected();
    const before = (await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).nextSyncAt;
    await call("POST", `/v1/accounts/${account.id}/sync`);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).nextSyncAt).toEqual(before);
  });

  it("starts when the last run began more than five minutes ago", async () => {
    const account = await connected();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 6 * MIN), ended: "ok" });
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).status).toBe(202);
  });

  it("an unknown account is 404 account_not_found, and nothing starts", async () => {
    const res = await call("POST", "/v1/accounts/nope/sync");
    expect([res.status, res.json.code]).toEqual([404, "account_not_found"]);
    expect(started).toEqual([]);
  });

  it("two requests at once start exactly one run (the claim is one statement)", async () => {
    const account = await connected();
    const results = await Promise.all([call("POST", `/v1/accounts/${account.id}/sync`), call("POST", `/v1/accounts/${account.id}/sync`, { as: "bob" })]);
    expect(results.map((r) => r.status).sort()).toHaveLength(2);
    expect(results.filter((r) => r.status === 202)).toHaveLength(1);
    const refused = results.find((r) => r.status !== 202)!;
    expect([409, 429]).toContain(refused.status);
    expect(["sync_in_progress", "sync_throttled"]).toContain(refused.json.code);
    expect(await db.syncRun.count({ where: { accountId: account.id } })).toBe(1);
    expect(started).toHaveLength(1);
  });
});

describe("refusals (AC-4.13)", () => {
  const noNewRun = async (accountId: string, before: number) => {
    expect(await db.syncRun.count({ where: { accountId } })).toBe(before);
    expect(started).toEqual([]);
  };

  it("a run in progress: 409 sync_in_progress naming the live lease's run, and no second run", async () => {
    const account = await connected();
    const running = await makeRun(account.id, { startedAt: new Date(Date.now() - 20 * MIN) });
    await hold(account.id, running.id);
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect([res.status, res.json.code, res.json.runId]).toEqual([409, "sync_in_progress", running.id]);
    await noNewRun(account.id, 1);
  });

  it("the run named is the one `sync.runningRunId` shows", async () => {
    const account = await connected();
    const running = await makeRun(account.id, { startedAt: new Date(Date.now() - 20 * MIN) });
    await hold(account.id, running.id);
    const refused = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect(refused.json.runId).toBe((await call("GET", `/v1/accounts/${account.id}`)).json.sync.runningRunId);
  });

  it("in progress wins over throttled when both hold", async () => {
    const account = await connected();
    const running = await makeRun(account.id, { startedAt: new Date(Date.now() - 1 * MIN) });
    await hold(account.id, running.id);
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).json.code).toBe("sync_in_progress");
  });

  it("an open run whose lease lapsed does not block: a new one starts (AC-4.10)", async () => {
    const account = await connected();
    const dead = await makeRun(account.id, { startedAt: new Date(Date.now() - 40 * MIN) });
    await hold(account.id, dead.id, -10 * MIN);
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect(res.status).toBe(202);
    expect(res.json.run.id).not.toBe(dead.id);
  });

  it("a run started less than five minutes ago: 429 sync_throttled with Retry-After and nextPossibleAt", async () => {
    const account = await connected();
    const startedAt = new Date(Date.now() - 1 * MIN);
    await makeRun(account.id, { startedAt, ended: "ok" });
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect([res.status, res.json.code]).toEqual([429, "sync_throttled"]);
    expect(res.json.nextPossibleAt).toBe(new Date(startedAt.getTime() + 5 * MIN).toISOString());
    const retryAfter = Number(res.headers.get("Retry-After"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(238);
    // 240 s minus the elapsed moment, rounded up; the database's clock may trail this process's by a few ms (a 241 is that).
    expect(retryAfter).toBeLessThanOrEqual(241);
    await noNewRun(account.id, 1);
  });

  // AC-4.12 boundary through the route, literal minutes, 2 s margin each side of the database's clock.
  it("the 5-minute gap at the route: 4 min 58 s ago is 429 with nextPossibleAt at start + 5 min, 5 min 2 s ago starts a run", async () => {
    const account = await connected();
    const startedAt = new Date(Date.now() - (5 * MIN - 2_000));
    await makeRun(account.id, { startedAt, ended: "ok" });
    const refused = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect([refused.status, refused.json.code]).toEqual([429, "sync_throttled"]);
    expect(refused.json.nextPossibleAt).toBe(new Date(startedAt.getTime() + 300_000).toISOString());
    await noNewRun(account.id, 1);
    await db.syncRun.updateMany({ where: { accountId: account.id }, data: { startedAt: new Date(Date.now() - (5 * MIN + 2_000)) } });
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).status).toBe(202);
  });

  it("any trigger throttles: a scheduled run just now refuses a manual one", async () => {
    const account = await connected();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 2 * MIN), ended: "failed", errorCode: "rate_limited", trigger: "scheduled" });
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).status).toBe(429);
  });

  it("a failed manual run still throttles the next one (the gap is from the start)", async () => {
    const account = await connected();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 2 * MIN), ended: "failed", errorCode: "internal", trigger: "manual" });
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).status).toBe(429);
  });

  it("the throttle of another account does not apply", async () => {
    const one = await connected();
    const two = await connected();
    await makeRun(one.id, { startedAt: new Date(Date.now() - 1 * MIN), ended: "ok" });
    expect((await call("POST", `/v1/accounts/${two.id}/sync`)).status).toBe(202);
  });

  it("a disconnected account: 409 account_disconnected, no run recorded, in progress or throttled alike", async () => {
    const account = await makeAccount();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 1 * MIN), ended: "ok" });
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect([res.status, res.json.code]).toEqual([409, "account_disconnected"]);
    await noNewRun(account.id, 1);
  });

  it("an expired token, and one under a key this process cannot read, are disconnected too (AC-3.5)", async () => {
    const expired = await connected();
    await db.socialCredential.update({ where: { accountId: expired.id }, data: { expiresAt: new Date(Date.now() - MIN) } });
    const foreign = await connected();
    await db.socialCredential.update({ where: { accountId: foreign.id }, data: { keyVersion: 999 } });
    for (const account of [expired, foreign]) {
      const res = await call("POST", `/v1/accounts/${account.id}/sync`);
      expect([res.status, res.json.code]).toEqual([409, "account_disconnected"]);
    }
    await noNewRun(expired.id, 0);
  });

  it("an account disconnected through the API cannot be synced, and its answer shows no run in progress (AC-2.15)", async () => {
    const account = await connected();
    const run = (await call("POST", `/v1/accounts/${account.id}/sync`)).json.run;
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.sync.runningRunId).toBe(run.id);
    const version = (await call("GET", `/v1/accounts/${account.id}`)).json.version;
    const gone = await call("POST", `/v1/accounts/${account.id}/disconnect`, { as: "bob", headers: { "If-Match": `"${version}"` } });
    expect(gone.json.sync.runningRunId).toBeNull();
    expect((await call("POST", `/v1/accounts/${account.id}/sync`)).json.code).toBe("account_disconnected");
  });

  it("refusals are Problems with a code, and never cached", async () => {
    const account = await makeAccount();
    const res = await call("POST", `/v1/accounts/${account.id}/sync`);
    expect(res.headers.get("content-type")).toContain("json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json.type).toBeString();
  });
});

describe("sync.runningRunId follows the live lease (AC-7.10)", () => {
  it("is the lease's run while it is live, and null once it lapses", async () => {
    const account = await connected();
    const run = await makeRun(account.id, { startedAt: new Date(Date.now() - 20 * MIN) });
    await hold(account.id, run.id);
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.sync.runningRunId).toBe(run.id);
    await hold(account.id, run.id, -1000);
    const view = (await call("GET", `/v1/accounts/${account.id}`)).json;
    expect(view.sync.runningRunId).toBeNull();
    expect(view.lastRun.outcome).toBe("interrupted");
  });
});

describe("GET /v1/accounts/{id}/runs (AC-4.14)", () => {
  it("lists the 20 most recent of 25, newest first", async () => {
    const account = await connected();
    for (let i = 0; i < 25; i++) await makeRun(account.id, { startedAt: new Date(Date.now() - (100 - i) * MIN), ended: "ok" });
    const res = await call("GET", `/v1/accounts/${account.id}/runs`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.json)).toEqual(["runs"]);
    const times = (res.json.runs as Array<{ startedAt: string }>).map((r) => Date.parse(r.startedAt));
    expect(times).toHaveLength(20);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const all = (await db.syncRun.findMany({ where: { accountId: account.id }, orderBy: { startedAt: "desc" } })).map((r) => r.id);
    expect((res.json.runs as Array<{ id: string }>).map((r) => r.id)).toEqual(all.slice(0, 20));
  });

  it("breaks a tie of start times by id, the same on every read", async () => {
    const account = await connected();
    const at = new Date(Date.now() - 30 * MIN);
    const a = await db.syncRun.create({ data: { id: "tie-a", accountId: account.id, trigger: "scheduled", startedAt: at } });
    const b = await db.syncRun.create({ data: { id: "tie-b", accountId: account.id, trigger: "scheduled", startedAt: at } });
    const ids = async () => ((await call("GET", `/v1/accounts/${account.id}/runs`)).json.runs as Array<{ id: string }>).map((r) => r.id);
    expect(await ids()).toEqual([b.id, a.id]);
    expect(await ids()).toEqual([b.id, a.id]);
  });

  it("limit narrows it, 1 to 20", async () => {
    const account = await connected();
    for (let i = 0; i < 5; i++) await makeRun(account.id, { startedAt: new Date(Date.now() - (50 - i) * MIN), ended: "ok" });
    expect((await call("GET", `/v1/accounts/${account.id}/runs?limit=3`)).json.runs).toHaveLength(3);
    expect((await call("GET", `/v1/accounts/${account.id}/runs?limit=1`)).json.runs).toHaveLength(1);
    expect((await call("GET", `/v1/accounts/${account.id}/runs?limit=20`)).json.runs).toHaveLength(5);
  });

  it("refuses a limit outside 1..20, a non-canonical one, and a repeated one: 400 invalid_request", async () => {
    const account = await connected();
    for (const q of ["limit=0", "limit=21", "limit=-1", "limit=abc", "limit=03", "limit=2.0", "limit=", "limit=1&limit=2"]) {
      const res = await call("GET", `/v1/accounts/${account.id}/runs?${q}`);
      expect([q, res.status, res.json.code]).toEqual([q, 400, "invalid_request"]);
    }
  });

  it("shows no errorMessage and no requestedBy, and derives each outcome from the live lease", async () => {
    const account = await connected();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 90 * MIN), ended: "failed", errorCode: "lease_lost", trigger: "manual" });
    await makeRun(account.id, { startedAt: new Date(Date.now() - 60 * MIN) }); // open, no lease: interrupted
    const live = await makeRun(account.id, { startedAt: new Date(Date.now() - 10 * MIN) });
    await hold(account.id, live.id);
    const res = await call("GET", `/v1/accounts/${account.id}/runs`);
    expect(res.json.runs.map((r: { outcome: string }) => r.outcome)).toEqual(["running", "interrupted", "failed"]);
    expect(res.json.runs[2].errorCode).toBe("lease_lost");
    expect(res.text).not.toMatch(/errorMessage|requestedBy|user-secret-requester|internal text/);
    for (const run of res.json.runs) expect(Object.keys(run)).toHaveLength(13);
  });

  it("only one run of an account reads running, whatever rows are open", async () => {
    const account = await connected();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 50 * MIN) });
    await makeRun(account.id, { startedAt: new Date(Date.now() - 40 * MIN) });
    const live = await makeRun(account.id, { startedAt: new Date(Date.now() - 10 * MIN) });
    await hold(account.id, live.id);
    const runs = (await call("GET", `/v1/accounts/${account.id}/runs`)).json.runs as Array<{ outcome: string }>;
    expect(runs.filter((r) => r.outcome === "running")).toHaveLength(1);
  });

  it("is an empty list for an account that never ran, and does not mix accounts", async () => {
    const one = await connected();
    const two = await connected();
    await makeRun(two.id, { ended: "ok" });
    expect((await call("GET", `/v1/accounts/${one.id}/runs`)).json).toEqual({ runs: [] });
    expect((await call("GET", `/v1/accounts/${two.id}/runs`)).json.runs).toHaveLength(1);
  });

  it("an unknown account is 404 account_not_found", async () => {
    const res = await call("GET", "/v1/accounts/nope/runs");
    expect([res.status, res.json.code]).toEqual([404, "account_not_found"]);
  });
});

describe("GET /v1/runs/{id}", () => {
  it("answers one run: running while it holds the live lease, its outcome once ended", async () => {
    const account = await connected();
    const run = await makeRun(account.id, { startedAt: new Date(Date.now() - 10 * MIN) });
    await hold(account.id, run.id);
    expect((await call("GET", `/v1/runs/${run.id}`)).json).toMatchObject({ id: run.id, accountId: account.id, outcome: "running", endedAt: null });
    await db.syncRun.update({ where: { id: run.id }, data: { endedAt: new Date(), outcome: "ok" } });
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: null, leaseUntil: null } });
    const done = await call("GET", `/v1/runs/${run.id}`);
    expect(done.json.outcome).toBe("ok");
    expect(Object.keys(done.json)).toHaveLength(13);
    expect(done.text).not.toMatch(/requestedBy|errorMessage/);
  });

  it("an open run without the lease reads interrupted, never running", async () => {
    const account = await connected();
    const run = await makeRun(account.id, { startedAt: new Date(Date.now() - 50 * MIN) });
    expect((await call("GET", `/v1/runs/${run.id}`)).json.outcome).toBe("interrupted");
  });

  it("an unknown run is 404 run_not_found", async () => {
    const res = await call("GET", "/v1/runs/nope");
    expect([res.status, res.json.code]).toEqual([404, "run_not_found"]);
  });

  it("polling a manual run: the 202's id is readable and shows the same run", async () => {
    const account = await connected();
    const run = (await call("POST", `/v1/accounts/${account.id}/sync`)).json.run;
    expect((await call("GET", `/v1/runs/${run.id}`)).json).toEqual(run);
  });
});
