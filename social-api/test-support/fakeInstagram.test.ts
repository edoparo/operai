import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { defaultMedia, FAKE_ACCOUNTS, startFakeInstagram, type FakeInstagram } from "./fakeInstagram";

const fake: FakeInstagram = startFakeInstagram();
afterAll(() => fake.stop());
beforeEach(() => fake.reset());

const TOKEN = FAKE_ACCOUNTS.welldsagl.longToken;
const bearer = { authorization: `Bearer ${TOKEN}` };
const get = (path: string, init: RequestInit = {}) => fetch(`${fake.url}${path}`, { redirect: "manual", ...init });
const json = async (response: Response) => (await response.json()) as Record<string, any>;

describe("the fake Instagram: data reads (a port of the prototype's mock-ig)", () => {
  it("answers me with the account, filtered by fields", async () => {
    const body = await json(await get("/v27.0/me?fields=user_id,username", { headers: bearer }));
    expect(body).toEqual({ user_id: "17841400000000001", username: "welldsagl" });
  });

  it("lists the prototype's media newest first and pages with a `next` that carries the token", async () => {
    const first = await json(await get("/v27.0/me/media?fields=id,timestamp&limit=2", { headers: bearer }));
    expect(first.data.map((m: { id: string }) => m.id)).toEqual(["r1", "r3"]);
    const next = new URL(first.paging.next);
    expect(next.origin).toBe(fake.url);
    expect(next.searchParams.get("access_token")).toBe(TOKEN);
    const second = await json(await get(`${next.pathname}${next.search}`));
    expect(second.data.map((m: { id: string }) => m.id)).toEqual(["c1", "r2"]);
  });

  it("serves media with the fake CDN as their thumbnail and media URLs", async () => {
    const body = await json(await get("/v27.0/me/media?fields=id,thumbnail_url,media_url,like_count,comments_count&limit=50", { headers: bearer }));
    const c1 = body.data.find((m: { id: string }) => m.id === "c1");
    expect(c1.media_url).toBe(`${fake.url}/cdn/c1.jpg`);
    expect(c1.like_count).toBe(40);
    expect(c1.comments_count).toBe(3);
  });

  it("lists story s1 and nothing else as a story", async () => {
    const body = await json(await get("/v27.0/me/stories?fields=id,media_product_type", { headers: bearer }));
    expect(body.data).toEqual([{ id: "s1", media_product_type: "STORY" }]);
  });

  it("refuses profile_visits with code 100 naming it, and the whole request with it", async () => {
    const response = await get("/v27.0/s1/insights?metric=views,profile_visits", { headers: bearer });
    expect(response.status).toBe(400);
    const body = await json(response);
    expect(body.error.code).toBe(100);
    expect(body.error.message).toContain("profile_visits");
    expect(body.error.message).not.toContain("views");
  });

  it("answers the object-valued navigation of a story", async () => {
    const body = await json(await get("/v27.0/s1/insights?metric=views,navigation", { headers: bearer }));
    const navigation = body.data.find((d: { name: string }) => d.name === "navigation");
    expect(navigation.total_value.value).toEqual({ tap_forward: 5, tap_back: 1, swipe_forward: 2 });
  });

  it("leaves likes and comments out of the carousel's insights (AC-4.4) and answers its other metrics in total_value", async () => {
    const body = await json(await get("/v27.0/c1/insights?metric=views,likes,comments,reach", { headers: bearer }));
    expect(body.data.map((d: { name: string }) => d.name)).toEqual(["views", "reach"]);
    expect(body.data[0].total_value.value).toBeGreaterThan(0);
  });

  it("refuses an off-type metric without naming it (the prototype's c1 refusal)", async () => {
    const body = await json(await get("/v27.0/c1/insights?metric=views,ig_reels_avg_watch_time", { headers: bearer }));
    expect(body.error.code).toBe(100);
    expect(body.error.message).not.toContain("ig_reels_avg_watch_time");
  });

  it("answers a reel's watch-time metrics and drifts values per insights request", async () => {
    const one = await json(await get("/v27.0/r1/insights?metric=ig_reels_avg_watch_time", { headers: bearer }));
    const two = await json(await get("/v27.0/r1/insights?metric=ig_reels_avg_watch_time", { headers: bearer }));
    expect(one.data[0].values[0].value).toBe(8201);
    expect(two.data[0].values[0].value).toBe(8202);
  });

  it("answers code 100 subcode 33 for a media that does not exist", async () => {
    const body = await json(await get("/v27.0/nope/insights?metric=views", { headers: bearer }));
    expect(body.error.code).toBe(100);
    expect(body.error.error_subcode).toBe(33);
  });

  it("scripts a refusal in each of its three message styles", async () => {
    fake.setRefusal({ metric: "saved", productType: "REELS", style: "lists-valid" });
    const listed = await json(await get("/v27.0/r1/insights?metric=views,saved", { headers: bearer }));
    expect(listed.error.message).toContain("views");
    fake.setRefusal({ metric: "saved", productType: "REELS", style: "silent" });
    const silent = await json(await get("/v27.0/r1/insights?metric=views,saved", { headers: bearer }));
    expect(silent.error.message).not.toContain("saved");
    // Another product type is not affected.
    const feed = await get("/v27.0/c1/insights?metric=saved", { headers: bearer });
    expect(feed.status).toBe(200);
  });
});

describe("the fake Instagram: the token, header or query", () => {
  it("accepts the header and records it", async () => {
    expect((await get("/v27.0/me", { headers: bearer })).status).toBe(200);
    const [call] = fake.callsTo("me");
    expect(call?.placement).toBe("header");
    expect(call?.token).toBe(TOKEN);
    expect(call?.version).toBe("v27.0");
  });

  it("accepts the query parameter and records it", async () => {
    expect((await get(`/v27.0/me?access_token=${TOKEN}`)).status).toBe(200);
    expect(fake.callsTo("me")[0]?.placement).toBe("query");
  });

  it("records both when both are sent, and none when none is", async () => {
    await get(`/v27.0/me?access_token=${TOKEN}`, { headers: bearer });
    await get("/v27.0/me");
    expect(fake.callsTo("me").map((c) => c.placement)).toEqual(["both", "none"]);
  });

  it("answers 400 code 190 for an unknown, absent or revoked token", async () => {
    for (const init of [{ headers: { authorization: "Bearer nope" } }, {}]) {
      const response = await get("/v27.0/me", init);
      expect(response.status).toBe(400);
      expect((await json(response)).error.code).toBe(190);
    }
    fake.revoke(TOKEN);
    expect((await json(await get("/v27.0/me", { headers: bearer }))).error.code).toBe(190);
  });

  it("records the names of the query parameters and never their values", async () => {
    await get(`/v27.0/me?fields=user_id&access_token=${TOKEN}`);
    expect(fake.callsTo("me")[0]?.queryKeys).toEqual(["fields", "access_token"]);
  });
});

describe("the fake Instagram: OAuth", () => {
  it("serves an authorize page with the four choices, linking back to the redirect URI with a state and a code (or the refusal)", async () => {
    const redirect = "http://localhost:5173/social/connect/instagram";
    const response = await get(`/oauth/authorize?client_id=1&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&scope=a&state=STATE123&force_reauth=true`);
    expect(response.status).toBe(200);
    const html = await response.text();
    for (const label of ["allow as welldsagl", "allow as another account", "allow as non-tester", "cancel"]) expect(html).toContain(label);
    const href = (id: string) => /href="([^"]+)"/.exec(html.slice(html.indexOf(`id="${id}"`)))![1]!.replaceAll("&#38;", "&");
    expect(href("allow-welldsagl")).toStartWith(`${redirect}?code=fake-code-welldsagl-`);
    expect(href("allow-welldsagl")).toContain("state=STATE123");
    expect(href("allow-welldsagl")).toEndWith("#_");
    expect(href("cancel")).toContain("error=access_denied");
    expect(href("cancel")).toContain("error_reason=user_denied");
    expect(fake.callsTo("authorize")[0]?.params).toMatchObject({ state: "STATE123", force_reauth: "true", response_type: "code" });
  });

  it("refuses an authorize request whose redirect_uri is not a URL", async () => {
    expect((await get("/oauth/authorize?redirect_uri=nonsense")).status).toBe(400);
  });

  const authorize = async (id: string): Promise<string> => {
    const html = await (await get(`/oauth/authorize?redirect_uri=${encodeURIComponent("http://localhost:5173/x")}&state=s`)).text();
    const href = /href="([^"]+)"/.exec(html.slice(html.indexOf(`id="${id}"`)))![1]!.replaceAll("&#38;", "&");
    return new URL(href).searchParams.get("code") ?? "";
  };
  const exchange = (code: string, extra: Record<string, string> = {}) =>
    get("/oauth/access_token", {
      method: "POST",
      body: new URLSearchParams({ client_id: "app", client_secret: "secret", grant_type: "authorization_code", redirect_uri: "http://localhost:5173/x", code, ...extra }),
    });

  it("exchanges a code once for a short token, the user and the granted scopes, in the documented shape", async () => {
    const code = await authorize("allow-welldsagl");
    const response = await exchange(code);
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].access_token).toBe(FAKE_ACCOUNTS.welldsagl.shortToken);
    expect(body.data[0].permissions).toBe("instagram_business_basic,instagram_business_manage_insights");
    expect(fake.callsTo("token")[0]?.params).toMatchObject({ client_id: "app", grant_type: "authorization_code" });
    // Single use.
    const again = await exchange(code);
    expect(again.status).toBe(400);
    expect((await json(again)).error_message).toContain("has been used");
  });

  it("exchanges the other persona's code for the other account's token", async () => {
    expect((await json(await exchange(await authorize("allow-other")))).data[0].access_token).toBe(FAKE_ACCOUNTS.other.shortToken);
  });

  it("refuses the non-tester's code with the developer-role message", async () => {
    const response = await exchange(await authorize("allow-nontester"));
    expect(response.status).toBe(400);
    expect((await json(response)).error_message).toMatch(/developer role/i);
  });

  it("refuses an unknown code, a missing parameter and (when told) a wrong app", async () => {
    expect((await exchange("nope")).status).toBe(400);
    expect((await exchange("x", { code: "" })).status).toBe(400);
    fake.expectApp({ appId: "the-app", redirectUri: "http://localhost:5173/x" });
    const wrong = await exchange(await authorize("allow-welldsagl"));
    expect((await json(wrong)).error_message).toBe("Invalid client_id");
  });

  it("reports the scopes it was told to grant", async () => {
    fake.setGrantedPermissions(["instagram_business_basic"]);
    expect((await json(await exchange(await authorize("allow-welldsagl")))).data[0].permissions).toBe("instagram_business_basic");
  });

  it("upgrades a short token to a long one, refuses any other, and refreshes a long one", async () => {
    const { shortToken, longToken, refreshedToken } = FAKE_ACCOUNTS.welldsagl;
    const upgraded = await json(await get(`/access_token?grant_type=ig_exchange_token&client_secret=s&access_token=${shortToken}`));
    expect(upgraded).toMatchObject({ access_token: longToken, expires_in: 5184000 });
    expect((await json(await get(`/access_token?grant_type=ig_exchange_token&client_secret=s&access_token=${longToken}`))).error.code).toBe(190);
    const refreshed = await json(await get(`/refresh_access_token?grant_type=ig_refresh_token&access_token=${longToken}`));
    expect(refreshed).toMatchObject({ access_token: refreshedToken, expires_in: 5184000 });
    expect((await json(await get("/refresh_access_token?grant_type=ig_refresh_token&access_token=nope"))).error.code).toBe(190);
    expect(fake.callsTo("upgrade")).toHaveLength(2);
    expect(fake.callsTo("refresh")).toHaveLength(2);
  });
});

describe("the fake Instagram: switchable failures", () => {
  const status = async (path: string) => (await get(path, { headers: bearer })).status;

  it("fails every call of a scope until cleared, and only that scope", async () => {
    fake.setFailure("me", "http500");
    expect(await status("/v27.0/me")).toBe(500);
    expect(await status("/v27.0/me")).toBe(500);
    expect(await status("/v27.0/me/stories")).toBe(200);
    fake.setFailure("me", null);
    expect(await status("/v27.0/me")).toBe(200);
  });

  it("fails only the next N calls when told", async () => {
    fake.setFailure("data", "http429", { times: 2 });
    expect([await status("/v27.0/me"), await status("/v27.0/me/media"), await status("/v27.0/me")]).toEqual([429, 429, 200]);
  });

  for (const [mode, expectedStatus, code] of [
    ["http500", 500, 2],
    ["http503", 503, undefined],
    ["http429", 429, 613],
    ["code190", 400, 190],
    ["code4", 400, 4],
    ["code10", 400, 10],
    ["code100", 400, 100],
  ] as const) {
    it(`plays ${mode}`, async () => {
      fake.setFailure("me", mode);
      const response = await get("/v27.0/me", { headers: bearer });
      expect(response.status).toBe(expectedStatus);
      if (code !== undefined) expect((await json(response)).error.code).toBe(code);
    });
  }

  it("fails one media's insights by id, and code100-multi only a multi-metric request", async () => {
    fake.setFailure("insights:r1", "code10");
    expect(await status("/v27.0/r1/insights?metric=views")).toBe(400);
    expect(await status("/v27.0/r2/insights?metric=views")).toBe(200);
    fake.reset();
    fake.setFailure("insights", "code100-multi");
    expect(await status("/v27.0/r1/insights?metric=views,reach")).toBe(400);
    expect(await status("/v27.0/r1/insights?metric=views")).toBe(200);
  });

  it("echoes the request URL, the token and the metrics in a 400 (the AC-3.2 worst case)", async () => {
    fake.setFailure("me", "echo400");
    const body = await json(await get(`/v27.0/me?access_token=${TOKEN}`));
    expect(body.error.message).toContain(TOKEN);
    expect(body.error.message).toContain("/v27.0/me");
  });

  it("redirects, counts hits on the target, and serves an oversize or unreadable body", async () => {
    fake.setFailure("me", "redirect");
    const redirected = await get("/v27.0/me", { headers: bearer });
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get("location")).toBe(`${fake.url}/__redirected`);
    expect(fake.redirectedHits()).toBe(0);
    await get("/__redirected");
    expect(fake.redirectedHits()).toBe(1);
    fake.setFailure("me", "oversize");
    expect((await get("/v27.0/me", { headers: bearer }).then((r) => r.text())).length).toBeGreaterThan(1024 * 1024);
    fake.setFailure("me", "malformed");
    await expect(get("/v27.0/me", { headers: bearer }).then((r) => r.json())).rejects.toThrow();
  });

  it("hangs until the caller gives up", async () => {
    fake.setFailure("me", "hang");
    const controller = new AbortController();
    const pending = get("/v27.0/me", { headers: bearer, signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    await expect(pending).rejects.toThrow();
  });

  it("fails the token routes by their own scope", async () => {
    fake.setFailure("refresh", "http500");
    expect((await get(`/refresh_access_token?grant_type=ig_refresh_token&access_token=${TOKEN}`)).status).toBe(500);
    fake.setFailure("token", "http503");
    expect((await get("/oauth/access_token", { method: "POST", body: new URLSearchParams({ code: "x" }) })).status).toBe(503);
  });
});

describe("the fake Instagram: the fake CDN, paging control and call log", () => {
  it("serves a JPEG, a PNG, an SVG, a mismatched file and one byte over 10 MiB", async () => {
    const jpeg = new Uint8Array(await (await get("/cdn/r1.jpg")).arrayBuffer());
    expect([...jpeg.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect((await get("/cdn/r1.jpg")).headers.get("content-type")).toBe("image/jpeg");
    expect((await get("/cdn/a.png")).headers.get("content-type")).toBe("image/png");
    expect((await get("/cdn/a.svg")).headers.get("content-type")).toBe("image/svg+xml");
    const mismatch = await get("/cdn/mismatch.jpg");
    expect(mismatch.headers.get("content-type")).toBe("image/jpeg");
    expect([...new Uint8Array(await mismatch.arrayBuffer()).slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect((await (await get("/cdn/huge.jpg")).arrayBuffer()).byteLength).toBe(10 * 1024 * 1024 + 1);
    expect(fake.callsTo("cdn")).toHaveLength(6);
    expect(fake.callsTo("cdn")[0]?.path).toBe("/cdn/r1.jpg");
  });

  it("serves pictures a browser can decode (the e2e looks at them), not only bytes that start like one", async () => {
    const jpeg = new Uint8Array(await (await get("/cdn/r1.jpg")).arrayBuffer());
    const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
    expect(hex(jpeg)).toContain("ffda"); // a scan: the entropy-coded data of the picture
    expect(hex(jpeg.slice(-2))).toBe("ffd9");
    expect(Buffer.from(await (await get("/cdn/a.png")).arrayBuffer()).includes("IDAT")).toBe(true);
  });

  it("answers 404 for a picture the CDN has, when told (`http404`, scope `cdn`), and only for the CDN", async () => {
    expect((await get("/cdn/r1.jpg")).status).toBe(200);
    fake.setFailure("cdn", "http404");
    const gone = await get("/cdn/r1.jpg");
    expect(gone.status).toBe(404);
    expect(gone.headers.get("content-type")).not.toBe("image/jpeg");
    expect((await get("/v27.0/me", { headers: bearer })).status).toBe(200);
    expect(fake.callsTo("cdn").map((c) => c.status)).toEqual([200, 404]);
    fake.setFailure("cdn", null);
    expect((await get("/cdn/r1.jpg")).status).toBe(200);
  });

  it("points `next` at another origin when told", async () => {
    fake.setPagingNextOrigin("https://evil.example");
    const body = await json(await get("/v27.0/me/media?limit=1", { headers: bearer }));
    expect(new URL(body.paging.next).origin).toBe("https://evil.example");
  });

  it("records a children request, so a test can prove there was none", async () => {
    await get("/v27.0/c1/children", { headers: bearer });
    expect(fake.callsTo("children")).toHaveLength(1);
  });

  it("records insights metrics and media ids, and forgets everything on reset", async () => {
    await get("/v27.0/r1/insights?metric=views,reach", { headers: bearer });
    expect(fake.callsTo("insights")[0]).toMatchObject({ mediaId: "r1", metrics: ["views", "reach"], status: 200 });
    fake.setFailure("me", "http500");
    fake.setMedia([]);
    fake.reset();
    expect(fake.calls).toHaveLength(0);
    expect((await get("/v27.0/me", { headers: bearer })).status).toBe(200);
    expect((await json(await get("/v27.0/me/media", { headers: bearer }))).data).toHaveLength(defaultMedia(new Date()).length);
  });

  it("is controllable over HTTP for the e2e", async () => {
    await get("/__fake/failure", { method: "POST", body: JSON.stringify({ scope: "me", mode: "http500", times: 1 }) });
    expect((await get("/v27.0/me", { headers: bearer })).status).toBe(500);
    expect((await get("/v27.0/me", { headers: bearer })).status).toBe(200);
    const log = await json(await get("/__fake/calls"));
    expect(log.calls).toHaveLength(2);
    await get("/__fake/reset", { method: "POST" });
    expect(fake.calls).toHaveLength(0);
    expect((await get("/__fake/nope")).status).toBe(404);
  });
});

describe("bun run fake:instagram", () => {
  it("serves the fake on the port FAKE_INSTAGRAM_PORT names (4999 by default)", async () => {
    const child = Bun.spawn(["bun", "run", "scripts/fake-instagram.ts"], { env: { ...process.env, FAKE_INSTAGRAM_PORT: "0" }, stdout: "pipe", stderr: "pipe" });
    try {
      const reader = child.stdout.getReader();
      const { value } = await reader.read();
      const origin = /fake instagram on (http:\/\/127\.0\.0\.1:\d+)/.exec(new TextDecoder().decode(value))?.[1];
      expect(origin).toBeDefined();
      const response = await fetch(`${origin}/v27.0/me?fields=username`, { headers: bearer });
      expect(await response.json()).toEqual({ username: "welldsagl" });
    } finally {
      child.kill();
    }
  });

  it("names the default port in the script and the package.json entry", async () => {
    const script = await Bun.file("scripts/fake-instagram.ts").text();
    expect(script).toContain("4999");
    const pkg = (await Bun.file("package.json").json()) as { scripts: Record<string, string> };
    expect(pkg.scripts["fake:instagram"]).toBe("bun run scripts/fake-instagram.ts");
  });
});

describe("the fake Instagram: a failure scoped to one token", () => {
  it("fails only requests presenting that token", async () => {
    fake.setFailure("me", "http500", { token: TOKEN });
    expect((await get("/v27.0/me?fields=user_id", { headers: bearer })).status).toBe(500);
    const other = FAKE_ACCOUNTS.other.longToken;
    expect((await get("/v27.0/me?fields=user_id", { headers: { authorization: `Bearer ${other}` } })).status).toBe(200);
  });
});
