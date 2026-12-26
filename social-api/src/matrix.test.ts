/**
 * Authorization matrix over the ASSEMBLED app (specs/20261222-postforge T3; AC-8.4, AC-8.5, AC-8.7, AC-8.8, AC-8.9, AC-8.10).
 * It exists from T3 and every route task extends it: the route list is READ from the app's own table, so a route mounted without a row
 * here (public or JWT) fails the inventory, a row for a route that is not mounted fails it too, and one hiding behind method `ALL`
 * fails it. Every JWT route is then driven by every caller.
 *
 * The callers are told apart ONLY by what the fake `auth` says they hold (LITERALS from the spec, never read from the code under test):
 *
 *   nobody        nothing                                  every route 403 (AC-8.4)
 *   contentOnly   content:manage                           every route 403 (AC-8.8)
 *   accountOnly   account:manage                           every route 403 (AC-8.8)
 *   bothNoAccess  content:manage + account:manage          every route 403 (AC-8.8)
 *   reader        social:access                            every read 200, every **M** route 403 (AC-8.5)
 *   editor        social:access + content:manage           answers exactly as `reader` (AC-8.7)
 *   manager       social:access + account:manage           **M** routes succeed (AC-8.6)
 *
 * A task that adds a route adds ONE row to ROUTES (its id `METHOD /path`, its kind, whether it needs account:manage, and what a
 * successful call answers) and, for an **M** route, nothing else: the callers above are applied to it here. A route that needs a
 * record, a body or a header says so in `request`, which makes them fresh for each call that may change them.
 */

import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { SignJWT, generateKeyPair } from "jose";
import { PERSONAS, app, call, db, env, makeAccount, makeBrand, makeMedia, resetWorld, type PersonaName } from "../test-support/world";
import { startFakeInstagram } from "../test-support/fakeInstagram";
import { putCredential } from "../test-support/syncWorld";
import { setRunStarter } from "./runs/runStarter";
import { setStorageForTests } from "./lib/storage";
import { createFakeStorage } from "./thumbnails/fakeStorage";
import { hashState, newState } from "./connections/connectState";
import { hashTables } from "./accounts/testRowHash";
import { ACCOUNT_MANAGE, CONTENT_MANAGE, SOCIAL_ACCESS, startFakeAuth, type Pair } from "../test-support/fakeAuth";
import { setupTestAuth, TEST_AUDIENCE, TEST_ISSUER, TEST_KID, TEST_SERVICE_AUDIENCE } from "../test-support/testAuth";

const harness = setupTestAuth();
await harness.init();

const auth = startFakeAuth();
// The connection routes talk to Instagram: the fake plays it, and the app is pointed at it for this file (restored below).
const instagram = startFakeInstagram();
const realMode = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = instagram.url;
// A manual sync starts a run: here it is only claimed, never executed (what a run does is T8's, and none must race the reset below).
const restoreStarter = setRunStarter(() => {});
// The thumbnail route mints a link: an in-memory bucket stands in (what the real client signs is src/lib/storage.test.ts's).
const restoreStorage = setStorageForTests(createFakeStorage());
afterAll(() => {
  restoreStorage();
  restoreStarter();
  auth.stop();
  instagram.stop();
  env.SOCIAL_INSTAGRAM_MODE = realMode.mode;
  env.fakeInstagramUrl = realMode.url;
});
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  instagram.reset();
});

// ─── The route table ─────────────────────────────────────────────────────────

interface RouteRow {
  /** `METHOD /path` exactly as the app's table lists it. */
  readonly id: string;
  readonly kind: "public" | "jwt";
  /** A JWT route that changes an account, a brand or a connection (the **M** of the plan's API table). */
  readonly manage?: true;
  /** What a successful call answers for a caller allowed in. */
  readonly ok: number;
  /** The path to call (a `:param` filled in). Default: the id's path. */
  readonly path?: string;
  /** What the route needs to be called with: records it names, a body, `If-Match`. Made once per test, and again for a manager's call. */
  readonly request?: () => Promise<CallSpec>;
  /** A successful call changes what the next one is told (a run is started, a throttle begins): every call gets new records, and two callers' answers differ in ids and times. */
  readonly fresh?: true;
}

interface CallSpec {
  readonly path: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

let uniq = 0;

/** An account holding a usable credential, so a manual sync can claim it. */
async function connectedAccount() {
  const account = await makeAccount();
  await putCredential(account.id, "IGAA-matrix-token");
  return account;
}
const IF_MATCH_1 = { "If-Match": '"1"' };

const ROUTES: readonly RouteRow[] = [
  { id: "GET /health", kind: "public", ok: 200 },
  { id: "GET /openapi.json", kind: "public", ok: 200 },
  { id: "GET /docs", kind: "public", ok: 200 },
  { id: "GET /v1/me", kind: "jwt", ok: 200 },
  // ─── Brands and accounts (T6) ───
  { id: "GET /v1/brands", kind: "jwt", ok: 200 },
  { id: "POST /v1/brands", kind: "jwt", manage: true, ok: 201, request: async () => ({ path: "/v1/brands", body: { name: `Matrix brand ${++uniq}` } }) },
  {
    id: "PATCH /v1/brands/:id",
    kind: "jwt",
    manage: true,
    ok: 200,
    request: async () => ({ path: `/v1/brands/${(await makeBrand()).id}`, body: { name: `Renamed ${++uniq}` }, headers: IF_MATCH_1 }),
  },
  { id: "GET /v1/accounts", kind: "jwt", ok: 200 },
  { id: "GET /v1/accounts/:id", kind: "jwt", ok: 200, request: async () => ({ path: `/v1/accounts/${(await makeAccount()).id}` }) },
  {
    id: "PATCH /v1/accounts/:id",
    kind: "jwt",
    manage: true,
    ok: 200,
    request: async () => ({ path: `/v1/accounts/${(await makeAccount()).id}`, body: { brandId: (await makeBrand()).id }, headers: IF_MATCH_1 }),
  },
  { id: "POST /v1/accounts/:id/disconnect", kind: "jwt", manage: true, ok: 200, request: async () => ({ path: `/v1/accounts/${(await makeAccount()).id}/disconnect`, headers: IF_MATCH_1 }) },
  // ─── Runs and manual sync (T9) ───
  { id: "POST /v1/accounts/:id/sync", kind: "jwt", ok: 202, fresh: true, request: async () => ({ path: `/v1/accounts/${(await connectedAccount()).id}/sync` }) },
  { id: "GET /v1/accounts/:id/runs", kind: "jwt", ok: 200, request: async () => ({ path: `/v1/accounts/${(await makeAccount()).id}/runs` }) },
  {
    id: "GET /v1/runs/:id",
    kind: "jwt",
    ok: 200,
    request: async () => {
      const account = await makeAccount();
      const run = await db.syncRun.create({ data: { id: `matrix-run-${++uniq}`, accountId: account.id, trigger: "scheduled", startedAt: new Date() } });
      return { path: `/v1/runs/${run.id}` };
    },
  },
  // ─── Thumbnails (T10) ───
  {
    id: "GET /v1/media/:id/thumbnail",
    kind: "jwt",
    ok: 200,
    request: async () => {
      const media = await makeMedia((await makeAccount()).id, { thumbnailKey: "thumbnails/matrix/0b9a3c2e-1111-4222-8333-444455556666", thumbnailType: "image/jpeg", thumbnailBytes: 4, thumbnailStoredAt: new Date() });
      return { path: `/v1/media/${media.id}/thumbnail` };
    },
    // Each call mints a link with its own expiry: status and code are the comparison, as for a call that starts something.
    fresh: true,
  },
  // ─── Metrics and media (T11) ───
  // The metrics answer states `asOf` from the clock, so two callers' bodies differ in it: status and code are the comparison.
  { id: "GET /v1/accounts/:id/metrics", kind: "jwt", ok: 200, fresh: true, request: async () => ({ path: `/v1/accounts/${(await makeAccount()).id}/metrics` }) },
  { id: "GET /v1/media", kind: "jwt", ok: 200, request: async () => ({ path: `/v1/media?accountId=${(await makeAccount()).id}` }) },
  { id: "GET /v1/media/:id", kind: "jwt", ok: 200, request: async () => ({ path: `/v1/media/${(await makeMedia((await makeAccount()).id)).id}` }) },
  { id: "GET /v1/media/:id/series", kind: "jwt", ok: 200, request: async () => ({ path: `/v1/media/${(await makeMedia((await makeAccount()).id)).id}/series?metric=views` }) },
  // ─── Connections (T7) ───
  { id: "POST /v1/connections", kind: "jwt", manage: true, ok: 201, request: async () => ({ path: "/v1/connections", body: { platform: "instagram", brandId: (await makeBrand()).id } }) },
  {
    id: "POST /v1/connections/complete",
    kind: "jwt",
    manage: true,
    ok: 200,
    request: async () => {
      const state = newState();
      await db.connectAttempt.create({
        data: { stateHash: hashState(state), userId: PERSONAS.alice.sub, platform: "instagram", purpose: "connect", brandId: (await makeBrand()).id, expiresAt: new Date(Date.now() + 600_000) },
      });
      return { path: "/v1/connections/complete", body: { state, code: instagram.issueCode("welldsagl") } };
    },
  },
];

const PUBLIC = ROUTES.filter((r) => r.kind === "public");
const JWT = ROUTES.filter((r) => r.kind === "jwt");
const KNOWN = new Set(ROUTES.map((r) => r.id));

/**
 * The routes of plan § API contracts, WRITTEN OUT (T12): `{id}` is `:id`. The matrix is checked against the app's table above and
 * against this list here, so a route added to the plan and not mounted, or mounted and not in the plan, or in the matrix and in
 * neither, each fails. A change to the API starts in the plan, then here, then in the code.
 */
const PLAN_ROUTES: readonly string[] = [
  "GET /health",
  "GET /openapi.json",
  "GET /docs",
  "GET /v1/me",
  "GET /v1/brands",
  "POST /v1/brands",
  "PATCH /v1/brands/{id}",
  "GET /v1/accounts",
  "GET /v1/accounts/{id}",
  "PATCH /v1/accounts/{id}",
  "POST /v1/accounts/{id}/disconnect",
  "POST /v1/accounts/{id}/sync",
  "GET /v1/accounts/{id}/runs",
  "GET /v1/runs/{id}",
  "GET /v1/accounts/{id}/metrics",
  "GET /v1/media",
  "GET /v1/media/{id}",
  "GET /v1/media/{id}/series",
  "GET /v1/media/{id}/thumbnail",
  "POST /v1/connections",
  "POST /v1/connections/complete",
].map((id) => id.replace(/\{id\}/g, ":id"));

const methodOf = (row: RouteRow) => row.id.split(" ")[0]!;
const pathOf = (row: RouteRow) => row.path ?? row.id.split(" ")[1]!;

interface TableRoute {
  readonly method: string;
  readonly path: string;
}

/** The inventory check, a function of a route table so the tests below can prove it FAILS on a table it should refuse. */
function audit(table: readonly TableRoute[]) {
  const mounted = [...new Set(table.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${r.path}`))].sort();
  return {
    mounted,
    unclassified: mounted.filter((id) => !KNOWN.has(id)),
    stale: [...KNOWN].filter((id) => !mounted.includes(id)),
    hiddenBehindAll: [...new Set(table.filter((r) => r.method === "ALL" && r.path !== "/*").map((r) => `ALL ${r.path}`))],
  };
}

describe("route inventory (AC-8.4)", () => {
  const real = audit(app.routes);

  it("classifies every mounted route as public or JWT, and nothing else", () => {
    expect(real.unclassified).toEqual([]);
  });
  it("mounts every classified route (no stale row)", () => {
    expect(real.stale).toEqual([]);
  });
  it("has no route behind method ALL: the only ALL entries are global middleware on /*", () => {
    expect(real.hiddenBehindAll).toEqual([]);
    expect(app.routes.some((r) => r.method === "ALL")).toBe(true); // the guards are among them
  });
  it("is exactly the plan's API table: the matrix, the app's table and § API contracts name the same routes (AC-8.4)", () => {
    const planned = [...PLAN_ROUTES].sort();
    expect([...KNOWN].sort()).toEqual(planned);
    expect(real.mounted).toEqual(planned);
    // The manage routes are the plan's **M** rows, no more and no fewer (AC-8.6).
    expect(ROUTES.filter((r) => r.manage).map((r) => r.id).sort()).toEqual(
      ["PATCH /v1/accounts/:id", "PATCH /v1/brands/:id", "POST /v1/accounts/:id/disconnect", "POST /v1/brands", "POST /v1/connections", "POST /v1/connections/complete"].sort(),
    );
  });
  it("mounts no /system route and no DELETE or PUT route (no service credential, nothing deleted)", () => {
    expect(real.mounted.filter((id) => id.split(" ")[1]!.startsWith("/system"))).toEqual([]);
    expect(real.mounted.filter((id) => /^(DELETE|PUT) /.test(id))).toEqual([]);
  });

  // The checks must be able to fail: the same function over a table that is exactly the classification plus one thing nobody classified.
  const EXACT: TableRoute[] = [{ method: "ALL", path: "/*" }, ...[...KNOWN].map((id) => ({ method: id.split(" ")[0]!, path: id.split(" ")[1]! }))];
  it("is clean for a table that is exactly the classification", () => {
    const clean = audit(EXACT);
    expect([clean.unclassified, clean.stale, clean.hiddenBehindAll]).toEqual([[], [], []]);
  });
  it("would fail on a route mounted without a classification, a stale row, and a handler behind ALL", () => {
    expect(audit([...EXACT, { method: "GET", path: "/secret" }]).unclassified).toEqual(["GET /secret"]);
    expect(audit([...EXACT, { method: "DELETE", path: "/v1/accounts/:id" }]).unclassified).toEqual(["DELETE /v1/accounts/:id"]);
    expect(audit(EXACT.filter((r) => !(r.method === "GET" && r.path === "/v1/me"))).stale).toEqual(["GET /v1/me"]);
    expect(audit([...EXACT, { method: "ALL", path: "/internal/*" }]).hiddenBehindAll).toEqual(["ALL /internal/*"]);
  });
});

// ─── Public routes ───────────────────────────────────────────────────────────

describe("the public routes answer anyone and ask nobody", () => {
  for (const route of PUBLIC) {
    for (const who of [null, "alice"] as const) {
      it(`${route.id} as ${who ?? "no one"}`, async () => {
        const res = await call("GET", pathOf(route), { as: who });
        expect(res.status).toBe(route.ok);
        expect(auth.calls).toEqual([]);
      });
    }
  }

  it("answers a CORS preflight without a credential, only to an allowed origin, allowing If-Match and the credentials mode the shell sends", async () => {
    const ask = (origin: string) =>
      app.request("/v1/accounts/x", {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": "authorization,if-match" },
      });
    const allowed = await ask("http://localhost:5173");
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");
    expect((allowed.headers.get("access-control-allow-headers") ?? "").toLowerCase()).toContain("if-match");
    expect(allowed.headers.get("access-control-allow-methods")).toContain("PATCH");
    expect(allowed.headers.get("access-control-allow-methods")).not.toContain("DELETE");
    expect((await ask("http://evil.test")).headers.get("access-control-allow-origin")).toBeNull();
    expect(auth.calls).toEqual([]);
  });
});

// ─── No valid session: 401, before anything else ─────────────────────────────

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function wrongCredentials(): Promise<Array<[string, string | null]>> {
  const token = (over: { audience?: string; issuer?: string; expiresIn?: string }) => harness.signToken({ sub: "user-alice", email: "alice@welld.test", ...over });
  const { privateKey } = await generateKeyPair("RS256");
  const forged = await new SignJWT({ email: "alice@welld.test" })
    .setProtectedHeader({ alg: "RS256", kid: TEST_KID })
    .setIssuer(TEST_ISSUER)
    .setSubject("user-alice")
    .setAudience(TEST_AUDIENCE)
    .setExpirationTime("1h")
    .sign(privateKey);
  const unsigned = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "user-alice", email: "alice@welld.test", iss: TEST_ISSUER, aud: TEST_AUDIENCE, exp: 4102444800 })}.`;
  return [
    ["no Authorization header", null],
    ["an empty Bearer", "Bearer "],
    ["a Bearer that is not a JWT", "Bearer not-a-jwt"],
    ["a token signed by another signing key", `Bearer ${forged}`],
    ["an unsigned token", `Bearer ${unsigned}`],
    ["an expired token", `Bearer ${await token({ expiresIn: "-1h" })}`],
    ["another issuer", `Bearer ${await token({ issuer: "http://evil.test" })}`],
    ["a service credential's audience", `Bearer ${await token({ audience: TEST_SERVICE_AUDIENCE })}`],
    ["the Basic scheme", "Basic dXNlcjpwYXNz"],
  ];
}

describe("every JWT route refuses every credential that is not a valid session with 401 (AC-8.4)", () => {
  for (const route of JWT) {
    it(`${route.id}: a Problem with code unauthorized, and auth never asked`, async () => {
      for (const [what, header] of await wrongCredentials()) {
        const res = await app.request(pathOf(route), { method: methodOf(route), headers: header === null ? {} : { Authorization: header } });
        expect([what, res.status]).toEqual([what, 401]);
        expect(((await res.json()) as { code: string }).code).toBe("unauthorized");
      }
      expect(auth.calls).toEqual([]);
    });
  }

  it("default-deny: a path or a method nothing serves is a 401 without a session, like a JWT route", async () => {
    for (const [method, path] of [["GET", "/nothing"], ["DELETE", "/v1/me"], ["PUT", "/v1/accounts/x"], ["GET", "/system/anything"], ["GET", "/v1/"]] as const) {
      expect([method, path, (await call(method, path, { as: null })).status]).toEqual([method, path, 401]);
    }
    expect(auth.calls).toEqual([]);
  });
});

// ─── Route x caller ──────────────────────────────────────────────────────────

type Who = "nobody" | "contentOnly" | "accountOnly" | "bothNoAccess" | "reader" | "editor" | "manager";
const WHOS: Record<Who, readonly Pair[]> = {
  nobody: [],
  contentOnly: [CONTENT_MANAGE],
  accountOnly: [ACCOUNT_MANAGE],
  bothNoAccess: [CONTENT_MANAGE, ACCOUNT_MANAGE],
  reader: [SOCIAL_ACCESS],
  editor: [SOCIAL_ACCESS, CONTENT_MANAGE],
  manager: [SOCIAL_ACCESS, ACCOUNT_MANAGE],
};

const made = new Map<string, CallSpec>();
beforeEach(() => made.clear());

/** What to call a route with: the same records for every call of a test, except a manager's, which may change them and so gets new ones. */
async function specOf(route: RouteRow, fresh: boolean): Promise<CallSpec> {
  if (!route.request) return { path: pathOf(route) };
  const kept = made.get(route.id);
  if (kept && !fresh && !route.fresh) return kept;
  const spec = await route.request();
  made.set(route.id, spec);
  return spec;
}

async function as(who: Who, route: RouteRow, persona: PersonaName = "alice") {
  const spec = await specOf(route, who === "manager");
  auth.holds(PERSONAS[persona].sub, WHOS[who]);
  return call(methodOf(route), spec.path, {
    as: persona,
    ...(spec.body !== undefined ? { body: spec.body } : {}),
    ...(spec.headers ? { headers: spec.headers } : {}),
  });
}

describe("authorization matrix: route x caller (AC-8.4 to AC-8.8)", () => {
  for (const route of JWT) {
    describe(route.id, () => {
      for (const who of ["nobody", "contentOnly", "accountOnly", "bothNoAccess"] as const) {
        it(`${who}: 403 forbidden, before anything else is looked at (AC-8.4, AC-8.8)`, async () => {
          const res = await as(who, route);
          expect(res.status).toBe(403);
          expect(res.json.code).toBe("forbidden");
        });
      }

      it("reader: allowed unless it is an M route, which needs account:manage (AC-8.5)", async () => {
        const res = await as("reader", route);
        if (route.manage) {
          expect(res.status).toBe(403);
          expect(res.json.code).toBe("account_manage_required");
        } else {
          expect(res.status).toBe(route.ok);
        }
      });

      it("editor answers exactly as reader (AC-8.7)", async () => {
        const reader = await as("reader", route);
        const editor = await as("editor", route);
        // A route whose success starts something answers with ids and times of its own each time: status and code are the comparison.
        expect([editor.status, editor.json?.code, route.fresh ? null : editor.text]).toEqual([reader.status, reader.json?.code, route.fresh ? null : reader.text]);
      });

      it("manager is allowed (AC-8.6)", async () => {
        expect((await as("manager", route)).status).toBe(route.ok);
      });

      it("asks auth exactly once per request, as the caller", async () => {
        for (const who of Object.keys(WHOS) as Who[]) {
          auth.calls.length = 0;
          await as(who, route);
          expect([who, auth.calls.length]).toEqual([who, 1]);
        }
      });
    });
  }

  it("an M route refused for lack of account:manage changes nothing: the whole database hashes the same (AC-8.5, AC-8.6)", async () => {
    for (const route of JWT.filter((r) => r.manage)) {
      for (const who of ["nobody", "contentOnly", "accountOnly", "bothNoAccess", "reader", "editor"] as const) {
        await specOf(route, true); // the records it names exist before the hash
        const before = await hashTables();
        const res = await as(who, route);
        expect([route.id, who, res.status]).toEqual([route.id, who, 403]);
        expect([route.id, who, await hashTables()]).toEqual([route.id, who, before]);
      }
    }
  });

  it("an M route is refused before its body is read: a reader's malformed body is a 403, not a 400 (AC-8.6)", async () => {
    for (const route of JWT.filter((r) => r.manage)) {
      const spec = await specOf(route, true);
      auth.holds(PERSONAS.alice.sub, WHOS.reader);
      const res = await call(methodOf(route), spec.path, { rawBody: "{not json", ...(spec.headers ? { headers: spec.headers } : {}) });
      expect([route.id, res.status, res.json.code]).toEqual([route.id, 403, "account_manage_required"]);
    }
  });

  it("a revoked grant is refused on the very next request, whatever route (AC-8.9)", async () => {
    for (const route of JWT) {
      expect((await as("manager", route)).status).toBe(route.ok);
      expect((await as("nobody", route)).status).toBe(403);
    }
  });

  it("answers a person without access identically for a mounted path and for one that does not exist (AC-8.10)", async () => {
    const mounted = await as("nobody", JWT[0]!);
    auth.holds(PERSONAS.alice.sub, []);
    const unknown = await call("GET", "/v1/accounts/id-that-does-not-exist");
    expect([unknown.status, { ...unknown.json, instance: null }]).toEqual([mounted.status, { ...mounted.json, instance: null }]);
  });

  it("`auth` down is 503 authz_unavailable on every JWT route, public routes unaffected (AC-8.9)", async () => {
    auth.fail({ kind: "status", status: 500 });
    for (const route of JWT) {
      const res = await as("manager", route);
      expect([route.id, res.status, res.json.code]).toEqual([route.id, 503, "authz_unavailable"]);
    }
    for (const route of PUBLIC) expect((await call("GET", pathOf(route), { as: null })).status).toBe(route.ok);
  });
});

// ─── A person without access learns nothing about a record (AC-8.10) ───────────

/** Every id the database holds: what a refused answer must not let a person tell from one that is not. */
async function knownIds(): Promise<string[]> {
  const [brands, accounts, runs, media] = await Promise.all([db.brand.findMany({ select: { id: true } }), db.socialAccount.findMany({ select: { id: true } }), db.syncRun.findMany({ select: { id: true } }), db.media.findMany({ select: { id: true } })]);
  return [...brands, ...accounts, ...runs, ...media].map((r) => r.id);
}
const RANDOM = "record-nobody-made-9d3f1c7a";
const substitute = (text: string, ids: readonly string[], by: string) => ids.reduce((acc, id) => acc.split(id).join(by), text);

describe("a refusal does not reveal whether the record asked for exists (AC-8.10)", () => {
  const WITHOUT_ACCESS = ["nobody", "contentOnly", "accountOnly", "bothNoAccess"] as const;

  for (const route of JWT.filter((r) => r.request)) {
    it(`${route.id}: an existing id and a random one are answered byte for byte alike, for every caller without social:access, and without a session`, async () => {
      const spec = await specOf(route, true);
      const ids = await knownIds();
      const existing = { path: spec.path, ...(spec.body !== undefined ? { body: spec.body } : {}), ...(spec.headers ? { headers: spec.headers } : {}) };
      const random = {
        path: substitute(spec.path, ids, RANDOM),
        ...(spec.body !== undefined ? { body: JSON.parse(substitute(JSON.stringify(spec.body), ids, RANDOM)) } : {}),
        ...(spec.headers ? { headers: spec.headers } : {}),
      };
      // The record is really there for the first and really not for the second: a manager sees the difference.
      auth.holds(PERSONAS.alice.sub, WHOS.manager);
      const seenByManager = await call(methodOf(route), existing.path, { ...(existing.body !== undefined ? { body: existing.body } : {}), ...(existing.headers ? { headers: existing.headers } : {}) });
      expect(seenByManager.status).toBe(route.ok);

      const answer = async (who: Who | "anonymous", target: typeof existing) => {
        auth.holds(PERSONAS.alice.sub, who === "anonymous" ? [] : WHOS[who]);
        const res = await call(methodOf(route), target.path, { as: who === "anonymous" ? null : "alice", ...(target.body !== undefined ? { body: target.body } : {}), ...(target.headers ? { headers: target.headers } : {}) });
        return res;
      };
      for (const who of [...WITHOUT_ACCESS, "anonymous"] as const) {
        const a = await answer(who, existing);
        const b = await answer(who, random);
        expect([who, a.status, a.json?.code]).toEqual([who, who === "anonymous" ? 401 : 403, who === "anonymous" ? "unauthorized" : "forbidden"]);
        expect([who, b.status, b.headers.get("content-type")]).toEqual([who, a.status, a.headers.get("content-type")]);
        // The one thing that differs is the path the problem names as its `instance`: with the id taken out they are the same bytes.
        expect([who, substitute(b.text, [RANDOM], "<id>")]).toEqual([who, substitute(a.text, ids, "<id>")]);
      }
    });
  }

  it("a person without access is refused before the request is read: a malformed body, query or precondition is the same 403 (AC-8.4, AC-8.10)", async () => {
    for (const route of JWT) {
      for (const who of WITHOUT_ACCESS) {
        auth.holds(PERSONAS.alice.sub, WHOS[who]);
        const base = pathOf(route).replace(":id", RANDOM);
        const res = await call(methodOf(route), `${base}${base.includes("?") ? "&" : "?"}periodDays=zzz&limit=0&cursor=%25%25&accountId=`, { rawBody: "{not json", headers: { "If-Match": "garbage" } });
        expect([route.id, who, res.status, res.json?.code]).toEqual([route.id, who, 403, "forbidden"]);
      }
    }
  });

  it("a holder of social:access is told a record that does not exist is a 404, and the answer names no other record", async () => {
    auth.holds(PERSONAS.alice.sub, WHOS.reader);
    const ids = await knownIds();
    for (const path of [`/v1/accounts/${RANDOM}`, `/v1/runs/${RANDOM}`, `/v1/media/${RANDOM}`, `/v1/accounts/${RANDOM}/runs`, `/v1/accounts/${RANDOM}/metrics`, `/v1/media/${RANDOM}/series?metric=views`, `/v1/media/${RANDOM}/thumbnail`, `/v1/media?accountId=${RANDOM}`]) {
      const res = await call("GET", path);
      expect([path, res.status, typeof res.json?.code]).toEqual([path, 404, "string"]);
      expect(ids.some((id) => res.text.includes(id))).toBe(false);
    }
  });
});
