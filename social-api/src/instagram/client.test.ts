import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { defaultMedia, FAKE_ACCOUNTS, startFakeInstagram, type FakeMedia } from "../../test-support/fakeInstagram";
import { Secret } from "../lib/secret";
import { createInstagramClient, type InstagramClient } from "./client";
import { MAX_MEDIA_PAGES, MEDIA_FIELDS } from "./constants";
import { IgError, type IgErrorKind } from "./errors";
import { fakeEndpoints } from "./request";

const fake = startFakeInstagram();
afterAll(() => fake.stop());
beforeEach(() => fake.reset());

const account = FAKE_ACCOUNTS.welldsagl;
const token = new Secret(account.longToken);
const APP_SECRET = "app-secret-sentinel-for-the-client-test";
const app = { appId: "1234567890", appSecret: new Secret(APP_SECRET), redirectUri: "http://localhost:5173/social/connect/instagram" };

const client = (extra: Partial<Parameters<typeof createInstagramClient>[0]> = {}): InstagramClient =>
  createInstagramClient({ endpoints: fakeEndpoints(fake.url), app, ...extra });

const failure = async (promise: Promise<unknown>): Promise<IgError> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(IgError);
    return error as IgError;
  }
  throw new Error("expected an IgError");
};

const DAY = 24 * 60 * 60 * 1000;
const feedMedia = (id: string, publishedAt: Date): FakeMedia => ({ id, mediaType: "IMAGE", productType: "FEED", publishedAt });

describe("account", () => {
  it("reads the professional account", async () => {
    expect(await client().account(token)).toEqual({ userId: account.userId, username: "welldsagl", followersCount: 1234, followsCount: 50, mediaCount: 6 });
  });

  it("sends the token as a Bearer header, never in the query, to the versioned path", async () => {
    await client().account(token);
    const [call] = fake.callsTo("me");
    expect(call).toMatchObject({ placement: "header", version: "v27.0", token: account.longToken });
    expect(call?.queryKeys).toEqual(["fields"]);
  });

  it("falls back to the query parameter when told to (risk R-1)", async () => {
    await client({ tokenPlacement: "query" }).account(token);
    expect(fake.callsTo("me")[0]?.placement).toBe("query");
  });

  it("refuses an id that already lost digits in JSON parsing, and an answer without a username", async () => {
    // The fake answers a string; stub the two bad shapes with an injected fetch.
    const answer = (body: unknown) => client({ fetch: (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch }).account(token);
    expect((await failure(answer({ user_id: 17841400000000001, username: "u" }))).kind).toBe("instagram_unavailable");
    expect((await failure(answer({ user_id: "1" }))).kind).toBe("instagram_unavailable");
    expect(await answer({ user_id: 17, username: "u" })).toMatchObject({ userId: "17" });
  });

  const kinds: ReadonlyArray<readonly [Parameters<typeof fake.setFailure>[1], IgErrorKind, number | undefined, number | undefined]> = [
    ["code190", "token_invalid", 400, 190],
    ["http429", "rate_limited", 429, 613],
    ["code4", "rate_limited", 400, 4],
    ["http500", "instagram_unavailable", 500, 2],
    ["http503", "instagram_unavailable", 503, undefined],
    ["code100", "invalid_parameter", 400, 100],
    ["malformed", "instagram_unavailable", undefined, undefined],
    ["oversize", "instagram_unavailable", undefined, undefined],
  ];
  for (const [mode, kind, status, code] of kinds) {
    it(`classifies ${mode} as ${kind}`, async () => {
      fake.setFailure("me", mode);
      const error = await failure(client().account(token));
      expect(error.kind).toBe(kind);
      if (status !== undefined) expect(error.status).toBe(status);
      if (code !== undefined) expect(error.code).toBe(code);
    });
  }

  it("classifies a token Instagram does not know as token_invalid", async () => {
    fake.revoke(account.longToken);
    expect((await failure(client().account(token))).kind).toBe("token_invalid");
  });

  it("never follows a redirect: the target is not requested", async () => {
    fake.setFailure("me", "redirect");
    expect((await failure(client().account(token))).kind).toBe("instagram_unavailable");
    expect(fake.redirectedHits()).toBe(0);
  });

  it("gives up on a call that hangs (the per-call timeout) and on the run's deadline", async () => {
    fake.setFailure("me", "hang");
    expect((await failure(client({ timeoutMs: 50 }).account(token))).kind).toBe("instagram_unavailable");
    const controller = new AbortController();
    const pending = failure(client({ signal: controller.signal }).account(token));
    setTimeout(() => controller.abort(), 30);
    expect((await pending).kind).toBe("instagram_unavailable");
  });

  it("answers unavailable for a connection that cannot be made, with nothing of Bun's message", async () => {
    const closed = startFakeInstagram();
    const origin = closed.url;
    closed.stop();
    await Bun.sleep(20);
    const error = await failure(createInstagramClient({ endpoints: fakeEndpoints(origin) }).account(token));
    expect(error.kind).toBe("instagram_unavailable");
    expect(error.message).toBe("instagram call failed: instagram_unavailable");
    expect(error.cause).toBeUndefined();
    expect(error.detail).toBeUndefined();
  });
});

describe("listMedia", () => {
  it("lists the prototype's media newest first and stops at the first one older than 60 days", async () => {
    const listing = await client().listMedia(token, new Date());
    expect(listing.media.map((m) => m.id)).toEqual(["r1", "r3", "c1", "r2", "mid"]);
    expect(listing).toMatchObject({ pages: 1, malformed: 0, truncated: false });
  });

  it("maps a media: the product type uppercased, the counters, the CDN URLs, the time as a Date", async () => {
    const listing = await client().listMedia(token, new Date());
    const c1 = listing.media.find((m) => m.id === "c1");
    expect(c1).toMatchObject({ mediaType: "CAROUSEL_ALBUM", productType: "FEED", likeCount: 40, commentsCount: 3, mediaUrl: `${fake.url}/cdn/c1.jpg`, thumbnailUrl: null, permalink: "https://www.instagram.com/p/c1/" });
    expect(c1?.publishedAt).toBeInstanceOf(Date);
    expect(listing.media.find((m) => m.id === "r1")?.thumbnailUrl).toBe(`${fake.url}/cdn/r1.jpg`);
  });

  it("asks for 50 per page and never requests `children`", async () => {
    await client().listMedia(token, new Date());
    await client().listStories(token);
    expect(MEDIA_FIELDS).not.toContain("children");
    expect(fake.callsTo("media")[0]?.queryKeys).toEqual(["fields", "limit"]);
    expect(fake.callsTo("children")).toHaveLength(0);
    expect(fake.calls.every((c) => !c.path.includes("children"))).toBe(true);
  });

  describe("the 60-day stop: inTrackingWindow, strictly", () => {
    const at = new Date("2026-12-23T10:00:00.000Z");
    it("includes a media published 1 ms inside the window and excludes one exactly at `at − 60 d`", async () => {
      fake.setMedia([feedMedia("in", new Date(at.getTime() - 60 * DAY + 1)), feedMedia("edge", new Date(at.getTime() - 60 * DAY)), feedMedia("after-edge", new Date(at.getTime() - 61 * DAY))]);
      const listing = await client().listMedia(token, at);
      expect(listing.media.map((m) => m.id)).toEqual(["in"]);
    });

    it("stops paging at the first media outside the window (the pages after it are never read)", async () => {
      // 120 media: 70 inside the window (two pages of 50 hold 100), then the rest older. Page 2 holds the first old one.
      const list: FakeMedia[] = [];
      for (let i = 0; i < 120; i += 1) list.push(feedMedia(`m${i}`, new Date(at.getTime() - (i < 70 ? i * 0.5 : 61 + i) * DAY)));
      fake.setMedia(list);
      const listing = await client().listMedia(token, at);
      expect(listing.media).toHaveLength(70);
      expect(listing.pages).toBe(2);
      expect(fake.callsTo("media")).toHaveLength(2);
    });
  });

  describe("paging", () => {
    const manyRecent = (n: number): FakeMedia[] => Array.from({ length: n }, (_, i) => feedMedia(`p${i}`, new Date(Date.now() - i * 1000)));

    it("follows paging.next, sends the token in the header and strips access_token from the followed URL", async () => {
      fake.setMedia(manyRecent(120));
      const listing = await client().listMedia(token, new Date());
      expect(listing.media).toHaveLength(120);
      expect(listing.pages).toBe(3);
      const calls = fake.callsTo("media");
      expect(calls).toHaveLength(3);
      for (const call of calls) {
        expect(call.placement).toBe("header");
        expect(call.queryKeys).not.toContain("access_token");
      }
      expect(calls[1]?.queryKeys).toContain("after");
    });

    it("refuses a next whose host is not Graph's and sends nothing there (not even the token)", async () => {
      const elsewhere = startFakeInstagram();
      try {
        fake.setMedia(manyRecent(120));
        fake.setPagingNextOrigin(elsewhere.url);
        const error = await failure(client().listMedia(token, new Date()));
        expect(error.kind).toBe("instagram_unavailable");
        expect(elsewhere.calls).toHaveLength(0);
        expect(fake.callsTo("media")).toHaveLength(1);
      } finally {
        elsewhere.stop();
      }
    });

    for (const [name, next] of [
      ["a lookalike host", "https://graph.instagram.com.evil.example/v27.0/me/media?after=1"],
      ["userinfo in front of the real host", "https://graph.instagram.com@evil.example/v27.0/me/media"],
      ["a scheme change", "http://graph.instagram.com/v27.0/me/media"],
      ["a port", "https://graph.instagram.com:8443/v27.0/me/media"],
      ["not a URL", "::::"],
      ["a number", 7],
    ] as const) {
      it(`refuses ${name} in paging.next`, async () => {
        const seen: string[] = [];
        const fetchImpl = (async (input: URL | Request | string) => {
          seen.push(String(input));
          return new Response(JSON.stringify({ data: [{ id: "m", timestamp: new Date().toISOString() }], paging: { next } }));
        }) as unknown as typeof fetch;
        const live = createInstagramClient({ endpoints: { graph: "https://graph.instagram.com", api: "https://api.instagram.com", www: "https://www.instagram.com" }, fetch: fetchImpl });
        expect((await failure(live.listMedia(token, new Date()))).kind).toBe("instagram_unavailable");
        expect(seen).toHaveLength(1);
      });
    }

    it("reads at most 20 pages (1 000 media) and says it was cut short", async () => {
      fake.setMedia(manyRecent(1100));
      const listing = await client().listMedia(token, new Date());
      expect(listing.pages).toBe(MAX_MEDIA_PAGES);
      expect(listing.media).toHaveLength(1000);
      expect(listing.truncated).toBe(true);
      expect(fake.callsTo("media")).toHaveLength(20);
    });

    it("skips an item that is not a media and counts it", async () => {
      const fetchImpl = (async () => new Response(JSON.stringify({ data: [null, { id: "x" }, { id: "y", timestamp: "not a time" }, { id: "ok", timestamp: new Date().toISOString() }] }))) as unknown as typeof fetch;
      const listing = await createInstagramClient({ endpoints: fakeEndpoints(fake.url), fetch: fetchImpl }).listMedia(token, new Date());
      expect(listing.media.map((m) => m.id)).toEqual(["ok"]);
      expect(listing.malformed).toBe(3);
    });
  });

  it("reads a page whose data is not an array as unavailable", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ data: "nope" }))) as unknown as typeof fetch;
    expect((await failure(createInstagramClient({ endpoints: fakeEndpoints(fake.url), fetch: fetchImpl }).listMedia(token, new Date()))).kind).toBe("instagram_unavailable");
  });

  it("classifies a failing listing the way a run needs: a dead token and a rate limit stop it, a 5xx is retried later", async () => {
    for (const [mode, kind] of [["code190", "token_invalid"], ["code4", "rate_limited"], ["http500", "instagram_unavailable"]] as const) {
      fake.setFailure("media", mode);
      expect((await failure(client().listMedia(token, new Date()))).kind).toBe(kind);
    }
  });
});

describe("listStories", () => {
  it("lists story s1", async () => {
    const stories = await client().listStories(token);
    expect(stories).toHaveLength(1);
    expect(stories[0]).toMatchObject({ id: "s1", productType: "STORY", mediaUrl: `${fake.url}/cdn/s1.jpg` });
  });

  it("answers an empty list for no data", async () => {
    fake.setStories([]);
    expect(await client().listStories(token)).toEqual([]);
  });

  it("fails like any read", async () => {
    fake.setFailure("stories", "http500");
    expect((await failure(client().listStories(token))).kind).toBe("instagram_unavailable");
  });
});

describe("insights", () => {
  it("asks for exactly the metrics given, on the media's own path", async () => {
    const answer = await client().insights(token, "r1", ["views", "reach"]);
    expect(answer.data).toHaveLength(2);
    expect(fake.callsTo("insights")[0]).toMatchObject({ mediaId: "r1", metrics: ["views", "reach"], placement: "header", version: "v27.0" });
  });

  it("refuses a media id that could change the path, before sending anything", async () => {
    for (const id of ["../me", "a/b", "a?b=c", "", "a b", "%2e%2e"]) {
      expect((await failure(client().insights(token, id, ["views"]))).kind).toBe("invalid_parameter");
    }
    expect(fake.calls).toHaveLength(0);
  });
});

describe("the token operations", () => {
  it("exchanges an authorization code (a form POST to the API host) for the short token and the granted scopes", async () => {
    fake.expectApp({ appId: app.appId, appSecret: APP_SECRET, redirectUri: app.redirectUri });
    const html = await (await fetch(`${fake.url}/oauth/authorize?redirect_uri=${encodeURIComponent(app.redirectUri)}&state=s`)).text();
    const href = /href="([^"]+)"/.exec(html.slice(html.indexOf('id="allow-welldsagl"')))![1]!.replaceAll("&#38;", "&");
    const code = new URL(href).searchParams.get("code")!;
    const result = await client().exchangeCode(new Secret(code));
    expect(result.accessToken.reveal()).toBe(account.shortToken);
    expect(result.permissions).toEqual(["instagram_business_basic", "instagram_business_manage_insights"]);
    const [call] = fake.callsTo("token");
    expect(call).toMatchObject({ method: "POST", status: 200, params: { client_id: app.appId, grant_type: "authorization_code", redirect_uri: app.redirectUri } });
    // The code and the secret travel in the form body, never in the URL.
    expect(call?.queryKeys).toEqual([]);
    expect(String(result.accessToken)).toBe("[redacted]");
  });

  it("reports a grant without the insights scope as it is (the caller decides)", async () => {
    fake.setGrantedPermissions(["instagram_business_basic"]);
    const html = await (await fetch(`${fake.url}/oauth/authorize?redirect_uri=${encodeURIComponent(app.redirectUri)}&state=s`)).text();
    const code = new URL(/href="([^"]+)"/.exec(html.slice(html.indexOf('id="allow-welldsagl"')))![1]!.replaceAll("&#38;", "&")).searchParams.get("code")!;
    expect((await client().exchangeCode(new Secret(code))).permissions).toEqual(["instagram_business_basic"]);
  });

  it("reports the non-tester's refusal as client_error with the developer-role message as redacted detail", async () => {
    const html = await (await fetch(`${fake.url}/oauth/authorize?redirect_uri=${encodeURIComponent(app.redirectUri)}&state=s`)).text();
    const code = new URL(/href="([^"]+)"/.exec(html.slice(html.indexOf('id="allow-nontester"')))![1]!.replaceAll("&#38;", "&")).searchParams.get("code")!;
    const error = await failure(client().exchangeCode(new Secret(code)));
    expect(error.kind).toBe("client_error");
    expect(error.status).toBe(400);
    expect(error.detail).toMatch(/developer role/i);
  });

  it("classifies an exchange the platform fails, and one that answers 5xx", async () => {
    expect((await failure(client().exchangeCode(new Secret("unknown")))).kind).toBe("client_error");
    fake.setFailure("token", "http500");
    expect((await failure(client().exchangeCode(new Secret("unknown")))).kind).toBe("instagram_unavailable");
  });

  it("upgrades a short token (token and app secret in the query, the documented form) and reads expires_in", async () => {
    const grant = await client().upgradeToken(new Secret(account.shortToken));
    expect(grant.accessToken.reveal()).toBe(account.longToken);
    expect(grant.expiresInSeconds).toBe(5184000);
    const [call] = fake.callsTo("upgrade");
    expect(call?.queryKeys).toEqual(["grant_type", "client_secret", "access_token"]);
    expect(call?.path).toBe("/access_token");
  });

  it("refuses to upgrade a token that is not a short one", async () => {
    const error = await failure(client().upgradeToken(new Secret(account.longToken)));
    expect(error.kind).toBe("token_invalid");
  });

  it("refreshes a long token", async () => {
    const grant = await client().refreshToken(token);
    expect(grant.accessToken.reveal()).toBe(account.refreshedToken);
    expect(grant.expiresInSeconds).toBe(5184000);
    expect(fake.callsTo("refresh")[0]?.path).toBe("/refresh_access_token");
  });

  it("classifies refresh failures: 190 dead token, 5xx unavailable (the token state is the caller's, AC-2.12)", async () => {
    expect((await failure(client().refreshToken(new Secret("unknown")))).kind).toBe("token_invalid");
    fake.setFailure("refresh", "http500");
    expect((await failure(client().refreshToken(token))).kind).toBe("instagram_unavailable");
    fake.setFailure("refresh", "code4");
    expect((await failure(client().refreshToken(token))).kind).toBe("rate_limited");
  });

  it("reads a grant without a usable token or expiry as unavailable", async () => {
    for (const body of [{}, { access_token: "", expires_in: 5 }, { access_token: "t" }, { access_token: "t", expires_in: -1 }, { access_token: "t", expires_in: "5" }]) {
      const fetchImpl = (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
      expect((await failure(client({ fetch: fetchImpl }).refreshToken(token))).kind).toBe("instagram_unavailable");
    }
  });

  it("needs the Meta app for the exchange and the upgrade, and for nothing else", async () => {
    const bare = createInstagramClient({ endpoints: fakeEndpoints(fake.url) });
    await expect(bare.exchangeCode(new Secret("c"))).rejects.toThrow(TypeError);
    await expect(bare.upgradeToken(new Secret("c"))).rejects.toThrow(TypeError);
    expect((await bare.refreshToken(token)).accessToken.reveal()).toBe(account.refreshedToken);
  });
});
