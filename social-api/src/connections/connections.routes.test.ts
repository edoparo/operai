/**
 * Connect and reconnect (specs/20261222-postforge T7; AC-1.4, AC-2.1 to AC-2.9, AC-5.6, AC-3.1, AC-3.2) over the assembled app, the real
 * database, the fake `auth` and the fake Instagram. Instagram's own host is never called: `env` points the client at the fake.
 */
import { afterAll, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { PERSONAS, call, db, env, makeAccount, makeBrand, makeMedia, makeMediaSnapshot, resetWorld } from "../../test-support/world";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { FAKE_ACCOUNTS, startFakeInstagram } from "../../test-support/fakeInstagram";
import { hashTables, tableHash } from "../accounts/testRowHash";
import { CredentialCipher } from "../crypto/credentialCipher";
import { parseTokenKeys } from "../lib/tokenKeys";
import { Secret } from "../lib/secret";
import { INSTAGRAM_SCOPES } from "./authorizeUrl";
import { hashState } from "./connectState";

const auth = startFakeAuth();
const instagram = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl, app: env.instagramApp };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = instagram.url;
afterAll(() => {
  auth.stop();
  instagram.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
  env.instagramApp = real.app;
});
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  instagram.reset();
  env.instagramApp = real.app;
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
  auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
});

const welldsagl = FAKE_ACCOUNTS.welldsagl;
const other = FAKE_ACCOUNTS.other;
const MINUTE = 60_000;

const cipher = () => {
  const parsed = parseTokenKeys(env.SOCIAL_TOKEN_KEYS);
  if (!parsed.ok) throw new Error("test keys");
  return new CredentialCipher(parsed.keys);
};

type Who = "alice" | "bob";

/** Starts an attempt and returns its `state`, read from the authorize URL the way the browser would. */
async function start(body: Record<string, unknown>, as: Who = "alice") {
  const res = await call("POST", "/v1/connections", { as, body });
  const url = res.status === 201 ? new URL(res.json.authorizeUrl) : null;
  return { res, url, state: url?.searchParams.get("state") ?? "" };
}

const connectStart = async (brandId: string, as: Who = "alice") => (await start({ platform: "instagram", brandId }, as)).state;
const reconnectStart = async (accountId: string, as: Who = "alice") => (await start({ platform: "instagram", accountId }, as)).state;
const complete = (body: Record<string, unknown>, as: Who = "alice") => call("POST", "/v1/connections/complete", { as, body });
const grant = (persona: "welldsagl" | "other" | "nontester") => instagram.issueCode(persona);

/** Gives `account` a credential as a past connection would have left it. */
async function seedCredential(accountId: string, token = "IGAApast-token-sentinel-0000000000000") {
  const sealed = cipher().encrypt(accountId, new Secret(token));
  const now = new Date();
  return db.socialCredential.create({
    data: { accountId, keyVersion: sealed.keyVersion, iv: sealed.iv, ciphertext: sealed.ciphertext, generation: 1, obtainedAt: now, refreshedAt: now, expiresAt: new Date(now.getTime() + 10 * 24 * 60 * MINUTE) },
  });
}

const attempts = () => db.connectAttempt.findMany();
const noInstagramCall = () => expect(instagram.calls).toEqual([]);

describe("POST /v1/connections (AC-2.1, AC-1.4, AC-2.9)", () => {
  it("answers the authorize URL: Instagram's host, exactly the two scopes, response_type=code, a 43-character state, the configured redirect_uri, force_reauth", async () => {
    env.SOCIAL_INSTAGRAM_MODE = "live";
    try {
      const brand = await makeBrand();
      const { res, url, state } = await start({ platform: "instagram", brandId: brand.id });
      expect(res.status).toBe(201);
      expect(url!.origin + url!.pathname).toBe("https://www.instagram.com/oauth/authorize");
      expect([...url!.searchParams.keys()].sort()).toEqual(["client_id", "force_reauth", "redirect_uri", "response_type", "scope", "state"]);
      expect(url!.searchParams.get("client_id")).toBe(real.app!.appId);
      expect(url!.searchParams.get("redirect_uri")).toBe(real.app!.redirectUri);
      expect(url!.searchParams.get("response_type")).toBe("code");
      expect(url!.searchParams.get("force_reauth")).toBe("true");
      expect(url!.searchParams.get("scope")!.split(",")).toEqual(["instagram_business_basic", "instagram_business_manage_insights"]);
      expect([...INSTAGRAM_SCOPES]).toEqual(["instagram_business_basic", "instagram_business_manage_insights"]);
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Object.keys(res.json).sort()).toEqual(["authorizeUrl", "expiresAt"]);
      expect(Date.parse(res.json.expiresAt) - Date.now()).toBeGreaterThan(9 * MINUTE);
      expect(Date.parse(res.json.expiresAt) - Date.now()).toBeLessThanOrEqual(10 * MINUTE);
      expect(res.headers.get("cache-control")).toBe("no-store");
    } finally {
      env.SOCIAL_INSTAGRAM_MODE = "fake";
    }
  });

  it("stores only the hash of the state, bound to the caller and the brand; a state is never reused", async () => {
    const brand = await makeBrand();
    const first = await start({ platform: "instagram", brandId: brand.id });
    const second = await start({ platform: "instagram", brandId: brand.id }, "bob");
    expect(first.state).not.toBe(second.state);
    const rows = await attempts();
    expect(rows.map((r) => r.stateHash).sort()).toEqual([hashState(first.state), hashState(second.state)].sort());
    const mine = rows.find((r) => r.stateHash === hashState(first.state))!;
    expect(mine).toMatchObject({ userId: PERSONAS.alice.sub, platform: "instagram", purpose: "connect", brandId: brand.id, accountId: null, usedAt: null });
    expect(JSON.stringify(rows)).not.toContain(first.state);
  });

  it("takes the redirect_uri from configuration only: a client-supplied one is refused", async () => {
    const brand = await makeBrand();
    const res = await call("POST", "/v1/connections", { body: { platform: "instagram", brandId: brand.id, redirectUri: "https://evil.test/" } });
    expect(res.status).toBe(400);
    expect(res.json.code).toBe("invalid_request");
    expect(await attempts()).toHaveLength(0);
  });

  it("starts a Reconnect on an existing account", async () => {
    const account = await makeAccount();
    const { res, state } = await start({ platform: "instagram", accountId: account.id });
    expect(res.status).toBe(201);
    expect(await attempts()).toMatchObject([{ stateHash: hashState(state), purpose: "reconnect", accountId: account.id, brandId: null }]);
  });

  it("refuses a platform other than instagram as unprocessable and records no attempt (AC-1.4)", async () => {
    const brand = await makeBrand();
    for (const body of [{ platform: "linkedin" }, { platform: "linkedin", brandId: brand.id }, { platform: "Instagram", brandId: brand.id }, { platform: "linkedin", accountId: "x" }]) {
      const res = await call("POST", "/v1/connections", { body });
      expect([body, res.status, res.json.code]).toEqual([body, 422, "platform_not_supported"]);
    }
    expect(await attempts()).toHaveLength(0);
    noInstagramCall();
  });

  it("answers 503 oauth_not_configured without the Meta app's credentials, and /v1/me says so (AC-2.9)", async () => {
    const brand = await makeBrand();
    env.instagramApp = null;
    const res = await call("POST", "/v1/connections", { body: { platform: "instagram", brandId: brand.id } });
    expect([res.status, res.json.code]).toEqual([503, "oauth_not_configured"]);
    expect(await attempts()).toHaveLength(0);
    expect((await call("GET", "/v1/me")).json.instagramConnect).toEqual({ configured: false });
    env.instagramApp = real.app;
    expect((await call("GET", "/v1/me")).json.instagramConnect).toEqual({ configured: true });
  });

  it("refuses a missing or archived brand, a missing account, and anything but exactly one of the two", async () => {
    const archived = await makeBrand({ archived: true });
    const live = await makeBrand();
    const account = await makeAccount();
    const cases: Array<[Record<string, unknown>, number, string]> = [
      [{ platform: "instagram", brandId: "nope" }, 422, "brand_not_found"],
      [{ platform: "instagram", brandId: archived.id }, 422, "brand_archived"],
      [{ platform: "instagram", accountId: "nope" }, 404, "account_not_found"],
      [{ platform: "instagram" }, 400, "invalid_request"],
      [{ platform: "instagram", brandId: live.id, accountId: account.id }, 400, "invalid_request"],
    ];
    for (const [body, status, code] of cases) {
      const res = await call("POST", "/v1/connections", { body });
      expect([body, res.status, res.json.code]).toEqual([body, status, code]);
    }
    expect(await attempts()).toHaveLength(0);
  });

  it("deletes attempts that expired more than a day ago in the same request, and keeps a recent one", async () => {
    const brand = await makeBrand();
    const old = await connectStart(brand.id);
    const recent = await connectStart(brand.id);
    await db.connectAttempt.update({ where: { stateHash: hashState(old) }, data: { expiresAt: new Date(Date.now() - 25 * 60 * MINUTE) } });
    await db.connectAttempt.update({ where: { stateHash: hashState(recent) }, data: { expiresAt: new Date(Date.now() - 5 * MINUTE) } });
    const fresh = await connectStart(brand.id);
    expect((await attempts()).map((r) => r.stateHash).sort()).toEqual([hashState(recent), hashState(fresh)].sort());
  });
});

describe("POST /v1/connections/complete: the state (AC-2.7)", () => {
  async function expectRefusedBeforeInstagram(res: Awaited<ReturnType<typeof complete>>) {
    expect([res.status, res.json.code]).toEqual([409, "oauth_state_invalid"]);
    expect(instagram.callsTo("token")).toHaveLength(0);
    noInstagramCall();
    expect(await db.socialAccount.count()).toBe(0);
    expect(await db.socialCredential.count()).toBe(0);
  }

  it("refuses an unknown, an expired, an already used and another person's state with one identical answer and no call to Instagram", async () => {
    const brand = await makeBrand();
    const answers: Array<Record<string, unknown>> = [];
    const keep = async (res: Awaited<ReturnType<typeof complete>>) => {
      await expectRefusedBeforeInstagram(res);
      answers.push({ ...res.json, instance: null });
    };

    await keep(await complete({ state: "A".repeat(43), code: grant("welldsagl") }));

    const expired = await connectStart(brand.id);
    await db.connectAttempt.updateMany({ data: { createdAt: new Date(Date.now() - 11 * MINUTE), expiresAt: new Date(Date.now() - MINUTE) } });
    await keep(await complete({ state: expired, code: grant("welldsagl") }));

    const used = await connectStart(brand.id);
    await db.connectAttempt.update({ where: { stateHash: hashState(used) }, data: { usedAt: new Date() } });
    await keep(await complete({ state: used, code: grant("welldsagl") }));

    const bobs = await connectStart(brand.id, "bob");
    await keep(await complete({ state: bobs, code: grant("welldsagl") }, "alice"));
    // Another person's attempt is not consumed by the refusal: the person it belongs to can still finish.
    expect((await db.connectAttempt.findUnique({ where: { stateHash: hashState(bobs) } }))!.usedAt).toBeNull();

    for (const answer of answers) expect(answer).toEqual(answers[0]!);
  });

  it("an expiry just short of 10 minutes still completes, one just past does not", async () => {
    const brand = await makeBrand();
    const inTime = await connectStart(brand.id);
    await db.connectAttempt.update({ where: { stateHash: hashState(inTime) }, data: { expiresAt: new Date(Date.now() + 5_000) } });
    expect((await complete({ state: inTime, code: grant("welldsagl") })).status).toBe(200);
    const late = await connectStart(brand.id);
    await db.connectAttempt.update({ where: { stateHash: hashState(late) }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    expect((await complete({ state: late, code: grant("other") })).status).toBe(409);
  });

  it("consumes the state in one statement: the same state completed twice at once passes once, with one exchange", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    const code = grant("welldsagl");
    const results = await Promise.all([complete({ state, code }), complete({ state, code })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(instagram.callsTo("token")).toHaveLength(1);
    expect(await db.socialAccount.count()).toBe(1);
  });

  it("an attempt is single use whatever follows: a success cannot be replayed", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    expect((await complete({ state, code: grant("welldsagl") })).status).toBe(200);
    const before = instagram.calls.length;
    const replay = await complete({ state, code: grant("welldsagl") });
    expect([replay.status, replay.json.code]).toEqual([409, "oauth_state_invalid"]);
    expect(instagram.calls.length).toBe(before);
  });
});

describe("POST /v1/connections/complete: a refusal at Instagram (AC-2.5, AC-2.6)", () => {
  it("a cancelled consent is 422 connect_cancelled: nothing stored, no call to Instagram, and the state is spent", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    const res = await complete({ state, error: "access_denied", errorReason: "user_denied" });
    expect([res.status, res.json.code]).toEqual([422, "connect_cancelled"]);
    noInstagramCall();
    expect(await db.socialAccount.count()).toBe(0);
    expect((await db.connectAttempt.findUnique({ where: { stateHash: hashState(state) } }))!.usedAt).not.toBeNull();
    expect((await complete({ state, error: "access_denied" })).json.code).toBe("oauth_state_invalid");
  });

  it("any other error on the return is 422 instagram_refused and its text is not echoed", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    const res = await complete({ state, error: "invalid_scope-sentinel-text" });
    expect([res.status, res.json.code]).toEqual([422, "instagram_refused"]);
    expect(res.text).not.toContain("invalid_scope-sentinel-text");
    noInstagramCall();
    expect(await db.socialAccount.count()).toBe(0);
  });

  it("an account that is not a tester is refused on the exchange: instagram_refused, nothing stored, the upgrade never asked", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    const res = await complete({ state, code: grant("nontester") });
    expect([res.status, res.json.code]).toEqual([422, "instagram_refused"]);
    expect(res.text).not.toMatch(/Developer Role/i);
    expect(instagram.callsTo("upgrade")).toHaveLength(0);
    expect(await db.socialAccount.count()).toBe(0);
    expect(await db.socialCredential.count()).toBe(0);
  });
});

describe("POST /v1/connections/complete: a new account (AC-2.2, AC-3.1)", () => {
  it("creates the account with the username, the Instagram id, the chosen brand, state connected and a 60-day expiry; the token is stored encrypted", async () => {
    const brand = await makeBrand({ name: "Acme" });
    const state = await connectStart(brand.id);
    const before = Date.now();
    const res = await complete({ state, code: grant("welldsagl") });
    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(["account", "brandKept", "outcome"]);
    expect(res.json).toMatchObject({
      outcome: "connected",
      brandKept: false,
      account: { platform: "instagram", platformAccountId: welldsagl.userId, username: "welldsagl", brand: { id: brand.id, name: "Acme" }, token: { state: "connected", reason: null }, version: 1 },
    });
    const expires = Date.parse(res.json.account.token.expiresAt);
    expect(expires - before).toBeGreaterThan(59 * 24 * 60 * MINUTE);
    expect(expires - before).toBeLessThan(61 * 24 * 60 * MINUTE);

    const row = await db.socialAccount.findFirstOrThrow({ include: { credential: true } });
    expect(row.connectedBy).toBe(PERSONAS.alice.sub);
    expect(row.disconnectCode).toBeNull();
    expect(row.nextSyncAt.getTime()).toBeLessThanOrEqual(Date.now());
    const credential = row.credential!;
    expect(credential).toMatchObject({ keyVersion: 1, generation: 1 });
    // The stored bytes are not the token, and decrypt to it only for this account.
    expect(Buffer.from(credential.ciphertext).includes(Buffer.from(welldsagl.longToken))).toBe(false);
    const opened = cipher().decrypt(row.id, credential);
    expect(opened.ok && opened.token.reveal()).toBe(welldsagl.longToken);
    expect(cipher().decrypt("another-account", credential).ok).toBe(false);
  });

  it("makes exactly the three calls, in order, with the configured redirect_uri and app: token, upgrade, me", async () => {
    instagram.expectApp({ appId: real.app!.appId, appSecret: real.app!.appSecret, redirectUri: real.app!.redirectUri });
    const brand = await makeBrand();
    const res = await complete({ state: await connectStart(brand.id), code: grant("welldsagl") });
    expect(res.status).toBe(200);
    expect(instagram.calls.map((c) => c.endpoint)).toEqual(["token", "upgrade", "me"]);
    expect(instagram.callsTo("token")[0]!.params).toMatchObject({ client_id: real.app!.appId, redirect_uri: real.app!.redirectUri, grant_type: "authorization_code" });
    // The identity is read with the LONG-lived token.
    expect(instagram.callsTo("me")[0]!.token).toBe(welldsagl.longToken);
  });

  it("accepts the code with the `#_` Instagram appends", async () => {
    const brand = await makeBrand();
    expect((await complete({ state: await connectStart(brand.id), code: `${grant("welldsagl")}#_` })).status).toBe(200);
  });

  it("holds no code, token, app secret or Instagram message in the answer or in any log line (AC-2.8, AC-3.2)", async () => {
    const sinks = [spyOn(console, "log"), spyOn(console, "error"), spyOn(console, "warn"), spyOn(console, "info")];
    const brand = await makeBrand();
    const code = grant("welldsagl");
    const ok = await complete({ state: await connectStart(brand.id), code });
    instagram.setFailure("upgrade", "echo400", { times: 1 });
    const failed = await complete({ state: await connectStart(brand.id), code: grant("other") });
    const refused = await complete({ state: await connectStart(brand.id), code: grant("nontester") });
    const logged = sinks.map((spy) => JSON.stringify(spy.mock.calls)).join("\n");
    sinks.forEach((spy) => spy.mockRestore());
    expect(failed.status).toBe(502);
    const secrets = [code, real.app!.appSecret, welldsagl.shortToken, welldsagl.longToken, other.shortToken, other.longToken, "Insufficient Developer Role"];
    for (const text of [ok.text, failed.text, refused.text, logged]) for (const secret of secrets) expect([secret, text.includes(secret)]).toEqual([secret, false]);
  });

  it("refuses a brand archived since the start: 422 brand_archived, nothing stored", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    await db.brand.update({ where: { id: brand.id }, data: { archivedAt: new Date() } });
    const res = await complete({ state, code: grant("welldsagl") });
    expect([res.status, res.json.code]).toEqual([422, "brand_archived"]);
    expect(await db.socialAccount.count()).toBe(0);
    expect(await db.socialCredential.count()).toBe(0);
  });

  it("waits for an archive of the brand that is still in flight and then refuses: the brand is read under a lock, never from a stale picture", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    let completed = false;
    let answer!: Awaited<ReturnType<typeof complete>>;
    let done: Promise<void> = Promise.resolve();
    await db.$transaction(async (tx) => {
      // An archive that has not committed yet holds the brand's row.
      await tx.brand.update({ where: { id: brand.id }, data: { archivedAt: new Date() } });
      done = complete({ state, code: grant("welldsagl") }).then((res) => {
        answer = res;
        completed = true;
      });
      // The exchange, the upgrade and the identity read finish in milliseconds: only the brand check is left, and it waits for the archive.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      expect(completed).toBe(false);
    });
    await done;
    expect([answer.status, answer.json.code]).toEqual([422, "brand_archived"]);
    expect(await db.socialAccount.count()).toBe(0);
    expect(await db.socialCredential.count()).toBe(0);
  });

  it("two people connecting the same new Instagram account at once leave one account: the unique index decides, the loser is the existing account", async () => {
    const brand = await makeBrand();
    const other_brand = await makeBrand();
    const a = await connectStart(brand.id, "alice");
    const b = await connectStart(other_brand.id, "bob");
    const results = await Promise.all([complete({ state: a, code: grant("welldsagl") }, "alice"), complete({ state: b, code: grant("welldsagl") }, "bob")]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results.map((r) => r.json.brandKept).sort()).toEqual([false, true]);
    expect(await db.socialAccount.count()).toBe(1);
    expect(await db.socialCredential.count()).toBe(1);
  });

  it("answers 503 oauth_not_configured when the app is gone at the return, with no call to Instagram", async () => {
    const brand = await makeBrand();
    const state = await connectStart(brand.id);
    env.instagramApp = null;
    const res = await complete({ state, code: grant("welldsagl") });
    expect([res.status, res.json.code]).toEqual([503, "oauth_not_configured"]);
    noInstagramCall();
  });

  it("is refused for a reader, before the body is read, and by a body that is not exactly one of code and error", async () => {
    auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS]);
    expect((await call("POST", "/v1/connections/complete", { as: "bob", rawBody: "{not json" })).json.code).toBe("account_manage_required");
    const state = "A".repeat(43);
    for (const body of [{ state }, { state, code: "x", error: "access_denied" }, { state: "short", code: "x" }, { state, code: "x".repeat(2049) }, { state, code: "x", extra: 1 }, { code: "x" }]) {
      const res = await complete(body);
      expect([JSON.stringify(body).slice(0, 40), res.status, res.json.code]).toEqual([JSON.stringify(body).slice(0, 40), 400, "invalid_request"]);
    }
    noInstagramCall();
  });
});

describe("POST /v1/connections/complete: failures of the exchange (AC-2.8)", () => {
  const cases: Array<[string, "token" | "upgrade" | "me", Parameters<typeof instagram.setFailure>[1], number, string]> = [
    ["the exchange refused with code 100", "token", "code100", 502, "instagram_exchange_failed"],
    ["the exchange answering 500", "token", "http500", 503, "instagram_unavailable"],
    ["the exchange rate limited", "token", "http429", 503, "instagram_unavailable"],
    ["the exchange answering something unreadable", "token", "malformed", 503, "instagram_unavailable"],
    ["the upgrade refused with a dead token", "upgrade", "code190", 502, "instagram_token_upgrade_failed"],
    ["the upgrade answering 503", "upgrade", "http503", 503, "instagram_unavailable"],
    ["the identity read answering 500", "me", "http500", 503, "instagram_unavailable"],
    ["the identity read refused", "me", "code100", 502, "instagram_exchange_failed"],
  ];
  for (const [name, scope, mode, status, code] of cases) {
    it(`${name}: ${status} ${code}, nothing stored`, async () => {
      const brand = await makeBrand();
      const state = await connectStart(brand.id);
      instagram.setFailure(scope, mode, { times: 1 });
      const res = await complete({ state, code: grant("welldsagl") });
      expect([res.status, res.json.code]).toEqual([status, code]);
      expect(await db.socialAccount.count()).toBe(0);
      expect(await db.socialCredential.count()).toBe(0);
    });
  }

  const scopeCases: Array<[string, string]> = [
    ["the insights permission", "instagram_business_basic"],
    ["the basic permission", "instagram_business_manage_insights"],
  ];
  for (const [missing, granted] of scopeCases) {
    it(`a grant without ${missing} (only ${granted}) is 422 scope_missing: no upgrade, no identity call, nothing stored`, async () => {
      instagram.setGrantedPermissions([granted]);
      const brand = await makeBrand();
      const res = await complete({ state: await connectStart(brand.id), code: grant("welldsagl") });
      expect([res.status, res.json.code]).toEqual([422, "scope_missing"]);
      expect(instagram.callsTo("upgrade")).toHaveLength(0);
      expect(instagram.callsTo("me")).toHaveLength(0);
      expect(await db.socialAccount.count()).toBe(0);
      expect(await db.socialCredential.count()).toBe(0);
    });
  }
});

describe("POST /v1/connections/complete: the same Instagram account again (AC-2.3, AC-5.6)", () => {
  async function connected(brandName = "Acme") {
    const brand = await makeBrand({ name: brandName });
    const res = await complete({ state: await connectStart(brand.id), code: grant("welldsagl") });
    expect(res.status).toBe(200);
    return { brand, id: res.json.account.id as string, version: res.json.account.version as number };
  }

  it("serialises a Reconnect behind another change of the account: the generation it writes follows the one that committed first, never the one it read before", async () => {
    const { id } = await connected();
    expect((await db.socialCredential.findUniqueOrThrow({ where: { accountId: id } })).generation).toBe(1);
    const state = await reconnectStart(id);
    let done: Promise<unknown> = Promise.resolve();
    let answer!: Awaited<ReturnType<typeof complete>>;
    await db.$transaction(async (tx) => {
      // Another completion of the same account, not committed yet: it holds the account row and has moved the generation on.
      await tx.$queryRaw`SELECT id FROM social_account WHERE id = ${id} FOR UPDATE`;
      await tx.socialCredential.update({ where: { accountId: id }, data: { generation: { increment: 1 } } });
      done = complete({ state, code: grant("welldsagl") }).then((res) => {
        answer = res;
      });
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    await done;
    expect(answer.status).toBe(200);
    expect((await db.socialCredential.findUniqueOrThrow({ where: { accountId: id } })).generation).toBe(3);
  });

  it("Reconnect gives the existing account a fresh token and keeps its brand and its history: one account row, brandKept", async () => {
    const { brand, id } = await connected();
    const media = await makeMedia(id);
    await makeMediaSnapshot(media.id);
    const run = await db.syncRun.create({ data: { id: "run-old", accountId: id, trigger: "scheduled", startedAt: new Date() } });
    const first = await db.socialCredential.findUniqueOrThrow({ where: { accountId: id } });
    await db.socialAccount.update({ where: { id }, data: { disconnectCode: "token_invalid", nextSyncAt: new Date(Date.now() + 3600_000) } });

    const res = await complete({ state: await reconnectStart(id), code: grant("welldsagl") });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ outcome: "reconnected", brandKept: true, account: { id, brand: { id: brand.id }, token: { state: "connected" } } });

    expect(await db.socialAccount.count()).toBe(1);
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ brandId: brand.id, disconnectCode: null, version: 2, connectedBy: PERSONAS.alice.sub });
    expect(row.nextSyncAt.getTime()).toBeLessThanOrEqual(Date.now());
    const second = await db.socialCredential.findUniqueOrThrow({ where: { accountId: id } });
    expect(second.generation).toBe(first.generation + 1);
    expect(Buffer.from(second.ciphertext).equals(Buffer.from(first.ciphertext))).toBe(false);
    expect(Buffer.from(second.iv).equals(Buffer.from(first.iv))).toBe(false);
    expect(await db.media.count()).toBe(1);
    expect(await db.mediaSnapshot.count()).toBe(1);
    expect((await db.syncRun.findUniqueOrThrow({ where: { id: run.id } })).id).toBe("run-old");
  });

  it("Connect on an Instagram account that is already an Operai account creates no second account and does not move its brand", async () => {
    const { brand, id } = await connected("First brand");
    const elsewhere = await makeBrand({ name: "Another brand" });
    const res = await complete({ state: await connectStart(elsewhere.id, "bob"), code: grant("welldsagl") }, "bob");
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ outcome: "connected", brandKept: true, account: { id, brand: { id: brand.id } } });
    expect(await db.socialAccount.count()).toBe(1);
  });

  it("Reconnect of a disconnected account (no credential) makes it connected again", async () => {
    const { id } = await connected();
    await db.socialCredential.delete({ where: { accountId: id } });
    await db.socialAccount.update({ where: { id }, data: { disconnectCode: "disconnected_by_user" } });
    const res = await complete({ state: await reconnectStart(id), code: grant("welldsagl") });
    expect(res.json.account.token).toMatchObject({ state: "connected", reason: null });
    expect((await db.socialCredential.findUniqueOrThrow({ where: { accountId: id } })).generation).toBe(1);
  });

  it("deletes the remembered refused metrics of that account only, so the next sync asks again (AC-5.6)", async () => {
    const { id } = await connected();
    const bystander = await makeAccount();
    await db.refusedMetric.createMany({
      data: [
        { accountId: id, productType: "STORY", metric: "profile_visits", refusedAt: new Date() },
        { accountId: id, productType: "REELS", metric: "reels_skip_rate", refusedAt: new Date() },
        { accountId: bystander.id, productType: "STORY", metric: "profile_visits", refusedAt: new Date() },
      ],
    });
    expect((await complete({ state: await reconnectStart(id), code: grant("welldsagl") })).status).toBe(200);
    expect(await db.refusedMetric.findMany({ select: { accountId: true } })).toEqual([{ accountId: bystander.id }]);
  });

  it("a new connection does not touch another account's refused metrics", async () => {
    const bystander = await makeAccount();
    await db.refusedMetric.create({ data: { accountId: bystander.id, productType: "STORY", metric: "profile_visits", refusedAt: new Date() } });
    const brand = await makeBrand();
    expect((await complete({ state: await connectStart(brand.id), code: grant("welldsagl") })).status).toBe(200);
    expect(await db.refusedMetric.count()).toBe(1);
  });

  it("follows the username Instagram reports now", async () => {
    const { id } = await connected();
    await db.socialAccount.update({ where: { id }, data: { username: "renamed_long_ago" } });
    const res = await complete({ state: await reconnectStart(id), code: grant("welldsagl") });
    expect(res.json.account.username).toBe("welldsagl");
  });
});

describe("POST /v1/connections/complete: Reconnect signed in as another account (AC-2.4, R-D19)", () => {
  async function accountX() {
    const brand = await makeBrand({ name: "Acme" });
    // X is the account of `welldsagl` (id), stored under the username Instagram last reported for it.
    const x = await db.socialAccount.create({
      data: { id: "acct-x", brandId: brand.id, platform: "instagram", platformAccountId: welldsagl.userId, username: "x_last_reported", nextSyncAt: new Date(), connectedBy: PERSONAS.admin.sub },
    });
    await seedCredential(x.id);
    return x;
  }

  it("is 409 account_mismatch carrying exactly expectedUsername, X's stored username, and nothing else new", async () => {
    const x = await accountX();
    const state = await reconnectStart(x.id);
    const res = await complete({ state, code: grant("other") });
    expect([res.status, res.json.code]).toEqual([409, "account_mismatch"]);
    expect(Object.keys(res.json).sort()).toEqual(["code", "detail", "expectedUsername", "instance", "status", "title", "type"]);
    expect(res.json.expectedUsername).toBe("x_last_reported");
    // The account the person actually signed in as is neither named nor returned.
    for (const leak of [other.username, other.userId, other.longToken, other.shortToken]) expect(res.text).not.toContain(leak);
  });

  it("leaves X untouched (row, ciphertext, generation) and creates no account for the other", async () => {
    const x = await accountX();
    const state = await reconnectStart(x.id);
    const guarded = ["brand", "social_account", "social_credential", "refused_metric", "media"] as const;
    const before = await hashTables(guarded);
    const credentialBefore = await db.socialCredential.findUniqueOrThrow({ where: { accountId: x.id } });
    await db.refusedMetric.create({ data: { accountId: x.id, productType: "STORY", metric: "profile_visits", refusedAt: new Date() } });
    const beforeWithMetric = await hashTables(guarded);
    expect(beforeWithMetric).not.toEqual(before);

    const res = await complete({ state, code: grant("other") });
    expect(res.status).toBe(409);
    expect(await hashTables(guarded)).toEqual(beforeWithMetric);
    const credentialAfter = await db.socialCredential.findUniqueOrThrow({ where: { accountId: x.id } });
    expect(Buffer.from(credentialAfter.ciphertext).equals(Buffer.from(credentialBefore.ciphertext))).toBe(true);
    expect(credentialAfter.generation).toBe(credentialBefore.generation);
    expect(await db.socialAccount.count()).toBe(1);
    expect(await tableHash("social_credential")).toBe((await hashTables(["social_credential"]))["social_credential"]!);
    // The attempt is spent: the mismatch cannot be retried with the same state.
    expect((await complete({ state, code: grant("welldsagl") })).json.code).toBe("oauth_state_invalid");
  });
});
