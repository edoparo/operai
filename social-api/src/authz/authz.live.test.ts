/**
 * AC-8.9 / AC-8.10: the authorization is LIVE. A grant revoked between two requests is refused on the second, nothing is remembered
 * (one call to `auth` per request, none saved), an `auth` that cannot answer is a 503 and never an allow, and a refusal is a Problem
 * with a stable code that tells a person without access nothing about what exists.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { PERSONAS, call, bearerOf, env, resetWorld } from "../../test-support/world";
import { ACCOUNT_MANAGE, CONTENT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { RESOLVE_TIMEOUT_MS } from "./resolveClient";
import { requireAccountManage, socialAuthz, type SocialVariables } from "./socialAuthz";
import { handleError } from "../lib/errors";

const auth = startFakeAuth();
afterAll(() => auth.stop());
beforeEach(async () => {
  await resetWorld();
  auth.reset();
});

const alice = PERSONAS.alice.sub;

describe("grant then revoke (AC-8.9)", () => {
  it("refuses the very next request once the grant is gone, and calls auth once per request", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    expect((await call("GET", "/v1/me")).status).toBe(200);
    expect(auth.calls).toHaveLength(1);

    auth.holds(alice, []);
    const refused = await call("GET", "/v1/me");
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe("forbidden");
    expect(auth.calls).toHaveLength(2);

    auth.holds(alice, [SOCIAL_ACCESS]);
    expect((await call("GET", "/v1/me")).status).toBe(200);
    expect(auth.calls).toHaveLength(3);
  });

  it("forwards the caller's own Authorization header, verbatim", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    await call("GET", "/v1/me");
    expect(auth.calls[0]?.authorization).toBe(await bearerOf("alice"));
    expect(auth.calls[0]?.sub).toBe(alice);
  });

  it("asks nobody for a request that has no valid session", async () => {
    expect((await call("GET", "/v1/me", { as: null })).status).toBe(401);
    expect(auth.calls).toHaveLength(0);
  });

  it("asks nobody for the public routes", async () => {
    expect((await call("GET", "/health", { as: null })).status).toBe(200);
    expect(auth.calls).toHaveLength(0);
  });
});

describe("auth cannot answer: 503 authz_unavailable, never an allow (AC-8.9)", () => {
  const cases: Array<[string, Parameters<typeof auth.fail>[0]]> = [
    ["a 500", { kind: "status", status: 500 }],
    ["a 401", { kind: "status", status: 401 }],
    ["a body that is not a permission list", { kind: "body", body: { permissions: "everything" } }],
    ["a body with no permissions member", { kind: "body", body: {} }],
    ["text that is not JSON", { kind: "text", text: "<html>" }],
    ["a redirect (never followed: it would replay the Bearer elsewhere)", { kind: "redirect", to: "http://127.0.0.1:1/authz/resolve" }],
  ];
  for (const [what, failure] of cases) {
    it(`for ${what}, even for a holder`, async () => {
      auth.holds(alice, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
      auth.fail(failure);
      const res = await call("GET", "/v1/me");
      expect(res.status).toBe(503);
      expect(res.json.code).toBe("authz_unavailable");
      expect(res.text).not.toContain("127.0.0.1");
    });
  }

  it("for a call that outlives the deadline", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    auth.fail({ kind: "delay", ms: RESOLVE_TIMEOUT_MS + 500 }, 1);
    const res = await call("GET", "/v1/me");
    expect(res.status).toBe(503);
    expect(res.json.code).toBe("authz_unavailable");
  });

  it("for auth being unreachable (a closed port: a network error)", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    const saved = env.AUTH_BASE_URL;
    env.AUTH_BASE_URL = "http://127.0.0.1:1";
    try {
      const res = await call("GET", "/v1/me");
      expect(res.status).toBe(503);
      expect(res.json.code).toBe("authz_unavailable");
    } finally {
      env.AUTH_BASE_URL = saved;
    }
  });

  it("remembers nothing of an outage: the next request is asked afresh", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    auth.fail({ kind: "status", status: 500 }, 1);
    expect((await call("GET", "/v1/me")).status).toBe(503);
    expect((await call("GET", "/v1/me")).status).toBe(200);
  });
});

describe("the three permissions are independent (AC-8.8, AC-8.7)", () => {
  it("content:manage and account:manage without social:access give nothing", async () => {
    for (const held of [[CONTENT_MANAGE], [ACCOUNT_MANAGE], [CONTENT_MANAGE, ACCOUNT_MANAGE]]) {
      auth.holds(alice, held);
      const res = await call("GET", "/v1/me");
      expect(res.status).toBe(403);
      expect(res.json.code).toBe("forbidden");
    }
  });

  it("content:manage on top of social:access changes nothing", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    const plain = await call("GET", "/v1/me");
    auth.holds(alice, [SOCIAL_ACCESS, CONTENT_MANAGE]);
    const withContent = await call("GET", "/v1/me");
    expect([withContent.status, withContent.text]).toEqual([plain.status, plain.text]);
  });

  it("reads only the exact pairs of the social catalog, never a lookalike", async () => {
    auth.holds(alice, ["social:view", "account:access", "admin:access", "content:access"] as never);
    expect((await call("GET", "/v1/me")).status).toBe(403);
  });
});

describe("a refusal says nothing about what exists (AC-8.10)", () => {
  it("answers a person without access identically for a mounted path, an unknown path and an unknown method", async () => {
    auth.holds(alice, []);
    const answers = await Promise.all(
      [
        ["GET", "/v1/me"],
        ["GET", "/v1/accounts/acct-1"],
        ["GET", "/v1/accounts/random-id-that-does-not-exist"],
        ["DELETE", "/v1/me"],
        ["GET", "/nothing/here"],
      ].map(([method, path]) => call(method!, path!)),
    );
    for (const answer of answers) {
      expect(answer.status).toBe(403);
      expect({ ...answer.json, instance: undefined }).toEqual({ ...answers[0]!.json, instance: undefined });
    }
  });

  it("is a Problem with a stable code and no-store, even on a refusal", async () => {
    auth.holds(alice, []);
    const res = await call("GET", "/v1/me");
    expect(res.headers.get("content-type")).toContain("json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(Object.keys(res.json).sort()).toEqual(["code", "detail", "instance", "status", "title", "type"]);
  });

  it("with access, an unknown path is the app's 404 Problem", async () => {
    auth.holds(alice, [SOCIAL_ACCESS]);
    const res = await call("GET", "/v1/nothing");
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("not_found");
  });
});

describe("requireAccountManage (AC-8.6)", () => {
  // The write routes land in T6+; this is the guard they call first, on a route of its own.
  const harness = new Hono<{ Variables: SocialVariables }>();
  harness.use("*", async (c, next) => {
    c.set("userId", alice);
    return next();
  });
  harness.use("*", socialAuthz);
  harness.post("/write", (c) => {
    requireAccountManage(c);
    return c.json({ done: true });
  });
  harness.onError(handleError);
  const write = () => harness.request("/write", { method: "POST", headers: { Authorization: "Bearer x.eyJzdWIiOiJ1c2VyLWFsaWNlIn0.y" } });

  it("is 403 account_manage_required for social:access and content:manage alone, and lets account:manage through", async () => {
    for (const held of [[SOCIAL_ACCESS], [SOCIAL_ACCESS, CONTENT_MANAGE]]) {
      auth.holds(alice, held);
      const res = await write();
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe("account_manage_required");
    }
    auth.holds(alice, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
    expect((await write()).status).toBe(200);
  });

  it("does not ask auth a second time", async () => {
    auth.holds(alice, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
    await write();
    expect(auth.calls).toHaveLength(1);
  });

  it("is the 403 of social:access first when that is missing too", async () => {
    auth.holds(alice, [ACCOUNT_MANAGE]);
    const res = await write();
    expect(((await res.json()) as { code: string }).code).toBe("forbidden");
  });
});
