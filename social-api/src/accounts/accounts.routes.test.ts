/**
 * The account routes (specs/20261222-postforge T6; AC-1.2, AC-1.3, AC-1.5, AC-2.10, AC-2.15, AC-3.7, AC-8.6, AC-8.11) over the assembled
 * app, the real database and the fake `auth`.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, env, makeAccount, makeAccountSnapshot, makeBrand, makeMedia, makeMediaSnapshot, resetWorld } from "../../test-support/world";
import { ACCOUNT_MANAGE, CONTENT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { CredentialCipher } from "../crypto/credentialCipher";
import { Secret } from "../lib/secret";
import { parseTokenKeys } from "../lib/tokenKeys";
import { hashTables } from "./testRowHash";

const auth = startFakeAuth();
afterAll(() => auth.stop());
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
  auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS]);
});

const DAY = 24 * 60 * 60 * 1000;
const TOKEN = "IGAAsentinel-token-value-that-must-never-appear";

const keyring = () => {
  const parsed = parseTokenKeys(env.SOCIAL_TOKEN_KEYS);
  if (!parsed.ok) throw new Error("test keys");
  return new CredentialCipher(parsed.keys);
};

/** Gives an account a stored credential holding TOKEN (really encrypted), expiring in `expiresInMs`. */
async function connect(accountId: string, options: { expiresInMs?: number; keyVersion?: number; refreshedAt?: Date } = {}) {
  const sealed = keyring().encrypt(accountId, new Secret(TOKEN));
  const now = new Date();
  return db.socialCredential.create({
    data: {
      accountId,
      keyVersion: options.keyVersion ?? sealed.keyVersion,
      iv: sealed.iv,
      ciphertext: sealed.ciphertext,
      generation: 1,
      obtainedAt: now,
      refreshedAt: options.refreshedAt ?? now,
      expiresAt: new Date(now.getTime() + (options.expiresInMs ?? 50 * DAY)),
    },
  });
}

let runCounter = 0;
const makeRun = (accountId: string, options: { startedAt?: Date; ended?: "ok" | "failed"; trigger?: string; errorCode?: string } = {}) =>
  db.syncRun.create({
    data: {
      id: `run-${++runCounter}`,
      accountId,
      trigger: options.trigger ?? "scheduled",
      requestedBy: "user-secret-requester",
      startedAt: options.startedAt ?? new Date(),
      ...(options.ended ? { endedAt: new Date(), outcome: options.ended, mediaSeen: 4, snapshotsWritten: 3, errorMessage: "internal text that is never returned", ...(options.errorCode ? { errorCode: options.errorCode } : {}) } : {}),
    },
  });

const ACCOUNT_KEYS = ["brand", "createdAt", "id", "lastRun", "platform", "platformAccountId", "sync", "token", "username", "version"];
const TOKEN_KEYS = ["expiresAt", "lastErrorAt", "lastErrorCode", "lastRefreshedAt", "reason", "state"];

describe("GET /v1/accounts (AC-1.3, AC-2.10, AC-8.11)", () => {
  it("shows every account with its brand, platform, username and token state: exactly the contract's members", async () => {
    const brand = await makeBrand({ name: "Acme" });
    const account = await makeAccount({ brandId: brand.id, username: "acme_official", platformAccountId: "17841400000000001" });
    await connect(account.id);
    const res = await call("GET", "/v1/accounts");
    expect(res.status).toBe(200);
    const [view] = res.json.accounts;
    expect(Object.keys(view).sort()).toEqual(ACCOUNT_KEYS);
    expect(view).toMatchObject({
      id: account.id,
      platform: "instagram",
      platformAccountId: "17841400000000001",
      username: "acme_official",
      brand: { id: brand.id, name: "Acme", archived: false },
      version: 1,
      lastRun: null,
      sync: { runningRunId: null, nextManualAt: null },
    });
    expect(Object.keys(view.brand).sort()).toEqual(["archived", "id", "name"]);
    expect(view.token).toMatchObject({ state: "connected", reason: null, lastErrorCode: null, lastErrorAt: null });
  });

  it("orders by brand name ignoring case, then username, then id, and the same on every read (R-D19)", async () => {
    const acme = await makeBrand({ name: "acme" });
    const zeta = await makeBrand({ name: "Zeta" });
    const b = await makeAccount({ brandId: acme.id, username: "b" });
    const a = await makeAccount({ brandId: acme.id, username: "a" });
    const c = await makeAccount({ brandId: zeta.id, username: "c" });
    const ids = async () => ((await call("GET", "/v1/accounts")).json.accounts as Array<{ id: string }>).map((x) => x.id);
    expect(await ids()).toEqual([a.id, b.id, c.id]);
    expect(await ids()).toEqual([a.id, b.id, c.id]);
  });

  it("breaks a tie of brand and username by id", async () => {
    const brand = await makeBrand({ name: "Tie" });
    for (const [id, platformAccountId] of [["acct-z", "ig-1"], ["acct-m", "ig-2"]] as const) {
      await db.socialAccount.create({ data: { id, brandId: brand.id, platform: "instagram", platformAccountId, username: "same", nextSyncAt: new Date(), connectedBy: "x" } });
    }
    expect(((await call("GET", "/v1/accounts")).json.accounts as Array<{ id: string }>).map((x) => x.id)).toEqual(["acct-m", "acct-z"]);
  });

  it("shows all accounts of every brand to every social:access holder, an archived brand's included (AC-8.11, AC-1.2)", async () => {
    await makeAccount({ brandId: (await makeBrand({ name: "One" })).id });
    await makeAccount({ brandId: (await makeBrand({ name: "Two", archived: true })).id });
    auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS, CONTENT_MANAGE]);
    const res = await call("GET", "/v1/accounts", { as: "bob" });
    expect(res.json.accounts).toHaveLength(2);
    expect(res.json.accounts.map((a: { brand: { archived: boolean } }) => a.brand.archived).sort()).toEqual([false, true]);
  });

  it("is an empty list, not an error, with no account", async () => {
    expect((await call("GET", "/v1/accounts")).json).toEqual({ accounts: [] });
  });
});

describe("the token state of an account (AC-2.10, AC-3.7)", () => {
  const tokenOf = async (accountId: string) => (await call("GET", `/v1/accounts/${accountId}`)).json.token;

  it("is exactly six members for every state", async () => {
    const none = await makeAccount();
    const live = await makeAccount();
    await connect(live.id);
    for (const id of [none.id, live.id]) expect(Object.keys(await tokenOf(id)).sort()).toEqual(TOKEN_KEYS);
  });

  it("an account with no credential is disconnected, not_connected, with no dates", async () => {
    const account = await makeAccount();
    expect(await tokenOf(account.id)).toEqual({ state: "disconnected", reason: "not_connected", expiresAt: null, lastRefreshedAt: null, lastErrorCode: null, lastErrorAt: null });
  });

  it("carries the expiry, the last refresh and the last error of the account", async () => {
    const account = await makeAccount();
    const refreshedAt = new Date(Date.now() - 3 * DAY);
    const credential = await connect(account.id, { refreshedAt });
    const errorAt = new Date(Date.now() - 1000);
    await db.socialAccount.update({ where: { id: account.id }, data: { lastErrorCode: "refresh_failed", lastErrorAt: errorAt } });
    expect(await tokenOf(account.id)).toEqual({
      state: "connected",
      reason: null,
      expiresAt: credential.expiresAt.toISOString(),
      lastRefreshedAt: refreshedAt.toISOString(),
      lastErrorCode: "refresh_failed",
      lastErrorAt: errorAt.toISOString(),
    });
  });

  it("is expiring within seven days, and disconnected token_expired once past", async () => {
    const soon = await makeAccount();
    await connect(soon.id, { expiresInMs: 6 * DAY });
    expect(await tokenOf(soon.id)).toMatchObject({ state: "expiring", reason: null });
    const past = await makeAccount();
    await connect(past.id, { expiresInMs: -1000 });
    expect(await tokenOf(past.id)).toMatchObject({ state: "disconnected", reason: "token_expired" });
  });

  it("reads a credential under a key version this process does not hold as disconnected key_unavailable, no crash", async () => {
    const account = await makeAccount();
    await connect(account.id, { keyVersion: 9 });
    expect(await tokenOf(account.id)).toMatchObject({ state: "disconnected", reason: "key_unavailable" });
  });

  it("reads the reason an account was disconnected for", async () => {
    const byUser = await makeAccount();
    await db.socialAccount.update({ where: { id: byUser.id }, data: { disconnectCode: "disconnected_by_user" } });
    const invalid = await makeAccount();
    await db.socialAccount.update({ where: { id: invalid.id }, data: { disconnectCode: "token_invalid" } });
    expect(await tokenOf(byUser.id)).toMatchObject({ state: "disconnected", reason: "disconnected_by_user" });
    expect(await tokenOf(invalid.id)).toMatchObject({ state: "disconnected", reason: "token_invalid" });
  });

  it("never shows the token, a prefix or a suffix of it, nor of its stored bytes, on any account answer (AC-3.7)", async () => {
    const account = await makeAccount();
    const credential = await connect(account.id);
    const answers = [(await call("GET", "/v1/accounts")).text, (await call("GET", `/v1/accounts/${account.id}`)).text];
    const cipherB64 = Buffer.from(credential.ciphertext).toString("base64");
    const cipherHex = Buffer.from(credential.ciphertext).toString("hex");
    const ivB64 = Buffer.from(credential.iv).toString("base64");
    const fragments = [TOKEN, TOKEN.slice(0, 8), TOKEN.slice(-8), cipherB64.slice(0, 8), cipherB64.slice(-8), cipherHex.slice(0, 8), cipherHex.slice(-8), ivB64.slice(0, 8)];
    for (const text of answers) for (const fragment of fragments) expect([fragment, text.includes(fragment)]).toEqual([fragment, false]);
  });

  it("the account read never selects the credential's bytes", async () => {
    const source = await Bun.file(`${import.meta.dir}/accountView.ts`).text();
    expect(source).not.toMatch(/ciphertext|\biv\b/);
  });
});

describe("the last run and the sync state of an account (AC-4.10, R-B2)", () => {
  it("shows the newest run, without the operator-only fields", async () => {
    const account = await makeAccount();
    await makeRun(account.id, { startedAt: new Date(Date.now() - 3 * DAY), ended: "ok" });
    const newest = await makeRun(account.id, { startedAt: new Date(Date.now() - 2 * DAY), ended: "failed", errorCode: "rate_limited", trigger: "manual" });
    const view = (await call("GET", `/v1/accounts/${account.id}`)).json;
    expect(view.lastRun).toMatchObject({ id: newest.id, accountId: account.id, trigger: "manual", outcome: "failed", errorCode: "rate_limited", mediaSeen: 4, snapshotsWritten: 3 });
    expect(Object.keys(view.lastRun)).toHaveLength(13);
    expect((await call("GET", "/v1/accounts")).text).not.toMatch(/errorMessage|requestedBy|internal text|user-secret-requester/);
  });

  it("an open run holding the live lease reads running and is the sync's runningRunId", async () => {
    const account = await makeAccount();
    const run = await makeRun(account.id);
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: run.id, leaseUntil: new Date(Date.now() + 10 * 60_000) } });
    const view = (await call("GET", `/v1/accounts/${account.id}`)).json;
    expect(view.lastRun.outcome).toBe("running");
    expect(view.sync.runningRunId).toBe(run.id);
    expect(view.sync.nextManualAt).not.toBeNull();
  });

  it("an open run whose lease has lapsed reads interrupted, and nothing runs", async () => {
    const account = await makeAccount();
    const run = await makeRun(account.id, { startedAt: new Date(Date.now() - 40 * 60_000) });
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: run.id, leaseUntil: new Date(Date.now() - 10 * 60_000) } });
    const view = (await call("GET", `/v1/accounts/${account.id}`)).json;
    expect(view.lastRun.outcome).toBe("interrupted");
    expect(view.sync).toEqual({ runningRunId: null, nextManualAt: null });
  });

  it("nextManualAt is five minutes after the newest run's start, while that is ahead", async () => {
    const account = await makeAccount();
    const startedAt = new Date(Date.now() - 60_000);
    await makeRun(account.id, { startedAt, ended: "ok" });
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.sync.nextManualAt).toBe(new Date(startedAt.getTime() + 5 * 60_000).toISOString());
  });
});

describe("GET /v1/accounts/{id}", () => {
  it("answers one account", async () => {
    const account = await makeAccount({ username: "solo" });
    const res = await call("GET", `/v1/accounts/${account.id}`);
    expect(res.status).toBe(200);
    expect(res.json.username).toBe("solo");
  });
  it("an unknown id is 404 account_not_found", async () => {
    const res = await call("GET", "/v1/accounts/nope");
    expect([res.status, res.json.code]).toEqual([404, "account_not_found"]);
  });
});

describe("PATCH /v1/accounts/{id}: change the brand (AC-1.5)", () => {
  const change = (id: string, brandId: unknown, version: string | null = '"1"', as: "alice" | "bob" = "alice") =>
    call("PATCH", `/v1/accounts/${id}`, { as, body: { brandId }, headers: version === null ? {} : { "If-Match": version } });

  async function accountWithHistory() {
    const from = await makeBrand({ name: "From" });
    const to = await makeBrand({ name: "To" });
    const account = await makeAccount({ brandId: from.id, username: "mover" });
    await connect(account.id);
    const media = await makeMedia(account.id);
    await makeMediaSnapshot(media.id);
    await makeAccountSnapshot(account.id);
    await makeRun(account.id, { ended: "ok" });
    await db.refusedMetric.create({ data: { accountId: account.id, productType: "FEED", metric: "views", refusedAt: new Date() } });
    return { from, to, account };
  }

  it("moves the account to a non-archived brand; everything stored for it and nothing else is unchanged", async () => {
    const { to, account } = await accountWithHistory();
    const other = await makeAccount();
    const dataTables = ["media", "media_snapshot", "account_snapshot", "sync_run", "refused_metric", "social_credential", "brand", "connect_attempt"] as const;
    const before = await hashTables(dataTables);
    const otherBefore = (await db.socialAccount.findUniqueOrThrow({ where: { id: other.id } })).updatedAt;
    const res = await change(account.id, to.id);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: account.id, brand: { id: to.id, name: "To", archived: false }, version: 2, username: "mover" });
    expect(await hashTables(dataTables)).toEqual(before);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).brandId).toBe(to.id);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: other.id } })).updatedAt).toEqual(otherBefore);
    // The new brand shows in the listing and the old order follows it.
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.brand.id).toBe(to.id);
  });

  it("keeps the credential, the lease and the sync schedule of the account", async () => {
    const { to, account } = await accountWithHistory();
    const lease = { leaseRunId: "run-lease", leaseUntil: new Date(Date.now() + 60_000) };
    await db.socialAccount.update({ where: { id: account.id }, data: lease });
    const before = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    await change(account.id, to.id);
    const after = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect({ ...after, brandId: null, version: 0, updatedAt: null }).toEqual({ ...before, brandId: null, version: 0, updatedAt: null });
  });

  it("refuses an archived brand: 422 brand_archived, nothing changes", async () => {
    const { account } = await accountWithHistory();
    const archived = await makeBrand({ name: "Archived", archived: true });
    const before = await hashTables();
    const res = await change(account.id, archived.id);
    expect([res.status, res.json.code]).toEqual([422, "brand_archived"]);
    expect(await hashTables()).toEqual(before);
  });

  it("refuses a brand that does not exist: 422 brand_not_found", async () => {
    const { account } = await accountWithHistory();
    const res = await change(account.id, "no-such-brand");
    expect([res.status, res.json.code]).toEqual([422, "brand_not_found"]);
  });

  it("the same brand again is a 200 that changes nothing, not even the version", async () => {
    const { from, account } = await accountWithHistory();
    const res = await change(account.id, from.id);
    expect(res.status).toBe(200);
    expect(res.json.version).toBe(1);
  });

  it("needs If-Match (428), a current one (409 with currentVersion) and an account (404)", async () => {
    const { to, account } = await accountWithHistory();
    for (const header of [null, "1", 'W/"1"']) expect((await change(account.id, to.id, header)).json.code).toBe("precondition_required");
    expect((await change(account.id, to.id, '"1"')).status).toBe(200);
    const stale = await change(account.id, to.id, '"1"');
    expect([stale.status, stale.json.code, stale.json.currentVersion]).toEqual([409, "version_conflict", 2]);
    const missing = await change("no-such-account", to.id);
    expect([missing.status, missing.json.code]).toEqual([404, "account_not_found"]);
  });

  it("refuses a bad body: 400 invalid_request", async () => {
    const { account } = await accountWithHistory();
    for (const body of [{}, { brandId: "" }, { brandId: 5 }, { brandId: "a", username: "x" }, { brandId: "a\u0000b" }]) {
      const res = await call("PATCH", `/v1/accounts/${account.id}`, { body, headers: { "If-Match": '"1"' } });
      expect([JSON.stringify(body), res.status, res.json.code]).toEqual([JSON.stringify(body), 400, "invalid_request"]);
    }
  });

  it("two moves of one version at the same moment: one wins, the other is a 409", async () => {
    const { account } = await accountWithHistory();
    const x = await makeBrand({ name: "X" });
    const y = await makeBrand({ name: "Y" });
    const results = await Promise.all([change(account.id, x.id), change(account.id, y.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("an archive that commits first wins over a move to that brand waiting on it (no account on an archived brand)", async () => {
    const { account } = await accountWithHistory();
    const target = await makeBrand({ name: "Target" });
    let moved: Promise<{ status: number; json: { code?: string } }> | undefined;
    await db.$transaction(async (tx) => {
      await tx.brand.update({ where: { id: target.id }, data: { archivedAt: new Date() } });
      moved = change(account.id, target.id);
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    const res = await moved!;
    expect([res.status, res.json.code]).toEqual([422, "brand_archived"]);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).brandId).not.toBe(target.id);
  });

  it("a reader is refused 403 account_manage_required before the body is read, and nothing changes", async () => {
    const { to, account } = await accountWithHistory();
    const before = await hashTables();
    const res = await change(account.id, to.id, '"1"', "bob");
    expect([res.status, res.json.code]).toEqual([403, "account_manage_required"]);
    expect((await call("PATCH", `/v1/accounts/${account.id}`, { as: "bob", rawBody: "{nope" })).status).toBe(403);
    expect(await hashTables()).toEqual(before);
  });
});

describe("POST /v1/accounts/{id}/disconnect (AC-2.15, AC-8.6)", () => {
  const disconnect = (id: string, version: string | null = '"1"', as: "alice" | "bob" = "alice") =>
    call("POST", `/v1/accounts/${id}/disconnect`, { as, headers: version === null ? {} : { "If-Match": version } });

  it("deletes the credential and answers disconnected_by_user with no run in progress, in its own answer", async () => {
    const account = await makeAccount({ username: "leaving" });
    await connect(account.id);
    const run = await makeRun(account.id);
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: run.id, leaseUntil: new Date(Date.now() + 20 * 60_000) } });
    const res = await disconnect(account.id);
    expect(res.status).toBe(200);
    expect(res.json.token).toMatchObject({ state: "disconnected", reason: "disconnected_by_user", expiresAt: null, lastRefreshedAt: null });
    expect(res.json.sync.runningRunId).toBeNull();
    expect(res.json.version).toBe(2);
    expect(res.json.lastRun.outcome).toBe("interrupted");
    expect(await db.socialCredential.count({ where: { accountId: account.id } })).toBe(0);
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect([row.disconnectCode, row.leaseRunId, row.leaseUntil]).toEqual(["disconnected_by_user", null, null]);
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.token.reason).toBe("disconnected_by_user");
  });

  it("keeps the account, its history and every other account's credential", async () => {
    const account = await makeAccount();
    await connect(account.id);
    const media = await makeMedia(account.id);
    await makeMediaSnapshot(media.id);
    await makeAccountSnapshot(account.id);
    const other = await makeAccount();
    await connect(other.id);
    const before = await hashTables(["media", "media_snapshot", "account_snapshot", "brand"]);
    const otherCredential = await db.socialCredential.findUniqueOrThrow({ where: { accountId: other.id } });
    await disconnect(account.id);
    expect(await hashTables(["media", "media_snapshot", "account_snapshot", "brand"])).toEqual(before);
    expect(await db.socialCredential.findUniqueOrThrow({ where: { accountId: other.id } })).toEqual(otherCredential);
    expect((await call("GET", "/v1/accounts")).json.accounts).toHaveLength(2);
  });

  it("an account already disconnected can be disconnected again (it is the person's word now)", async () => {
    const account = await makeAccount();
    await db.socialAccount.update({ where: { id: account.id }, data: { disconnectCode: "token_invalid" } });
    const res = await disconnect(account.id);
    expect(res.status).toBe(200);
    expect(res.json.token.reason).toBe("disconnected_by_user");
  });

  it("needs If-Match (428), a current one (409 with currentVersion) and an account (404)", async () => {
    const account = await makeAccount();
    await connect(account.id);
    expect((await disconnect(account.id, null)).json.code).toBe("precondition_required");
    expect(await db.socialCredential.count()).toBe(1);
    expect((await disconnect(account.id, '"1"')).status).toBe(200);
    const stale = await disconnect(account.id, '"1"');
    expect([stale.status, stale.json.code, stale.json.currentVersion]).toEqual([409, "version_conflict", 2]);
    const missing = await disconnect("nope");
    expect([missing.status, missing.json.code]).toEqual([404, "account_not_found"]);
  });

  it("two disconnects of one version at the same moment: one wins", async () => {
    const account = await makeAccount();
    await connect(account.id);
    const results = await Promise.all([disconnect(account.id), disconnect(account.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("a reader is refused 403 account_manage_required and the credential stays", async () => {
    const account = await makeAccount();
    await connect(account.id);
    const before = await hashTables();
    const res = await disconnect(account.id, '"1"', "bob");
    expect([res.status, res.json.code]).toEqual([403, "account_manage_required"]);
    expect(await hashTables()).toEqual(before);
  });
});

describe("no route creates or deletes an account (AC-1.4 half)", () => {
  it("has no POST /v1/accounts, no DELETE, no PUT", async () => {
    const account = await makeAccount();
    expect((await call("POST", "/v1/accounts", { body: {} })).status).toBe(404);
    expect((await call("DELETE", `/v1/accounts/${account.id}`)).status).toBe(404);
    expect((await call("PUT", `/v1/accounts/${account.id}`, { body: {} })).status).toBe(404);
    expect(await db.socialAccount.count()).toBe(1);
  });
});
