/**
 * A fake Instagram for social-api's tests, dev stack and e2e (specs/20261222-postforge plan § Test strategy; T5): ONE `Bun.serve` on
 * loopback that plays all three Instagram hosts at once — the authorize page (`www`), the code exchange (`api`), the token upgrade, the
 * refresh and the data reads (`graph`) — plus a fake CDN. It is a port of the prototype's `test/mock-ig.mjs` (media `r1 r2 r3 c1 old`,
 * story `s1`, `profile_visits` refused naming it, the object-valued `navigation`), extended with the OAuth endpoints, sentinel token
 * values, switchable failures and a call log.
 *
 *   const fake = startFakeInstagram();           // port 0: a free port, `fake.url` is its origin
 *   const fake = startFakeInstagram({ port: 4999 });   // `bun run fake:instagram`, the dev stack and the e2e
 *   afterAll(() => fake.stop());  beforeEach(() => fake.reset());
 *
 * What a test scripts: `setFailure(scope, mode, { times })` (5xx, 429, code 190, code 4, code 10, code 100, a 400 that echoes the
 * request URL with the token, a hang, a redirect, an oversize or unreadable answer), `setRefusal` (a metric the platform refuses, with
 * the three message styles a real answer has), `setMedia` / `setStories`, `setGrantedPermissions`, `setPagingNextOrigin`, and
 * `revoke(token)`. What it records: EVERY request that reached it, in arrival order, with where the token travelled (header, query or
 * both), so "the fake recorded no call" means nothing left social-api.
 *
 * The same control is reachable over HTTP for the e2e (`GET /__fake/calls`, `POST /__fake/failure`, `POST /__fake/reset`).
 * It binds 127.0.0.1 only and accepts any `redirect_uri`: it is a test double, never a service.
 *
 * Token values here are SENTINELS (`FAKE_ACCOUNTS`): a test that asserts no answer or log line holds one proves something because the
 * value is distinctive and known.
 */

import type { Server } from "bun";

// ─── The two Instagram accounts and their sentinel values ─────────────────────────────────────────────────────────────

export interface FakeAccount {
  readonly userId: string;
  readonly username: string;
  /** What an authorization code exchanges for (1 hour). */
  readonly shortToken: string;
  /** What the upgrade answers (60 days). */
  readonly longToken: string;
  /** What a refresh answers (60 days). */
  readonly refreshedToken: string;
}

export const FAKE_ACCOUNTS = {
  welldsagl: {
    userId: "17841400000000001",
    username: "welldsagl",
    shortToken: "IGAAshortWELLDSAGLsentinelQ7xK2mZ1",
    longToken: "IGAAlongWELLDSAGLsentinelH5nD8bV3",
    refreshedToken: "IGAArefreshedWELLDSAGLsentinelW2yF6tC9",
  },
  other: {
    userId: "17841400000000002",
    username: "other_account",
    shortToken: "IGAAshortOTHERsentinelR4pL8vJ6",
    longToken: "IGAAlongOTHERsentinelM9cX3kE7",
    refreshedToken: "IGAArefreshedOTHERsentinelZ1gB5sA4",
  },
} as const satisfies Record<string, FakeAccount>;

export type FakePersona = keyof typeof FAKE_ACCOUNTS;

/** The two scopes Connect asks for; a grant without the second is the AC-2.8 "scope_missing" case. */
export const FAKE_SCOPES = ["instagram_business_basic", "instagram_business_manage_insights"] as const;

// ─── Failures ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type FailureMode =
  | "http500"
  | "http503"
  | "http429"
  /** A plain 404 with no body of an image: the CDN's answer for a picture that no longer exists (scope `cdn`, the e2e's "the original has gone"). */
  | "http404"
  | "code190"
  | "code4"
  | "code10"
  /** Code 100 for every request that reaches the scope (a deleted media answers like this). */
  | "code100"
  /** Code 100, naming no metric, only when the request asks for more than one metric (a single-metric request succeeds). */
  | "code100-multi"
  /** A 400 code 100 whose message echoes the request URL, the form body (code, app secret), the token and the metric list: the AC-3.2 worst case. */
  | "echo400"
  | "hang"
  | "redirect"
  | "oversize"
  | "malformed";

/** Where a failure applies: an endpoint, `data` for every Graph read, or `insights:<mediaId>` for one media. */
export type FailureScope = "data" | "me" | "media" | "stories" | "insights" | "token" | "upgrade" | "refresh" | "cdn" | `insights:${string}`;

export interface FailureOptions {
  /** Fail only the next N matching calls (default: every call until `reset` or `setFailure(scope, null)`). */
  readonly times?: number;
  /** Fail only requests that present exactly this token (two accounts, one of them slow or broken). */
  readonly token?: string;
}

// ─── Refusals ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How a refusal of a metric reads in the message of a code-100 answer:
 *  - `names`: "(#100) The following metrics are not available for media product type STORY: [profile_visits]" — Meta's usual form;
 *  - `silent`: names no metric (the prototype's c1 refusal);
 *  - `lists-valid`: "metric[0] must be one of the following values: …" — names the VALID metrics, the form a naive "named means refused"
 *    reading would get wrong.
 */
export type RefusalStyle = "names" | "silent" | "lists-valid";

export interface Refusal {
  readonly metric: string;
  /** Limits the refusal to one product type; absent = every type. */
  readonly productType?: "REELS" | "FEED" | "STORY";
  readonly style: RefusalStyle;
}

// ─── Media ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface FakeMedia {
  readonly id: string;
  readonly mediaType: "VIDEO" | "IMAGE" | "CAROUSEL_ALBUM";
  readonly productType: "REELS" | "FEED" | "STORY";
  readonly caption?: string;
  readonly permalink?: string;
  /** `/cdn/<name>` paths, resolved against the fake's origin when listed. */
  readonly thumbnailPath?: string;
  readonly mediaPath?: string;
  readonly publishedAt: Date;
  readonly likeCount?: number;
  readonly commentsCount?: number;
  /** Metrics the media's insights leave out of the answer ("returns an empty data set instead of 0"). */
  readonly omitMetrics?: readonly string[];
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The prototype's media, with the prototype's ages; `old` is far outside the 60-day tracking window (never stored by a sync) and `mid`
 * (45 days) is inside it but outside a 30-day period: the one a longer period brings back (AC-7.12).
 */
export function defaultMedia(now: Date): FakeMedia[] {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  return [
    { id: "r1", mediaType: "VIDEO", productType: "REELS", caption: "Byte per Byte ep. 3\nCome nasce un'immagine", permalink: "https://www.instagram.com/reel/r1/", thumbnailPath: "/cdn/r1.jpg", publishedAt: ago(2) },
    { id: "r2", mediaType: "VIDEO", productType: "REELS", caption: "Rust #1", permalink: "https://www.instagram.com/reel/r2/", thumbnailPath: "/cdn/r2.jpg", publishedAt: ago(6) },
    { id: "r3", mediaType: "VIDEO", productType: "REELS", caption: "Rust #2", permalink: "https://www.instagram.com/reel/r3/", thumbnailPath: "/cdn/r3.jpg", publishedAt: ago(4) },
    // A carousel: its insights carry no likes or comments, its own counters do (AC-4.4); one row (AC-5.5), never a `children` call.
    { id: "c1", mediaType: "CAROUSEL_ALBUM", productType: "FEED", caption: "Foto della serata", permalink: "https://www.instagram.com/p/c1/", mediaPath: "/cdn/c1.jpg", publishedAt: ago(5), likeCount: 40, commentsCount: 3, omitMetrics: ["likes", "comments"] },
    { id: "mid", mediaType: "IMAGE", productType: "FEED", caption: "di un mese e mezzo fa", permalink: "https://www.instagram.com/p/mid/", mediaPath: "/cdn/c1.jpg", publishedAt: ago(45) },
    { id: "old", mediaType: "IMAGE", productType: "FEED", caption: "vecchio", publishedAt: ago(200) },
  ];
}

export function defaultStories(now: Date): FakeMedia[] {
  return [{ id: "s1", mediaType: "IMAGE", productType: "STORY", permalink: "https://www.instagram.com/stories/welldsagl/s1/", mediaPath: "/cdn/s1.jpg", publishedAt: new Date(now.getTime() - 3600e3) }];
}

// ─── What the platform accepts, written here and not imported from the client, so a wrong constant of the client is caught ──────────

const VALID_METRICS: Record<FakeMedia["productType"], readonly string[]> = {
  REELS: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "viewers", "reposts", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time", "reels_skip_rate"],
  FEED: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "viewers", "reposts", "follows", "profile_visits", "profile_activity"],
  STORY: ["views", "reach", "replies", "shares", "total_interactions", "viewers", "reposts", "navigation", "follows", "profile_visits", "profile_activity", "link_clicks"],
};

const BASE_VALUES: Record<string, number> = {
  views: 1000,
  reach: 700,
  likes: 50,
  comments: 4,
  saved: 12,
  shares: 9,
  total_interactions: 75,
  viewers: 650,
  reposts: 2,
  replies: 6,
  follows: 3,
  profile_activity: 8,
  link_clicks: 5,
  reels_skip_rate: 30,
  ig_reels_avg_watch_time: 8200,
  ig_reels_video_view_total_time: 3_600_000,
};

const FACTOR: Record<string, number> = { r2: 0.3, r3: 1.4 };

// ─── Recorded calls ────────────────────────────────────────────────────────────────────────────────────────────────────

export type Endpoint = "authorize" | "token" | "upgrade" | "refresh" | "me" | "media" | "stories" | "insights" | "children" | "cdn" | "redirected" | "other";

export interface RecordedCall {
  readonly endpoint: Endpoint;
  readonly method: string;
  readonly path: string;
  /** `v27.0` for a versioned Graph read, null for the unversioned token routes and the rest. */
  readonly version: string | null;
  /** The NAMES of the query parameters, never their values. */
  readonly queryKeys: readonly string[];
  /** Where the token travelled: `Authorization: Bearer`, the `access_token` query parameter, both or neither. */
  readonly placement: "header" | "query" | "both" | "none";
  /** The token value that was presented (test double: values are sentinels). */
  readonly token: string | null;
  /** `insights`: the metrics asked for, in order. */
  readonly metrics?: readonly string[];
  /** `insights` and `children`: the media id. */
  readonly mediaId?: string;
  /** The non-secret parameters of `authorize` and `token`, for the tests of the authorize URL and the exchange. */
  readonly params?: Readonly<Record<string, string>>;
  readonly status: number;
}

export interface FakeInstagram {
  /** The origin, `http://127.0.0.1:<port>`. */
  readonly url: string;
  readonly calls: RecordedCall[];
  callsTo(endpoint: Endpoint): RecordedCall[];
  /** Hits on the redirect target: it must stay 0 when the client refuses redirects. */
  readonly redirectedHits: () => number;
  setFailure(scope: FailureScope, mode: FailureMode | null, options?: FailureOptions): void;
  setRefusal(refusal: Refusal): void;
  clearRefusals(): void;
  setMedia(media: readonly FakeMedia[]): void;
  setStories(stories: readonly FakeMedia[]): void;
  /** What the code exchange reports as granted (default both scopes). */
  setGrantedPermissions(permissions: readonly string[]): void;
  /** What the exchange expects of the Meta app, when a test wants it checked (T7); absent = anything non-empty. */
  expectApp(app: { appId?: string; appSecret?: string; redirectUri?: string }): void;
  /** Where `paging.next` points: an origin other than the fake's, to prove the host check. */
  setPagingNextOrigin(origin: string | null): void;
  /** A token Instagram answers 190 for from now on. */
  revoke(token: string): void;
  /** An authorization code as the authorize page would hand it back after consent by `persona` (T7: the tests' return from Instagram). */
  issueCode(persona: FakePersona | "nontester"): string;
  /** Forgets calls, failures, refusals, revocations, grants and media, as at start. */
  reset(): void;
  stop(): void;
}

export interface FakeInstagramOptions {
  /** 0 (default) = any free port. */
  readonly port?: number;
  /** The clock for media ages; default now. */
  readonly now?: () => Date;
}

// ─── The server ────────────────────────────────────────────────────────────────────────────────────────────────────────

interface ActiveFailure {
  readonly mode: FailureMode;
  readonly token?: string;
  remaining: number;
}

const JSON_HEADERS = { "content-type": "application/json" } as const;

const jsonResponse = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

const igError = (status: number, code: number, message: string, subcode?: number): Response =>
  jsonResponse(status, { error: { message, type: "OAuthException", code, ...(subcode === undefined ? {} : { error_subcode: subcode }), fbtrace_id: "FAKE" } });

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// A signature is all T10's copy checks and nothing here is ever decoded by social-api; but the e2e looks at the picture in a real browser
// (T20: "a thumbnail still shows"), and a browser refuses bytes that only START like an image, so these two are real 4 x 4 pictures.
const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const JPEG = fromBase64("/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAEAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCQBdK//9k=");
const PNG = fromBase64("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAI0lEQVR4AYTIMQ0AAAwCwQZ/NVSldQMrYeGTXw63Tx8TdRAAAAD//1+gC1AAAAAGSURBVAMAbGYKgeuYz3sAAAAASUVORK5CYII=");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
/** One byte over the 10 MiB thumbnail cap of T10. */
const HUGE_BYTES = 10 * 1024 * 1024 + 1;

export function startFakeInstagram(options: FakeInstagramOptions = {}): FakeInstagram {
  const clock = options.now ?? (() => new Date());

  // Mutable state, restored by `reset()`.
  let calls: RecordedCall[] = [];
  const failures = new Map<string, ActiveFailure>();
  let refusals: Refusal[] = [];
  let media: FakeMedia[] = [];
  let stories: FakeMedia[] = [];
  let granted: string[] = [];
  let expectedApp: { appId?: string; appSecret?: string; redirectUri?: string } = {};
  let pagingNextOrigin: string | null = null;
  let revoked = new Set<string>();
  let issuedCodes = new Map<string, FakePersona | "nontester">();
  let usedCodes = new Set<string>();
  let insightsRequests = 0;
  let redirectedHits = 0;
  let codeSeq = 0;

  const defaultRefusals = (): Refusal[] => [{ metric: "profile_visits", style: "names" }];
  const resetState = () => {
    calls = [];
    failures.clear();
    refusals = defaultRefusals();
    const now = clock();
    media = defaultMedia(now);
    stories = defaultStories(now);
    granted = [...FAKE_SCOPES];
    expectedApp = {};
    pagingNextOrigin = null;
    revoked = new Set();
    issuedCodes = new Map();
    usedCodes = new Set();
    insightsRequests = 0;
    redirectedHits = 0;
  };
  resetState();

  const personaOfToken = (token: string): FakeAccount | null => {
    if (revoked.has(token)) return null;
    for (const account of Object.values(FAKE_ACCOUNTS) as FakeAccount[]) {
      if (token === account.shortToken || token === account.longToken || token === account.refreshedToken) return account;
    }
    return null;
  };

  const takeFailure = (presented: string | null, ...scopes: string[]): FailureMode | null => {
    for (const scope of scopes) {
      const failure = failures.get(scope);
      if (failure === undefined) continue;
      if (failure.token !== undefined && failure.token !== presented) continue;
      if (failure.remaining <= 0) {
        failures.delete(scope);
        continue;
      }
      if (Number.isFinite(failure.remaining)) failure.remaining -= 1;
      return failure.mode;
    }
    return null;
  };

  const server: Server<undefined> = Bun.serve({
    port: options.port ?? 0,
    hostname: "127.0.0.1",
    // The hang failure holds a request open on purpose; do not let the server cut it first.
    idleTimeout: 0,
    async fetch(req) {
      const origin = `http://127.0.0.1:${server.port}`;
      const url = new URL(req.url);

      // ─── Control surface (e2e and dev) — not recorded ───
      if (url.pathname.startsWith("/__fake/")) return control(req, url);

      const versionMatch = /^\/(v\d+\.\d+)(\/.*)$/.exec(url.pathname);
      const version = versionMatch?.[1] ?? null;
      const path = versionMatch?.[2] ?? url.pathname;

      // Where the token travelled.
      const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;
      const queryToken = url.searchParams.get("access_token");
      const token = bearer ?? queryToken;
      const placement: RecordedCall["placement"] = bearer !== null && queryToken !== null ? "both" : bearer !== null ? "header" : queryToken !== null ? "query" : "none";

      const record = (endpoint: Endpoint, response: Response, extra: Partial<Pick<RecordedCall, "metrics" | "mediaId" | "params">> = {}): Response => {
        calls.push({ endpoint, method: req.method, path: url.pathname, version, queryKeys: [...url.searchParams.keys()], placement, token, status: response.status, ...extra });
        return response;
      };

      // ─── Failures, decided first so a scope fails whatever the request carries ───
      const failed = async (endpoint: Endpoint, scopes: string[], extra: Partial<Pick<RecordedCall, "metrics" | "mediaId">> = {}): Promise<Response | null> => {
        const mode = takeFailure(token, ...scopes);
        if (mode === null) return null;
        const metrics = extra.metrics;
        if (mode === "code100-multi" && (metrics === undefined || metrics.length <= 1)) return null;
        return record(endpoint, await failureResponse(mode, req, origin, token, metrics), extra);
      };

      // ─── OAuth ───
      if (path === "/oauth/authorize" && req.method === "GET") return record("authorize", authorizePage(url), { params: pick(url, ["client_id", "redirect_uri", "response_type", "scope", "state", "force_reauth"]) });

      if (path === "/oauth/access_token" && req.method === "POST") {
        const early = await failed("token", ["token"]);
        if (early) return early;
        const form = new URLSearchParams(await req.text());
        return record("token", exchange(form), { params: pick(form, ["client_id", "redirect_uri", "grant_type"]) });
      }

      if (path === "/access_token" && req.method === "GET") {
        const early = await failed("upgrade", ["upgrade"]);
        if (early) return early;
        const account = token === null ? null : personaOfToken(token);
        if (url.searchParams.get("grant_type") !== "ig_exchange_token" || !url.searchParams.get("client_secret")) {
          return record("upgrade", igError(400, 100, "(#100) Missing grant_type or client_secret"));
        }
        if (account === null || token !== account.shortToken) return record("upgrade", igError(400, 190, "Invalid OAuth access token - Cannot parse access token", 463));
        return record("upgrade", jsonResponse(200, { access_token: account.longToken, token_type: "bearer", expires_in: 5184000 }));
      }

      if (path === "/refresh_access_token" && req.method === "GET") {
        const early = await failed("refresh", ["refresh"]);
        if (early) return early;
        const account = token === null ? null : personaOfToken(token);
        if (url.searchParams.get("grant_type") !== "ig_refresh_token") return record("refresh", igError(400, 100, "(#100) Missing grant_type"));
        if (account === null) return record("refresh", igError(400, 190, "Invalid OAuth access token - Cannot parse access token", 463));
        return record("refresh", jsonResponse(200, { access_token: account.refreshedToken, token_type: "bearer", expires_in: 5184000 }));
      }

      // ─── The fake CDN ───
      if (path.startsWith("/cdn/") && req.method === "GET") {
        const early = await failed("cdn", ["cdn"]);
        if (early) return early;
        return record("cdn", cdn(path));
      }
      if (path === "/__redirected") {
        redirectedHits += 1;
        return record("redirected", jsonResponse(200, { redirected: true }));
      }

      // ─── Graph data reads: a token first ───
      const children = /^\/([^/]+)\/children$/.exec(path);
      const insights = /^\/([^/]+)\/insights$/.exec(path);
      const endpoint: Endpoint | null = path === "/me" ? "me" : path === "/me/media" ? "media" : path === "/me/stories" ? "stories" : insights ? "insights" : children ? "children" : null;
      if (endpoint === null || req.method !== "GET") return record("other", igError(404, 100, `(#100) Unknown path ${path}`, 33));

      const metrics = insights ? (url.searchParams.get("metric") ?? "").split(",").filter((m) => m.length > 0) : undefined;
      const mediaId = insights?.[1] ?? children?.[1];
      const ids = { ...(metrics ? { metrics } : {}), ...(mediaId ? { mediaId } : {}) };
      const scopes = endpoint === "insights" ? [`insights:${mediaId}`, "insights", "data"] : endpoint === "children" ? ["data"] : [endpoint, "data"];
      const early = await failed(endpoint, scopes, ids);
      if (early) return early;

      const account = token === null ? null : personaOfToken(token);
      if (account === null) return record(endpoint, igError(400, 190, "Invalid OAuth access token - Cannot parse access token", 463), ids);

      if (endpoint === "children") return record("children", igError(400, 100, "(#100) Insights and children are not part of this fake"), ids);

      if (endpoint === "me") return record("me", jsonResponse(200, fields(url, { user_id: account.userId, username: account.username, followers_count: 1234 + insightsRequests, follows_count: 50, media_count: media.length })));

      if (endpoint === "stories") return record("stories", jsonResponse(200, { data: stories.map((m) => listed(m, url, origin)) }));

      if (endpoint === "media") {
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? "25") || 25));
        const after = Math.max(0, Number(url.searchParams.get("after") ?? "0") || 0);
        // Newest first, as the real listing.
        const sorted = [...media].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
        const page = sorted.slice(after, after + limit);
        const body: { data: unknown[]; paging?: { next: string } } = { data: page.map((m) => listed(m, url, origin)) };
        if (after + limit < sorted.length) {
          const next = new URL(`${pagingNextOrigin ?? origin}/${version ?? "v27.0"}/me/media`);
          for (const [key, value] of url.searchParams) if (key !== "after" && key !== "access_token") next.searchParams.set(key, value);
          next.searchParams.set("after", String(after + limit));
          // Real answers carry the token in `next`; the client must strip it.
          next.searchParams.set("access_token", token ?? "");
          body.paging = { next: next.toString() };
        }
        return record("media", jsonResponse(200, body));
      }

      // insights
      return record("insights", insightsAnswer(mediaId ?? "", metrics ?? []), ids);
    },
  });

  // ─── Handlers ──────────────────────────────────────────────────────────────────────────────────────────────────────

  const originOf = () => `http://127.0.0.1:${server.port}`;

  function mintCode(persona: FakePersona | "nontester"): string {
    codeSeq += 1;
    const code = `fake-code-${persona}-${codeSeq}`;
    issuedCodes.set(code, persona);
    return code;
  }

  function authorizePage(url: URL): Response {
    const redirectUri = url.searchParams.get("redirect_uri") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const mint = mintCode;
    const back = (query: Record<string, string>): string => {
      const target = new URL(redirectUri);
      for (const [key, value] of Object.entries(query)) target.searchParams.set(key, value);
      // Instagram ends a successful redirect with `#_`.
      return `${target.toString()}${"code" in query ? "#_" : ""}`;
    };
    const valid = (() => {
      try {
        new URL(redirectUri);
        return true;
      } catch {
        return false;
      }
    })();
    const link = (id: string, label: string, href: string) => `<p><a id="${id}" role="button" href="${escapeHtml(href)}">${escapeHtml(label)}</a></p>`;
    const body = valid
      ? [
          link("allow-welldsagl", "allow as welldsagl", back({ code: mint("welldsagl"), state })),
          link("allow-other", "allow as another account", back({ code: mint("other"), state })),
          link("allow-nontester", "allow as non-tester", back({ code: mint("nontester"), state })),
          link("cancel", "cancel", back({ error: "access_denied", error_reason: "user_denied", error_description: "The user denied your request", state })),
        ].join("\n")
      : "<p>redirect_uri is not a URL</p>";
    return new Response(`<!doctype html><html><head><meta charset="utf-8"><title>Fake Instagram login</title></head><body><h1>Fake Instagram</h1>\n${body}\n</body></html>`, {
      status: valid ? 200 : 400,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  function exchange(form: URLSearchParams): Response {
    const oauthError = (message: string) => jsonResponse(400, { error_type: "OAuthException", code: 400, error_message: message });
    for (const key of ["client_id", "client_secret", "grant_type", "redirect_uri", "code"]) {
      if (!form.get(key)) return oauthError(`Missing required parameter: ${key}`);
    }
    if (form.get("grant_type") !== "authorization_code") return oauthError("Invalid grant_type");
    if (expectedApp.appId !== undefined && form.get("client_id") !== expectedApp.appId) return oauthError("Invalid client_id");
    if (expectedApp.appSecret !== undefined && form.get("client_secret") !== expectedApp.appSecret) return oauthError("Invalid client secret");
    if (expectedApp.redirectUri !== undefined && form.get("redirect_uri") !== expectedApp.redirectUri) return oauthError("Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request");
    const code = form.get("code") ?? "";
    const persona = issuedCodes.get(code);
    if (persona === undefined) return oauthError("Invalid authorization code");
    if (usedCodes.has(code)) return oauthError("This authorization code has been used");
    usedCodes.add(code);
    if (persona === "nontester") return oauthError("Insufficient Developer Role: the Instagram account is not a tester of this app");
    const account = FAKE_ACCOUNTS[persona];
    return jsonResponse(200, { data: [{ access_token: account.shortToken, user_id: Number(account.userId), permissions: granted.join(",") }] });
  }

  function cdn(path: string): Response {
    const name = path.slice("/cdn/".length);
    const bytes = (data: Uint8Array, type: string) => new Response(data, { status: 200, headers: { "content-type": type } });
    if (name === "huge.jpg") return new Response(new Uint8Array(HUGE_BYTES), { status: 200, headers: { "content-type": "image/jpeg" } });
    // Bytes that are a PNG, announced as a JPEG: a type/signature mismatch.
    if (name === "mismatch.jpg") return bytes(PNG, "image/jpeg");
    if (name.endsWith(".svg")) return bytes(new TextEncoder().encode(SVG), "image/svg+xml");
    if (name.endsWith(".png")) return bytes(PNG, "image/png");
    if (name.endsWith(".jpg")) return bytes(JPEG, "image/jpeg");
    return new Response("not found", { status: 404 });
  }

  function listed(m: FakeMedia, url: URL, origin: string): Record<string, unknown> {
    const all: Record<string, unknown> = {
      id: m.id,
      media_type: m.mediaType,
      media_product_type: m.productType,
      timestamp: m.publishedAt.toISOString(),
      ...(m.caption === undefined ? {} : { caption: m.caption }),
      ...(m.permalink === undefined ? {} : { permalink: m.permalink }),
      ...(m.thumbnailPath === undefined ? {} : { thumbnail_url: `${origin}${m.thumbnailPath}` }),
      ...(m.mediaPath === undefined ? {} : { media_url: `${origin}${m.mediaPath}` }),
      ...(m.likeCount === undefined ? {} : { like_count: m.likeCount }),
      ...(m.commentsCount === undefined ? {} : { comments_count: m.commentsCount }),
    };
    return fields(url, all);
  }

  /** `?fields=a,b` keeps those keys only, as Graph does (an absent `fields` keeps all). */
  function fields(url: URL, all: Record<string, unknown>): Record<string, unknown> {
    const requested = url.searchParams.get("fields");
    if (requested === null) return all;
    const out: Record<string, unknown> = {};
    for (const name of requested.split(",")) if (name in all) out[name] = all[name];
    return out;
  }

  function insightsAnswer(mediaId: string, metrics: string[]): Response {
    const target = [...media, ...stories].find((m) => m.id === mediaId);
    if (target === undefined) return igError(400, 100, `Unsupported get request. Object with ID '${mediaId}' does not exist, cannot be loaded due to missing permissions, or does not support this operation`, 33);
    insightsRequests += 1;
    const type = target.productType;
    const valid = VALID_METRICS[type];

    // A metric of the wrong product type, or one a test made refuse, makes the WHOLE request fail, as the real API does.
    const refusedBy = (metric: string): Refusal | null => {
      const scripted = refusals.find((r) => r.metric === metric && (r.productType === undefined || r.productType === type));
      if (scripted) return scripted;
      if (!valid.includes(metric)) return { metric, style: metric.startsWith("ig_reels_") ? "silent" : "names" };
      return null;
    };
    const bad = metrics.map((m) => ({ metric: m, refusal: refusedBy(m) })).filter((entry): entry is { metric: string; refusal: Refusal } => entry.refusal !== null);
    if (bad.length > 0) {
      const style = bad[0]?.refusal.style;
      const message =
        style === "silent"
          ? "(#100) Param metric[0] is not a valid insights metric for this media."
          : style === "lists-valid"
            ? `(#100) metric[0] must be one of the following values: ${valid.join(", ")}`
            : `(#100) The following metrics are not available for media product type ${type}: [${bad.map((b) => b.metric).join(", ")}].`;
      return igError(400, 100, message);
    }

    const factor = FACTOR[mediaId] ?? 1;
    const omit = new Set(target.omitMetrics ?? []);
    const data: unknown[] = [];
    for (const metric of metrics) {
      if (omit.has(metric)) continue;
      if (metric === "navigation") {
        data.push({ name: metric, period: "lifetime", total_value: { value: { tap_forward: 5, tap_back: 1, swipe_forward: 2 } }, title: "Navigation", id: `${mediaId}/insights/${metric}/lifetime` });
        continue;
      }
      const base = type === "STORY" ? 30 : (BASE_VALUES[metric] ?? 1);
      // The prototype's drift: a value grows with the number of insights requests, so two runs write different snapshots.
      const value = Math.round(base * factor) + insightsRequests;
      // Feed answers use `total_value`, the others `values`: the client reads both.
      data.push(type === "FEED" ? { name: metric, period: "lifetime", total_value: { value }, title: metric, id: `${mediaId}/insights/${metric}/lifetime` } : { name: metric, period: "lifetime", values: [{ value }], title: metric, id: `${mediaId}/insights/${metric}/lifetime` });
    }
    return jsonResponse(200, { data });
  }

  async function failureResponse(mode: FailureMode, req: Request, origin: string, token: string | null, metrics: readonly string[] | undefined): Promise<Response> {
    switch (mode) {
      case "http500":
        return jsonResponse(500, { error: { message: "An unexpected error has occurred. Please retry your request later.", type: "OAuthException", code: 2 } });
      case "http503":
        return new Response("<html>Service Unavailable</html>", { status: 503, headers: { "content-type": "text/html" } });
      case "http429":
        return jsonResponse(429, { error: { message: "Too many requests", code: 613 } });
      case "http404":
        return new Response("not found", { status: 404, headers: { "content-type": "text/plain" } });
      case "code190":
        return igError(400, 190, "Error validating access token: Session has expired", 463);
      case "code4":
        return igError(400, 4, "(#4) Application request limit reached");
      case "code10":
        return igError(400, 10, "(#10) Not enough viewers for the media to show insights");
      case "code100":
      case "code100-multi":
        return igError(400, 100, "(#100) Invalid parameter");
      case "echo400":
        // The URL and the token, exactly as a hostile or careless upstream could echo them.
        // The request body too (a POST's form carries the authorization code and the app secret): a careless upstream echoes whatever it was sent.
        return igError(
          400,
          100,
          `Invalid request ${req.method} ${req.url} body=${req.method === "POST" ? await req.clone().text() : ""} metrics=${(metrics ?? []).join(",")} token=${token ?? "none"} Authorization: Bearer ${token ?? "none"}`,
        );
      case "hang":
        await new Promise<void>((resolve) => req.signal.addEventListener("abort", () => resolve(), { once: true }));
        return new Response(null, { status: 499 });
      case "redirect":
        return new Response(null, { status: 302, headers: { location: `${origin}/__redirected` } });
      case "oversize":
        return new Response(JSON.stringify({ data: [], pad: "x".repeat(1024 * 1024 + 16) }), { status: 200, headers: JSON_HEADERS });
      case "malformed":
        return new Response("<html>this is not json", { status: 200, headers: { "content-type": "application/json" } });
    }
  }

  async function control(req: Request, url: URL): Promise<Response> {
    if (url.pathname === "/__fake/calls" && req.method === "GET") return jsonResponse(200, { calls });
    if (url.pathname === "/__fake/reset" && req.method === "POST") {
      resetState();
      return jsonResponse(200, { ok: true });
    }
    if (url.pathname === "/__fake/failure" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as { scope?: string; mode?: string | null; times?: number } | null;
      if (!body || typeof body.scope !== "string") return jsonResponse(400, { error: "scope is required" });
      fake.setFailure(body.scope as FailureScope, (body.mode ?? null) as FailureMode | null, body.times === undefined ? {} : { times: body.times });
      return jsonResponse(200, { ok: true });
    }
    return jsonResponse(404, { error: "unknown control route" });
  }

  const fake: FakeInstagram = {
    get url() {
      return originOf();
    },
    get calls() {
      return calls;
    },
    callsTo: (endpoint) => calls.filter((c) => c.endpoint === endpoint),
    redirectedHits: () => redirectedHits,
    setFailure(scope, mode, failureOptions = {}) {
      if (mode === null) failures.delete(scope);
      else failures.set(scope, { mode, remaining: failureOptions.times ?? Number.POSITIVE_INFINITY, ...(failureOptions.token === undefined ? {} : { token: failureOptions.token }) });
    },
    setRefusal: (refusal) => {
      // The newest comes first, so it wins over an older one of the same metric (the default `profile_visits` included).
      refusals = [refusal, ...refusals.filter((r) => !(r.metric === refusal.metric && r.productType === refusal.productType))];
    },
    clearRefusals: () => {
      refusals = [];
    },
    setMedia: (list) => {
      media = [...list];
    },
    setStories: (list) => {
      stories = [...list];
    },
    setGrantedPermissions: (permissions) => {
      granted = [...permissions];
    },
    expectApp: (app) => {
      expectedApp = { ...app };
    },
    setPagingNextOrigin: (value) => {
      pagingNextOrigin = value;
    },
    revoke: (value) => {
      revoked.add(value);
    },
    issueCode: (persona) => mintCode(persona),
    reset: resetState,
    stop: () => {
      void server.stop(true);
    },
  };
  return fake;
}

function pick(source: URL | URLSearchParams, names: readonly string[]): Record<string, string> {
  const params = source instanceof URL ? source.searchParams : source;
  const out: Record<string, string> = {};
  for (const name of names) {
    const value = params.get(name);
    if (value !== null) out[name] = value;
  }
  return out;
}
