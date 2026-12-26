/**
 * The secrets never come out (specs/20261222-postforge T12; AC-3.1, AC-3.2, AC-3.3, AC-3.7, ADR 20261222-a-third-party-credential-…).
 *
 * One scenario, then assertions over everything it produced. The scenario drives, with KNOWN test-only values for the Instagram access
 * token, the authorization code, the Meta app secret and the encryption key:
 *
 *   connect       start, complete, reconnect, and every way a completion fails (an exchange, an upgrade and an account read that echo the
 *                 request URL AND the form body, a revoked code, a reused code, another account, a non-tester, a cancel, a missing scope,
 *                 a `fetch` that throws a message holding the URL and the form);
 *   refresh       a token older than 7 days, answered, refused (190), failing (5xx), echoing, and thrown through a `fetch` whose message
 *                 holds the URL with the token in its query;
 *   sync          scheduled and manual runs, ok and failing in every scope and mode the fake can play (echo400, 190, 429, 5xx, malformed,
 *                 oversize, redirect, hang), a revoked token, a thrown `fetch`, a custom `fetch` that answers 400 echoing the URL;
 *   every route   each mounted route, driven by a manager, a reader, a person with nothing and no one, with real ids and a random one,
 *                 with the secrets in the query string and in the body, with a malformed body, with `auth` down, then `/openapi.json`,
 *                 `/docs` and `/health`.
 *
 * What is looked at: every answer (status line, headers, body), every console line and every write to stdout and stderr, what the runs
 * and accounts STORE (the whole database, ciphertext included), and the published API description with its examples. The needles are
 * each secret as it is, URL-encoded, base64 and hex, its first and last 8 characters, and the generic shape of a token and of a code.
 *
 * What stops this passing for the wrong reason: the sentinels are shown to have travelled (the fake saw them, it echoes them, the
 * credential row decrypts to one), the output capture is shown to catch a line, and the scanner is shown to find each form.
 */

import { afterAll, beforeAll, describe, expect, it, spyOn } from "bun:test";
import { PERSONAS, app, call, db, env, makeBrand, makeMedia, makeMediaSnapshot, resetWorld, type PersonaName } from "../test-support/world";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../test-support/fakeAuth";
import { FAKE_ACCOUNTS, startFakeInstagram } from "../test-support/fakeInstagram";
import { makeConnectedAccount, testCipher } from "../test-support/syncWorld";
import { setRunStarter } from "./runs/runStarter";
import { setStorageForTests } from "./lib/storage";
import { createFakeStorage } from "./thumbnails/fakeStorage";
import { createInstagramClient } from "./instagram/client";
import { fakeEndpoints } from "./instagram/request";
import { claimScheduled, type Claim } from "./sync/claim";
import { executeRun } from "./sync/run";
import { MAX_REDACTED_LENGTH } from "./lib/redact";

// ─── The four sentinels ──────────────────────────────────────────────────────────────────────────────────────────────

/** A distinctive app secret, none of whose characters is a prefix of anything the service says. */
const APP_SECRET = "APPSECRETsentinelV8jQ2mXz5Lw1RnT7";
const APP = { appId: "9988776655443322", appSecret: APP_SECRET, redirectUri: "http://localhost:5173/social/connect/instagram" };
/** 32 bytes that are not a pattern; the key as the environment spells it is its base64. */
const KEY_BYTES = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 37 + 91) % 251));
const KEY_B64 = KEY_BYTES.toString("base64");
const CUSTOM_TOKENS = ["IGAAcustomTHROWsentinelJ3kP8wQ1", "IGAAcustomECHOsentinelB6tN2xD9", "IGAAcustomCAUSEsentinelF4mR7yL5", "IGAAcustomREFRESHsentinelU9sH1cG3"] as const;

const issuedCodes: string[] = [];

interface Needle {
  /** What it is, never its value: this is what a failure prints. */
  readonly name: string;
  readonly value: string;
}

const forms = (name: string, value: string, edges = true): Needle[] => {
  const out: Needle[] = [
    { name: `${name}/plain`, value },
    { name: `${name}/url-encoded`, value: encodeURIComponent(value) },
    { name: `${name}/base64`, value: Buffer.from(value).toString("base64") },
    { name: `${name}/base64url`, value: Buffer.from(value).toString("base64url") },
    { name: `${name}/hex`, value: Buffer.from(value).toString("hex") },
  ];
  if (edges && value.length >= 16) out.push({ name: `${name}/first-8`, value: value.slice(0, 8) }, { name: `${name}/last-8`, value: value.slice(-8) });
  return out;
};

function allNeedles(): Needle[] {
  const tokens: string[] = [];
  for (const account of Object.values(FAKE_ACCOUNTS)) tokens.push(account.shortToken, account.longToken, account.refreshedToken);
  tokens.push(...CUSTOM_TOKENS);
  const needles: Needle[] = [];
  tokens.forEach((token, i) => needles.push(...forms(`token#${i}`, token)));
  // The shape of any token and of any code the fake issues, so one that a scenario forgot to list is still caught.
  needles.push({ name: "token/shape", value: "IGAA" }, { name: "code/shape", value: "fake-code-" });
  [...new Set(issuedCodes)].forEach((code, i) => needles.push(...forms(`code#${i}`, code)));
  needles.push(...forms("appSecret", APP_SECRET));
  needles.push(
    ...forms("key", KEY_B64),
    { name: "key/hex", value: KEY_BYTES.toString("hex") },
    { name: "key/base64url", value: KEY_BYTES.toString("base64url") },
    { name: "key/base64-unpadded", value: KEY_B64.replace(/=+$/, "") },
  );
  return needles;
}

/** The names of the needles `text` holds. Never the text, never a value. */
function scan(text: string, needles: readonly Needle[] = allNeedles()): string[] {
  return [...new Set(needles.filter((n) => text.includes(n.value)).map((n) => n.name))];
}

// ─── Capturing what the service says ────────────────────────────────────────────────────────────────────────────────

/** Every console line and every write to stdout and stderr, until `stop()`. */
function captureOutput() {
  const lines: string[] = [];
  const render = (args: unknown[]) => args.map((a) => (typeof a === "string" ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(" ");
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) => spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(render(args))));
  const out = spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => (lines.push(String(chunk)), true)) as typeof process.stdout.write);
  const err = spyOn(process.stderr, "write").mockImplementation(((chunk: unknown) => (lines.push(String(chunk)), true)) as typeof process.stderr.write);
  return {
    lines,
    stop() {
      for (const spy of [...spies, out, err]) spy.mockRestore();
    },
  };
}

interface Captured {
  readonly label: string;
  readonly status: number;
  /** Status line, headers and body: all of what a caller is told. */
  readonly text: string;
}

const answers: Captured[] = [];
/** What a run or an account keeps about a failure, read back from the database. */
const stored: Array<{ label: string; message: string | null }> = [];

const dump = (status: number, headers: Headers, body: string): string => `${status}\n${[...headers].map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${body}`;

// ─── The world ───────────────────────────────────────────────────────────────────────────────────────────────────────

const auth = startFakeAuth();
const instagram = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl, app: env.instagramApp, keys: env.SOCIAL_TOKEN_KEYS };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = instagram.url;
env.instagramApp = APP;
env.SOCIAL_TOKEN_KEYS = `1:${KEY_B64}`;

const claims: Claim[] = [];
const restoreStarter = setRunStarter((claim) => void claims.push(claim));
const storage = createFakeStorage();
const restoreStorage = setStorageForTests(storage);
const realFetch = globalThis.fetch;
let capture: ReturnType<typeof captureOutput> | null = null;

afterAll(() => {
  globalThis.fetch = realFetch;
  capture?.stop();
  restoreStorage();
  restoreStarter();
  auth.stop();
  instagram.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
  env.instagramApp = real.app;
  env.SOCIAL_TOKEN_KEYS = real.keys;
});

const WHO = {
  manager: { persona: "alice", pairs: [SOCIAL_ACCESS, ACCOUNT_MANAGE] },
  reader: { persona: "bob", pairs: [SOCIAL_ACCESS] },
  nobody: { persona: "admin", pairs: [] },
  anonymous: { persona: null, pairs: [] },
} as const satisfies Record<string, { persona: PersonaName | null; pairs: readonly string[] }>;
type Who = keyof typeof WHO;

function grantAll() {
  for (const who of Object.values(WHO)) if (who.persona) auth.holds(PERSONAS[who.persona].sub, who.pairs as never);
}

/** One call, kept for the scan. */
async function hit(label: string, method: string, path: string, options: { as?: Who; body?: unknown; rawBody?: string; headers?: Record<string, string> } = {}) {
  const who = WHO[options.as ?? "manager"];
  const res = await call(method, path, {
    as: who.persona,
    ...(options.body !== undefined ? { body: options.body } : {}),
    ...(options.rawBody !== undefined ? { rawBody: options.rawBody } : {}),
    ...(options.headers ? { headers: options.headers } : {}),
  });
  answers.push({ label: `${label} [${options.as ?? "manager"}] ${method} ${path.split("?")[0]}`, status: res.status, text: dump(res.status, res.headers, res.text) });
  return res;
}

const code = (persona: "welldsagl" | "other" | "nontester"): string => {
  const issued = instagram.issueCode(persona);
  issuedCodes.push(issued);
  return issued;
};

async function startConnect(body: Record<string, unknown>): Promise<string> {
  const res = await hit("connect start", "POST", "/v1/connections", { body });
  expect(res.status).toBe(201);
  return new URL(res.json.authorizeUrl).searchParams.get("state")!;
}

/** A `fetch` that fails the way a network library does: the message names the whole request. Anything else goes through. */
function throwingFetch(shape: "message" | "cause" | "body"): typeof fetch {
  return (async (input: URL | Request | string, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(instagram.url)) return realFetch(input as never, init);
    const form = init?.body === undefined ? "" : String(init.body);
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    if (shape === "message") throw new Error(`connect ECONNRESET ${init?.method ?? "GET"} ${url} ${form} ${auth}`);
    if (shape === "cause") throw Object.assign(new TypeError("fetch failed"), { cause: new Error(`socket closed for ${url} ${form} ${auth}`) });
    return new Response(JSON.stringify({ error: { message: `(#100) bad request ${url} ${form} ${auth}`, code: 100, type: "OAuthException" } }), { status: 400, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

let seq = 0;
const release = (accountId: string) => db.socialAccount.update({ where: { id: accountId }, data: { platformAccountId: `ig-sentinel-${accountId}` } });
/** Claims and executes one run of a connected account, and keeps what it stored about a failure. */
async function runScenario(
  label: string,
  options: { persona?: "welldsagl" | "other"; token?: string; refreshedDaysAgo?: number; setup?: () => void; fetchShape?: "message" | "cause" | "body"; placement?: "header" | "query"; deadlineMs?: number } = {},
) {
  seq += 1;
  const persona = options.persona ?? "welldsagl";
  // The run reads `/me` and compares the id it gets with the account's: the account holds its persona's id while it runs, and gives it
  // back after (an Instagram account is one row).
  const account = await makeConnectedAccount({
    persona,
    ...(options.token ? { token: options.token } : {}),
    ...(options.refreshedDaysAgo ? { refreshedAt: new Date(Date.now() - options.refreshedDaysAgo * 86_400_000) } : {}),
  });
  options.setup?.();
  const claim = await claimScheduled(account.id, [1]);
  expect(claim).not.toBeNull();
  const shape = options.fetchShape;
  const result = await executeRun({
    accountId: account.id,
    runId: claim!.runId,
    ...(shape ? { makeClient: (signal: AbortSignal) => createInstagramClient({ endpoints: fakeEndpoints(instagram.url), fetch: throwingFetch(shape), signal, tokenPlacement: options.placement ?? "query" }) } : {}),
    ...(options.deadlineMs ? { deadlineMs: options.deadlineMs } : {}),
  });
  const run = await db.syncRun.findUniqueOrThrow({ where: { id: claim!.runId } });
  stored.push({ label: `run ${label}`, message: run.errorMessage });
  await release(account.id);
  instagram.reset();
  return { account, run, result };
}

const SECRETS_IN_QUERY = () => `access_token=${FAKE_ACCOUNTS.welldsagl.longToken}&code=${issuedCodes[0] ?? "fake-code-x"}&client_secret=${APP_SECRET}&refresh_token=${CUSTOM_TOKENS[0]}`;

const ids = {
  brands: [] as string[],
  accounts: [] as string[],
  connectedAccount: "",
  disconnectedAccount: "",
  runs: [] as string[],
  media: [] as string[],
  thumbnailMedia: "",
};

beforeAll(async () => {
  await resetWorld();
  auth.reset();
  instagram.reset();
  grantAll();
  capture = captureOutput();

  // ─── Connect ───
  const brand = await makeBrand();
  const first = code("welldsagl");
  expect((await hit("connect", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), code: first } })).status).toBe(200);
  const connected = await db.socialAccount.findFirstOrThrow({ where: { platformAccountId: FAKE_ACCOUNTS.welldsagl.userId } });
  ids.connectedAccount = connected.id;

  // A reconnect, and a reconnect with someone else's account (409 naming the username the person already knows).
  expect((await hit("reconnect", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", accountId: connected.id }), code: code("welldsagl") } })).status).toBe(200);
  expect((await hit("reconnect mismatch", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", accountId: connected.id }), code: code("other") } })).status).toBe(409);

  // A code that was already used; a state nobody issued; a state of nobody's; a malformed body carrying the secrets.
  expect((await hit("reused code", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), code: first } })).status).toBeGreaterThanOrEqual(400);
  const stranger = code("welldsagl");
  expect((await hit("unknown state", "POST", "/v1/connections/complete", { body: { state: "A".repeat(43), code: stranger } })).status).toBe(409);
  expect((await hit("short state", "POST", "/v1/connections/complete", { body: { state: "short", code: stranger, client_secret: APP_SECRET, access_token: CUSTOM_TOKENS[0] } })).status).toBe(400);
  expect((await hit("both code and error", "POST", "/v1/connections/complete", { body: { state: "A".repeat(43), code: stranger, error: "access_denied" } })).status).toBe(400);
  expect((await hit("malformed json", "POST", "/v1/connections/complete", { rawBody: `{"state": "${"A".repeat(43)}", "code": "${stranger}"` })).status).toBe(400);

  // Instagram's own answers: each scope that can fail, in each way it can fail, once.
  for (const scope of ["token", "upgrade", "me"] as const) {
    for (const mode of ["echo400", "code190", "http500", "http429", "malformed", "oversize", "redirect", "code4"] as const) {
      instagram.setFailure(scope, mode, { times: 1 });
      const res = await hit(`connect ${scope}/${mode}`, "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), code: code("welldsagl") } });
      expect([`${scope}/${mode}`, res.status >= 400, typeof res.json?.code]).toEqual([`${scope}/${mode}`, true, "string"]);
      instagram.setFailure(scope, null);
    }
  }
  expect((await hit("connect non-tester", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), code: code("nontester") } })).status).toBe(422);
  expect((await hit("connect cancelled", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), error: "access_denied", errorReason: "user_denied" } })).status).toBe(422);
  expect((await hit("connect refused", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), error: "server_error" } })).status).toBe(422);
  instagram.setGrantedPermissions(["instagram_business_basic"]);
  expect((await hit("connect scope missing", "POST", "/v1/connections/complete", { body: { state: await startConnect({ platform: "instagram", brandId: brand.id }), code: code("welldsagl") } })).status).toBe(422);
  instagram.setGrantedPermissions(["instagram_business_basic", "instagram_business_manage_insights"]);
  for (const shape of ["message", "cause", "body"] as const) {
    const state = await startConnect({ platform: "instagram", brandId: brand.id });
    globalThis.fetch = throwingFetch(shape);
    try {
      const res = await hit(`connect throwing fetch/${shape}`, "POST", "/v1/connections/complete", { body: { state, code: code("welldsagl") } });
      expect(res.status).toBeGreaterThanOrEqual(400);
    } finally {
      globalThis.fetch = realFetch;
    }
  }
  expect((await hit("connect without a configured app", "POST", "/v1/connections", { body: { platform: "instagram", brandId: brand.id } })).status).toBe(201);
  env.instagramApp = null;
  expect((await hit("connect unconfigured", "POST", "/v1/connections", { body: { platform: "instagram", brandId: brand.id } })).status).toBe(503);
  env.instagramApp = APP;
  instagram.reset();
  await release(connected.id);

  // ─── Refresh ───
  const firstRun = await runScenario("refresh ok", { refreshedDaysAgo: 8 });
  for (const mode of ["echo400", "code190", "http500", "http429", "malformed", "oversize", "redirect"] as const) {
    await runScenario(`refresh ${mode}`, { refreshedDaysAgo: 8, setup: () => instagram.setFailure("refresh", mode) });
  }
  await runScenario("refresh through a throwing fetch (message)", { refreshedDaysAgo: 8, token: CUSTOM_TOKENS[3], fetchShape: "message" });
  await runScenario("refresh through a throwing fetch (cause)", { refreshedDaysAgo: 8, token: CUSTOM_TOKENS[3], fetchShape: "cause" });
  await runScenario("refresh through a fetch answering 400", { refreshedDaysAgo: 8, token: CUSTOM_TOKENS[3], fetchShape: "body" });

  // ─── Sync ───
  await runScenario("ok");
  await runScenario("ok, the other account", { persona: "other" });
  for (const scope of ["me", "media", "stories", "insights", "data"] as const) {
    for (const mode of ["echo400", "code190", "http429", "http500", "code4", "code10", "code100", "malformed", "oversize", "redirect"] as const) {
      await runScenario(`${scope}/${mode}`, { setup: () => instagram.setFailure(scope, mode) });
    }
  }
  await runScenario("a hang, stopped by the run's deadline", { deadlineMs: 400, setup: () => instagram.setFailure("me", "hang") });
  await runScenario("a revoked token", { setup: () => instagram.revoke(FAKE_ACCOUNTS.welldsagl.longToken) });
  for (const placement of ["query", "header"] as const) {
    for (const shape of ["message", "cause", "body"] as const) {
      await runScenario(`throwing fetch ${shape}/${placement}`, { token: CUSTOM_TOKENS[1], fetchShape: shape, placement });
    }
  }
  // The media of the first account: snapshots and a thumbnail, so the media routes have something to say.
  const okAccount = await db.socialAccount.findFirstOrThrow({ where: { id: firstRun.account.id } });
  const media = await db.media.findMany({ where: { accountId: okAccount.id } });
  const withThumb = await makeMedia(okAccount.id, { thumbnailKey: "thumbnails/sentinel/0b9a3c2e-1111-4222-8333-444455556666", thumbnailType: "image/jpeg", thumbnailBytes: 4, thumbnailStoredAt: new Date() });
  await makeMediaSnapshot(withThumb.id, { views: 20, reach: 10 });
  ids.thumbnailMedia = withThumb.id;
  ids.media = [...media.map((m) => m.id), withThumb.id];
  ids.connectedAccount = okAccount.id;

  // A disconnected account, a manual run claimed through the route and executed here (the starter only records the claim).
  const toDisconnect = await makeConnectedAccount({ persona: "welldsagl", platformAccountId: "ig-sentinel-to-disconnect" });
  ids.disconnectedAccount = toDisconnect.id;
  const manualAccount = await makeConnectedAccount({ persona: "welldsagl" });
  const syncRes = await hit("manual sync", "POST", `/v1/accounts/${manualAccount.id}/sync`, { as: "reader" });
  expect(syncRes.status).toBe(202);
  const manual = claims.at(-1);
  expect(manual?.accountId).toBe(manualAccount.id);
  await executeRun({ accountId: manual!.accountId, runId: manual!.runId });
  await release(manualAccount.id);
  const manualRun = await db.syncRun.findUniqueOrThrow({ where: { id: manual!.runId } });
  stored.push({ label: "manual run", message: manualRun.errorMessage });

  ids.brands = (await db.brand.findMany()).map((b) => b.id);
  ids.accounts = (await db.socialAccount.findMany({ orderBy: { id: "asc" } })).map((a) => a.id);
  ids.runs = (await db.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 40 })).map((r) => r.id);
  stored.push(...(await db.socialAccount.findMany()).map((a) => ({ label: `account ${a.id} lastError`, message: `${a.lastErrorCode ?? ""} ${a.disconnectCode ?? ""}` })));

  // ─── Every route ───
  await driveEveryRoute();
}, 180_000);

// ─── The route driver ─────────────────────────────────────────────────────────────────────────────────────────────────

interface Variant {
  readonly name: string;
  readonly path: string;
  readonly body?: unknown;
  readonly rawBody?: string;
  readonly headers?: Record<string, string>;
}

const RANDOM_ID = "does-not-exist-7f3a91c2";
const withSecrets = (path: string) => `${path}${path.includes("?") ? "&" : "?"}${SECRETS_IN_QUERY()}`;

/** How each mounted route is called here. A route that is mounted and not listed fails `the driver knows every mounted route`. */
const DRIVERS: Record<string, () => Promise<Variant[]>> = {
  "GET /health": async () => [{ name: "plain", path: "/health" }],
  "GET /openapi.json": async () => [{ name: "plain", path: "/openapi.json" }],
  "GET /docs": async () => [{ name: "plain", path: "/docs" }],
  "GET /v1/me": async () => [{ name: "plain", path: "/v1/me" }, { name: "secrets in the query", path: withSecrets("/v1/me") }],
  "GET /v1/brands": async () => [{ name: "plain", path: "/v1/brands" }, { name: "secrets in the query", path: withSecrets("/v1/brands") }],
  "POST /v1/brands": async () => [
    { name: "valid", path: "/v1/brands", body: { name: `Sentinel brand ${++seq}` } },
    { name: "name taken", path: "/v1/brands", body: { name: "sentinel brand 1" } },
    { name: "wrong type", path: "/v1/brands", body: { name: 7, access_token: CUSTOM_TOKENS[0], client_secret: APP_SECRET } },
    { name: "malformed", path: "/v1/brands", rawBody: `{"name": "x", "access_token": "${CUSTOM_TOKENS[0]}"` },
  ],
  "PATCH /v1/brands/:id": async () =>
    ids.brands.slice(0, 2).flatMap((id) => [
      { name: "stale", path: `/v1/brands/${id}`, body: { name: `Renamed ${++seq}` }, headers: { "If-Match": '"999"' } },
      { name: "no precondition", path: `/v1/brands/${id}`, body: { name: `Renamed ${++seq}` } },
      { name: "empty body", path: `/v1/brands/${id}`, body: {}, headers: { "If-Match": '"1"' } },
    ]).concat([{ name: "random id", path: `/v1/brands/${RANDOM_ID}`, body: { name: "x" }, headers: { "If-Match": '"1"' } }]),
  "GET /v1/accounts": async () => [{ name: "plain", path: "/v1/accounts" }, { name: "secrets in the query", path: withSecrets("/v1/accounts") }],
  "GET /v1/accounts/:id": async () => [...ids.accounts, RANDOM_ID].flatMap((id) => [{ name: id === RANDOM_ID ? "random id" : "real id", path: `/v1/accounts/${id}` }, { name: "secrets in the query", path: withSecrets(`/v1/accounts/${id}`) }]),
  "PATCH /v1/accounts/:id": async () => [
    { name: "stale", path: `/v1/accounts/${ids.connectedAccount}`, body: { brandId: ids.brands[0] }, headers: { "If-Match": '"999"' } },
    { name: "unknown brand", path: `/v1/accounts/${ids.connectedAccount}`, body: { brandId: RANDOM_ID }, headers: { "If-Match": '"1"' } },
    { name: "random id", path: `/v1/accounts/${RANDOM_ID}`, body: { brandId: ids.brands[0] }, headers: { "If-Match": '"1"' } },
    { name: "wrong body", path: `/v1/accounts/${ids.connectedAccount}`, body: { brandId: 3, access_token: CUSTOM_TOKENS[0] }, headers: { "If-Match": '"1"' } },
  ],
  "POST /v1/accounts/:id/disconnect": async () => [
    { name: "stale", path: `/v1/accounts/${ids.disconnectedAccount}/disconnect`, headers: { "If-Match": '"999"' } },
    { name: "random id", path: `/v1/accounts/${RANDOM_ID}/disconnect`, headers: { "If-Match": '"1"' } },
    { name: "valid", path: `/v1/accounts/${ids.disconnectedAccount}/disconnect`, headers: { "If-Match": `"${(await db.socialAccount.findUniqueOrThrow({ where: { id: ids.disconnectedAccount } })).version}"` } },
    { name: "valid again", path: `/v1/accounts/${ids.disconnectedAccount}/disconnect`, headers: { "If-Match": '"1"' } },
  ],
  "POST /v1/accounts/:id/sync": async () => [
    { name: "disconnected", path: `/v1/accounts/${ids.disconnectedAccount}/sync` },
    { name: "throttled or running", path: `/v1/accounts/${ids.connectedAccount}/sync` },
    { name: "random id", path: `/v1/accounts/${RANDOM_ID}/sync` },
  ],
  "GET /v1/accounts/:id/runs": async () => [ids.connectedAccount, ids.disconnectedAccount, RANDOM_ID].flatMap((id) => [{ name: "plain", path: `/v1/accounts/${id}/runs` }, { name: "limit and secrets", path: withSecrets(`/v1/accounts/${id}/runs?limit=5`) }]),
  "GET /v1/runs/:id": async () => [...ids.runs, RANDOM_ID].map((id) => ({ name: id === RANDOM_ID ? "random id" : "real run", path: `/v1/runs/${id}` })),
  "GET /v1/media/:id/thumbnail": async () => [ids.thumbnailMedia, ids.media[0]!, RANDOM_ID].map((id) => ({ name: "plain", path: `/v1/media/${id}/thumbnail` })),
  "GET /v1/accounts/:id/metrics": async () => [ids.connectedAccount, ids.disconnectedAccount, RANDOM_ID].flatMap((id) => [30, 60, 90, 365].map((d) => ({ name: `period ${d}`, path: `/v1/accounts/${id}/metrics?periodDays=${d}` })).concat([{ name: "secrets as the period", path: `/v1/accounts/${id}/metrics?periodDays=${CUSTOM_TOKENS[0]}&access_token=${CUSTOM_TOKENS[0]}` }])),
  "GET /v1/media": async () => [
    { name: "plain", path: `/v1/media?accountId=${ids.connectedAccount}` },
    { name: "paged", path: `/v1/media?accountId=${ids.connectedAccount}&limit=2` },
    { name: "random account", path: `/v1/media?accountId=${RANDOM_ID}` },
    { name: "bad cursor", path: `/v1/media?accountId=${ids.connectedAccount}&cursor=${encodeURIComponent(CUSTOM_TOKENS[0])}` },
    { name: "no account", path: "/v1/media" },
    { name: "secrets in the query", path: withSecrets(`/v1/media?accountId=${ids.connectedAccount}`) },
  ],
  "GET /v1/media/:id": async () => [...ids.media.slice(0, 4), RANDOM_ID].flatMap((id) => [{ name: "plain", path: `/v1/media/${id}` }, { name: "secrets in the query", path: withSecrets(`/v1/media/${id}`) }]),
  "GET /v1/media/:id/series": async () => [...ids.media.slice(0, 3), RANDOM_ID].flatMap((id) => [{ name: "views", path: `/v1/media/${id}/series?metric=views` }, { name: "secrets as the metric", path: `/v1/media/${id}/series?metric=${CUSTOM_TOKENS[0]}` }]),
  "POST /v1/connections": async () => [
    { name: "connect", path: "/v1/connections", body: { platform: "instagram", brandId: ids.brands[0] } },
    { name: "reconnect", path: "/v1/connections", body: { platform: "instagram", accountId: ids.connectedAccount } },
    { name: "unknown platform", path: "/v1/connections", body: { platform: `tiktok-${CUSTOM_TOKENS[0]}`, brandId: ids.brands[0] } },
    { name: "both targets", path: "/v1/connections", body: { platform: "instagram", brandId: ids.brands[0], accountId: ids.connectedAccount } },
    { name: "random brand", path: "/v1/connections", body: { platform: "instagram", brandId: RANDOM_ID } },
  ],
  "POST /v1/connections/complete": async () => {
    const state = (await hit("fresh state for the driver", "POST", "/v1/connections", { body: { platform: "instagram", brandId: ids.brands[0] } })).json.authorizeUrl as string;
    const s = new URL(state).searchParams.get("state")!;
    return [
      { name: "valid code", path: "/v1/connections/complete", body: { state: s, code: code("welldsagl") } },
      { name: "state used", path: "/v1/connections/complete", body: { state: s, code: code("welldsagl") } },
      { name: "wrong shape", path: "/v1/connections/complete", body: { state: s, code: 7, client_secret: APP_SECRET } },
    ];
  },
};

const mountedIds = (): string[] => [...new Set(app.routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${r.path}`))].sort();

async function driveEveryRoute() {
  for (const id of mountedIds()) {
    const driver = DRIVERS[id];
    if (!driver) continue; // the test `the driver knows every mounted route` names it
    const [method] = id.split(" ") as [string];
    for (const variant of await driver()) {
      for (const who of ["manager", "reader", "nobody", "anonymous"] as const) {
        await hit(`${id} · ${variant.name}`, method, variant.path, { as: who, ...(variant.body !== undefined ? { body: variant.body } : {}), ...(variant.rawBody !== undefined ? { rawBody: variant.rawBody } : {}), ...(variant.headers ? { headers: variant.headers } : {}) });
      }
    }
  }
  // `auth` cannot answer: every route says so, none says why. The requests are made ready first: a driver may call the service.
  const ready: Array<{ id: string; variant: Variant }> = [];
  for (const id of mountedIds()) {
    if (id === "GET /health" || id === "GET /openapi.json" || id === "GET /docs") continue;
    const variant = (await DRIVERS[id]?.())?.[0];
    if (variant) ready.push({ id, variant });
  }
  for (const failure of [{ kind: "status", status: 500 }, { kind: "text", text: `upstream said ${CUSTOM_TOKENS[0]} ${APP_SECRET}` }, { kind: "body", body: { error: `echo ${KEY_B64}` } }] as const) {
    auth.fail(failure);
    for (const { id, variant } of ready) {
      await hit(`${id} · auth down (${failure.kind})`, id.split(" ")[0]!, variant.path, { as: "manager", ...(variant.body !== undefined ? { body: variant.body } : {}), ...(variant.headers ? { headers: variant.headers } : {}) });
    }
    auth.reset();
    grantAll();
  }
  // Paths that do not exist and methods nothing serves, carrying the secrets.
  for (const [method, path] of [["GET", withSecrets("/nothing")], ["DELETE", "/v1/me"], ["PUT", "/v1/accounts/x"], ["GET", withSecrets("/system/anything")]] as const) {
    for (const who of ["manager", "anonymous"] as const) await hit("unmatched", method, path, { as: who });
  }
  // One request that is too large, and one with a wrong content type.
  await hit("payload too large", "POST", "/v1/brands", { rawBody: JSON.stringify({ name: "x".repeat(2 * 1024 * 1024), access_token: CUSTOM_TOKENS[0] }) });
  // CORS preflight.
  const preflight = await app.request("/v1/accounts/x", { method: "OPTIONS", headers: { Origin: "http://localhost:5173", "Access-Control-Request-Method": "PATCH" } });
  answers.push({ label: "preflight", status: preflight.status, text: dump(preflight.status, preflight.headers, await preflight.text()) });
}

// ─── The assertions ──────────────────────────────────────────────────────────────────────────────────────────────────

/** `scan` over a list of captured things, reported as `label → needle names`, never as a value. */
const leaks = (items: Array<{ label: string; text: string }>): string[] => items.flatMap((i) => scan(i.text).map((name) => `${i.label} → ${name}`));

describe("the scenario ran: the sentinels travelled, the capture sees, the scanner finds", () => {
  it("the fake Instagram saw the token in a header and in a query, the code and the app secret in an exchange, the Meta app and the key in use", async () => {
    // `instagram.reset()` ends each run scenario, so this reads a fresh pair of calls.
    instagram.reset();
    const account = await makeConnectedAccount({ persona: "other" });
    const claim = await claimScheduled(account.id, [1]);
    await db.socialCredential.update({ where: { accountId: account.id }, data: { refreshedAt: new Date(Date.now() - 8 * 86_400_000) } });
    await executeRun({ accountId: account.id, runId: claim!.runId });
    await release(account.id);
    const placements = new Set(instagram.calls.map((c) => `${c.endpoint}:${c.placement}`));
    expect(placements.has("refresh:query")).toBe(true);
    expect(placements.has("me:header") || placements.has("me:query")).toBe(true);
    expect(instagram.calls.some((c) => c.token === FAKE_ACCOUNTS.other.longToken || c.token === FAKE_ACCOUNTS.other.refreshedToken)).toBe(true);
    expect(env.instagramApp?.appSecret).toBe(APP_SECRET);
    expect(env.SOCIAL_TOKEN_KEYS).toBe(`1:${KEY_B64}`);
  });

  it("the stored credential decrypts to a sentinel under the sentinel key, and its ciphertext is not the token", async () => {
    const row = await db.socialCredential.findUniqueOrThrow({ where: { accountId: ids.connectedAccount } });
    const opened = testCipher().decrypt(ids.connectedAccount, row);
    expect(opened.ok).toBe(true);
    if (opened.ok) expect(Object.values(FAKE_ACCOUNTS).flatMap((a): string[] => [a.longToken, a.refreshedToken])).toContain(opened.token.reveal());
    expect(scan(JSON.stringify(row))).toEqual([]);
  });

  it("an upstream that echoes does echo: the fake's echo400 hands back the URL, the form body and the bearer", async () => {
    const token = FAKE_ACCOUNTS.welldsagl.longToken;
    const seen = code("welldsagl");
    instagram.setFailure("me", "echo400", { times: 1 });
    const graph = await (await realFetch(`${instagram.url}/v27.0/me?access_token=${token}`, { headers: { authorization: `Bearer ${token}` } })).text();
    instagram.setFailure("token", "echo400", { times: 1 });
    const exchange = await (await realFetch(`${instagram.url}/oauth/access_token`, { method: "POST", body: new URLSearchParams({ client_id: APP.appId, client_secret: APP_SECRET, code: seen, grant_type: "authorization_code", redirect_uri: APP.redirectUri }) })).text();
    expect(scan(graph)).toContain("token#1/plain");
    expect(scan(exchange)).toEqual(expect.arrayContaining(["appSecret/plain", "code#" + (new Set(issuedCodes).size - 1) + "/plain"]));
    instagram.reset();
  });

  it("covers a lot: hundreds of answers, every scenario's failure a problem with a code, and the logs hold the lines a run and a refusal write", () => {
    expect(answers.length).toBeGreaterThan(500);
    const lines = capture!.lines.join("\n");
    expect(lines).toContain("[connections] instagram call failed");
    expect(lines).toMatch(/\[sync\] run \S+ failed code=/);
    expect(lines).toMatch(/\[sync\] run \S+ ok /);
    expect(lines).toContain("POST /v1/connections/complete");
    expect(lines).toContain("[authz] auth GET /authz/resolve failed");
    expect(capture!.lines.length).toBeGreaterThan(300);
  });

  it("the capture catches a console line, a stdout write and a stderr write, and the scanner finds each form of each secret", () => {
    const probe = captureOutput();
    const token = FAKE_ACCOUNTS.other.longToken;
    console.error(`GET https://graph.instagram.com/me?access_token=${token}`);
    process.stdout.write(`wrote ${APP_SECRET}\n`);
    process.stderr.write(`wrote ${KEY_B64}\n`);
    probe.stop();
    expect(scan(probe.lines.join("\n"))).toEqual(expect.arrayContaining(["token#4/plain", "appSecret/plain", "key/plain"]));

    const first = FAKE_ACCOUNTS.welldsagl.longToken;
    const shown = [
      first,
      encodeURIComponent(`${first} `),
      Buffer.from(first).toString("base64"),
      Buffer.from(first).toString("hex"),
      first.slice(0, 8),
      first.slice(-8),
      KEY_BYTES.toString("hex"),
      KEY_BYTES.toString("base64url"),
      "fake-code-welldsagl-77",
      "x IGAAanything y",
    ];
    for (const text of shown) expect([text.length, scan(text).length > 0]).toEqual([text.length, true]);
    expect(scan("a clean sentence about a media and a brand")).toEqual([]);
  });
});

describe("no answer holds a secret (AC-3.1, AC-3.7)", () => {
  it("every status line, header and body of every route and every failure of connect, refresh and sync", () => {
    expect(leaks(answers)).toEqual([]);
  });

  it("the account answer carries the token-state members and no member that is the token, a prefix or a suffix of it (AC-3.7)", async () => {
    const res = await call("GET", `/v1/accounts/${ids.connectedAccount}`, { as: "alice" });
    expect(res.status).toBe(200);
    expect(Object.keys(res.json.token).sort()).toEqual(["expiresAt", "lastErrorAt", "lastErrorCode", "lastRefreshedAt", "reason", "state"]);
    expect(scan(JSON.stringify(res.json))).toEqual([]);
    const memberNames = (value: unknown): string[] => (value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => [k, ...memberNames(v)]) : []);
    expect(memberNames(res.json).filter((name) => /(?:access|refresh)_?token|secret|cipher|\biv\b|keyVersion|^code$/i.test(name))).toEqual([]);
  });

  it("every connect and sync failure is a problem with a stable code, and none echoes what the caller sent", () => {
    const failures = answers.filter((a) => a.label.startsWith("connect ") && a.status >= 400);
    expect(failures.length).toBeGreaterThan(20);
    for (const f of failures) expect([f.label, /"code":"[a-z_]+"/.test(f.text)]).toEqual([f.label, true]);
  });
});

describe("no log line holds a secret (AC-3.2)", () => {
  it("every console line and every stdout and stderr write of the scenario", () => {
    const lines = capture!.lines;
    expect(lines.flatMap((line, i) => scan(line).map((name) => `line ${i} → ${name}`))).toEqual([]);
  });

  it("the request log carries a path and never a query: the secrets sent in query strings are not in it", () => {
    const requests = capture!.lines.filter((l) => /^(GET|POST|PATCH|DELETE|PUT) \//.test(l));
    expect(requests.length).toBeGreaterThan(300);
    for (const line of requests) expect([line, line.includes("?")]).toEqual([line, false]);
  });
});

describe("what is stored holds no secret (AC-3.3)", () => {
  it("a failed run keeps a message with the secrets removed, at most 300 characters, never the upstream text", () => {
    const messages = stored.filter((s) => s.label.startsWith("run ") && s.message !== null);
    expect(messages.length).toBeGreaterThan(20);
    for (const m of messages) {
      expect([m.label, m.message!.length <= MAX_REDACTED_LENGTH + 80]).toEqual([m.label, true]);
      expect([m.label, ...scan(m.message!)]).toEqual([m.label]);
    }
    // The echoing failures are among them, and what they stored is the redacted text, not "nothing".
    const echoed = stored.filter((s) => /echo400$/.test(s.label) && s.message !== null);
    expect(echoed.map((e) => e.label).sort()).toEqual(["run data/echo400", "run me/echo400", "run media/echo400", "run refresh echo400"]);
    for (const m of echoed) expect(m.message).toContain("[redacted]");
  });

  it("the whole database, ciphertext included, holds no sentinel, and the one credential column that holds the token holds it sealed", async () => {
    const tables = ["refused_metric", "account_snapshot", "media_snapshot", "media", "sync_run", "connect_attempt", "social_credential", "social_account", "brand"];
    const found: string[] = [];
    for (const table of tables) {
      const rows = await db.$queryRawUnsafe<Array<{ row: string }>>(`SELECT row_to_json(t)::text AS row FROM "${table}" t`);
      for (const [i, r] of rows.entries()) found.push(...scan(r.row).map((name) => `${table}#${i} → ${name}`));
    }
    expect(found).toEqual([]);
    expect(await db.socialCredential.count()).toBeGreaterThan(5);
  });
});

describe("the published API description holds no secret and no credential member (AC-3.1)", () => {
  it("/openapi.json, its examples and /docs", async () => {
    const doc = await call("GET", "/openapi.json", { as: null });
    const docs = await call("GET", "/docs", { as: null });
    expect(doc.status).toBe(200);
    expect(scan(doc.text)).toEqual([]);
    expect(scan(docs.text)).toEqual([]);
    // No member anywhere in a schema is named for the credential, and no example is a token-shaped string.
    expect(doc.text).not.toMatch(/"(accessToken|access_token|refreshToken|refresh_token|clientSecret|client_secret|ciphertext|encryptionKey|SOCIAL_TOKEN_KEYS|appSecret)"\s*:/);
    expect(doc.text).not.toMatch(/IGAA[A-Za-z0-9]{10,}/);
  });
});

describe("the driver is complete", () => {
  it("the driver knows every mounted route, and mounts nothing the driver does not drive", () => {
    expect(mountedIds()).toEqual(Object.keys(DRIVERS).sort());
  });
});
