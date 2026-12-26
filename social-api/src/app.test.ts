/**
 * What the ASSEMBLED app does to every request before a route sees it (specs/20261222-postforge T3): the 16 KiB body cap, no-store on
 * everything below the public routes, the Problem shape of the framework's own refusals, `/v1/me`, and a request log that names the
 * method and the path and nothing a person sent.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { MAX_REQUEST_BODY_BYTES, PERSONAS, app, call, env, resetWorld } from "../test-support/world";
import { TEST_SHELL_ORIGIN } from "../test-support/env";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../test-support/fakeAuth";

const auth = startFakeAuth();
afterAll(() => auth.stop());
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
});

describe("the 16 KiB body cap", () => {
  it("is 16 KiB", () => {
    expect(MAX_REQUEST_BODY_BYTES).toBe(16 * 1024);
  });
  it("refuses a body over the cap with a 413 Problem before the session is checked, declared length or not", async () => {
    for (const declare of [true, false]) {
      const bytes = MAX_REQUEST_BODY_BYTES + 1;
      const res = await call("POST", "/nothing-here", { as: null, rawBody: "x".repeat(bytes), ...(declare ? { headers: { "Content-Length": String(bytes) } } : {}) });
      expect(res.status).toBe(413);
      expect(res.json.code).toBe("payload_too_large");
    }
    expect(auth.calls).toEqual([]);
  });
  it("lets a body at the cap through to the session guard", async () => {
    const res = await call("POST", "/nothing-here", { as: null, rawBody: "x".repeat(MAX_REQUEST_BODY_BYTES) });
    expect(res.status).toBe(401);
  });
});

describe("CORS (the shell calls from another origin with credentials mode include)", () => {
  const preflight = (origin: string, requestHeaders = "authorization,content-type,if-match") =>
    app.request("/v1/me", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": requestHeaders },
    });

  it("answers an allowed origin's preflight with Allow-Credentials: true and that exact origin, never a wildcard", async () => {
    const res = await preflight(TEST_SHELL_ORIGIN);
    expect(res.status).toBeLessThan(300);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(res.headers.get("access-control-allow-origin")).toBe(TEST_SHELL_ORIGIN);
    const headers = (res.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    for (const h of ["authorization", "content-type", "if-match"]) expect(headers).toContain(h);
    const methods = res.headers.get("access-control-allow-methods") ?? "";
    for (const m of ["GET", "POST", "PATCH"]) expect(methods).toContain(m);
  });
  it("sends the credentials header and the origin on an actual response too", async () => {
    const res = await call("GET", "/v1/me", { headers: { Origin: TEST_SHELL_ORIGIN } });
    expect(res.headers.get("access-control-allow-origin")).toBe(TEST_SHELL_ORIGIN);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });
  it("gives a disallowed origin no allow-origin (the credentials header alone lets a browser read nothing)", async () => {
    for (const origin of ["https://evil.example", "null"]) {
      const res = await preflight(origin);
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    }
  });
});

describe("caching", () => {
  it("marks every authenticated answer no-store, the refusals included, and leaves the public ones alone", async () => {
    expect((await call("GET", "/v1/me")).headers.get("cache-control")).toBe("no-store");
    expect((await call("GET", "/v1/me", { as: null })).headers.get("cache-control")).toBe("no-store");
    expect((await call("GET", "/v1/nope")).headers.get("cache-control")).toBe("no-store");
    expect((await call("GET", "/health", { as: null })).headers.get("cache-control")).toBeNull();
  });
});

describe("/v1/me (AC-2.9)", () => {
  it("reports the controls from this request's grants, and whether Connect is configured", async () => {
    const res = await call("GET", "/v1/me");
    expect(res.json).toEqual({ manageAccounts: false, instagramConnect: { configured: true } });
    auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
    expect((await call("GET", "/v1/me")).json.manageAccounts).toBe(true);
  });
  it("says configured: false when the Meta app's credentials are not set", async () => {
    const saved = env.instagramApp;
    env.instagramApp = null;
    try {
      expect((await call("GET", "/v1/me")).json.instagramConnect).toEqual({ configured: false });
    } finally {
      env.instagramApp = saved;
    }
  });
  it("carries nothing of the Meta app", async () => {
    const res = await call("GET", "/v1/me");
    expect(res.text).not.toContain("test-app-secret");
    expect(Object.keys(res.json).sort()).toEqual(["instagramConnect", "manageAccounts"]);
  });
});

describe("the framework's own refusals are Problems with a code", () => {
  it("an unknown path is a 404 Problem naming the method and the path, never the query", async () => {
    const res = await call("GET", "/v1/nope?access_token=SECRET&code=SECRET");
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("not_found");
    expect(res.text).not.toContain("SECRET");
  });
  it("a malformed JSON body on a route nothing serves is still the 404, not a 500", async () => {
    const res = await call("POST", "/v1/nope", { rawBody: "{not json" });
    expect(res.status).toBe(404);
  });
});

describe("the request log", () => {
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  it("holds the method, the path and the status, and never the query or the body", async () => {
    await call("POST", "/v1/nope?access_token=QUERYSECRET", { body: { code: "BODYSECRET" } });
    const lines = log.mock.calls.map((c: unknown[]) => c.join(" ")).join("\n");
    expect(lines).toContain("POST /v1/nope 404");
    expect(lines).not.toContain("QUERYSECRET");
    expect(lines).not.toContain("BODYSECRET");
  });
});
