/**
 * The Instagram client (specs/20261222-postforge plan § The Instagram client): Instagram API with Instagram Login, Graph API `v27.0`,
 * ported from the prototype's `src/instagram.ts` and hardened. Stateless: a call takes the token it acts with (a run may refresh it
 * halfway), and every foreign failure leaves as an `IgError` with no message from `fetch` or Bun.
 *
 * Reads (`me`, `me/media`, `me/stories`, `<media>/insights`) carry the token as `Authorization: Bearer` (T-live confirms Instagram accepts
 * it; `tokenPlacement: "query"` is the pre-designed fallback, redacted like everything else). The code exchange is a form POST; the
 * upgrade and the refresh carry the token in the query, the only form Meta documents for them, and those URLs exist only in `send`.
 */

import { inTrackingWindow } from "../sync/trackingWindow";
import { Secret } from "../lib/secret";
import { ACCOUNT_FIELDS, CALL_TIMEOUT_MS, GRAPH_API_VERSION, MAX_MEDIA_PAGES, MEDIA_FIELDS, MEDIA_PAGE_SIZE } from "./constants";
import { IgError } from "./errors";
import { send, type Answer, type InstagramEndpoints, type RequestContext, type SendInit } from "./request";

export interface InstagramClientOptions {
  readonly endpoints: InstagramEndpoints;
  /** Injected in tests; default the global `fetch`. */
  readonly fetch?: typeof fetch;
  /** The run's deadline; every call is also stopped by it. */
  readonly signal?: AbortSignal;
  /** Default `CALL_TIMEOUT_MS` (10 s). */
  readonly timeoutMs?: number;
  /** Where data reads carry the token. Default `header`; `query` is the fallback of risk R-1. */
  readonly tokenPlacement?: "header" | "query";
  /** The Meta app, needed by `exchangeCode` and `upgradeToken` only. */
  readonly app?: { readonly appId: string; readonly appSecret: Secret; readonly redirectUri: string };
}

export interface IgAccount {
  /** The professional account's id, a string (a number past 2^53 is refused, never rounded). */
  readonly userId: string;
  readonly username: string;
  readonly followersCount: number | null;
  readonly followsCount: number | null;
  readonly mediaCount: number | null;
}

export interface IgMedia {
  readonly id: string;
  readonly mediaType: string;
  /** `REELS`, `FEED`, `STORY`, … as Instagram says it; uppercased. */
  readonly productType: string;
  readonly caption: string | null;
  /** As Instagram sent it; the sync accepts only `https://www.instagram.com/…` (T8). */
  readonly permalink: string | null;
  readonly thumbnailUrl: string | null;
  readonly mediaUrl: string | null;
  readonly publishedAt: Date;
  readonly likeCount: number | null;
  readonly commentsCount: number | null;
}

export interface MediaListing {
  readonly media: IgMedia[];
  readonly pages: number;
  /** Items of an answer that were not a media (no id, no readable time): skipped, counted. */
  readonly malformed: number;
  /** True when the listing stopped at the page cap with media still to read, not at the tracking window. */
  readonly truncated: boolean;
}

export interface TokenGrant {
  readonly accessToken: Secret;
  readonly expiresInSeconds: number;
}

export interface CodeExchange {
  readonly accessToken: Secret;
  /** The scopes Instagram says were granted. */
  readonly permissions: readonly string[];
}

export interface InsightsAnswer {
  /** The `data` array of the answer, unvalidated: `measure.ts` reads it. */
  readonly data: unknown[];
}

export interface InstagramClient {
  account(token: Secret): Promise<IgAccount>;
  /** Media published inside the tracking window of `at`, newest first, following `paging.next` (host-checked) up to 20 pages. */
  listMedia(token: Secret, at: Date): Promise<MediaListing>;
  /** The stories live now (they leave this list after 24 hours). One page. */
  listStories(token: Secret): Promise<IgMedia[]>;
  /** One `insights` request for exactly these metrics. Per-metric handling is `measureMedia`'s. */
  insights(token: Secret, mediaId: string, metrics: readonly string[]): Promise<InsightsAnswer>;
  exchangeCode(code: Secret): Promise<CodeExchange>;
  /** Short-lived (1 h) token → long-lived (60 days). */
  upgradeToken(shortLived: Secret): Promise<TokenGrant>;
  /** Long-lived token → a new 60-day token. */
  refreshToken(token: Secret): Promise<TokenGrant>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const count = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null);

function malformed(): never {
  throw new IgError({ kind: "instagram_unavailable" });
}

export function createInstagramClient(options: InstagramClientOptions): InstagramClient {
  const context: RequestContext = {
    endpoints: options.endpoints,
    fetch: options.fetch ?? fetch,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? CALL_TIMEOUT_MS,
  };
  const placement = options.tokenPlacement ?? "header";
  const graphUrl = (path: string): URL => new URL(`${options.endpoints.graph}/${GRAPH_API_VERSION}/${path}`);

  /** A data read: the token as the header, or (fallback) as the query parameter. */
  const read = (url: URL, token: Secret, query: Record<string, string> = {}): Promise<Answer> => {
    const init: SendInit =
      placement === "header" ? { method: "GET", url, query, bearer: token } : { method: "GET", url, query: { ...query, access_token: token } };
    return send(context, init);
  };

  /** `paging.next` is followed only when it is the Graph host over the same scheme, and its token parameter is dropped. */
  const vetNext = (next: unknown): URL => {
    if (typeof next !== "string") return malformed();
    let url: URL;
    try {
      url = new URL(next);
    } catch {
      return malformed();
    }
    if (url.origin !== options.endpoints.graph || url.username !== "" || url.password !== "") return malformed();
    url.searchParams.delete("access_token");
    return url;
  };

  const parseMedia = (item: unknown): IgMedia | null => {
    if (!isRecord(item)) return null;
    const id = text(item["id"]);
    const timestamp = text(item["timestamp"]);
    if (id === null || id === "" || timestamp === null) return null;
    const publishedAt = new Date(timestamp);
    if (Number.isNaN(publishedAt.getTime())) return null;
    return {
      id,
      mediaType: text(item["media_type"]) ?? "",
      productType: (text(item["media_product_type"]) ?? "").toUpperCase(),
      caption: text(item["caption"]),
      permalink: text(item["permalink"]),
      thumbnailUrl: text(item["thumbnail_url"]),
      mediaUrl: text(item["media_url"]),
      publishedAt,
      likeCount: count(item["like_count"]),
      commentsCount: count(item["comments_count"]),
    };
  };

  const grant = (body: Record<string, unknown>): TokenGrant => {
    const token = text(body["access_token"]);
    const expires = body["expires_in"];
    if (token === null || token === "" || typeof expires !== "number" || !Number.isFinite(expires) || expires <= 0) return malformed();
    return { accessToken: new Secret(token), expiresInSeconds: Math.floor(expires) };
  };

  return {
    async account(token) {
      const { body } = await read(graphUrl("me"), token, { fields: ACCOUNT_FIELDS });
      const rawId = body["user_id"];
      // A number past 2^53 has already lost digits in `JSON.parse`: refuse it rather than store another account's id.
      const userId = typeof rawId === "string" && rawId !== "" ? rawId : typeof rawId === "number" && Number.isSafeInteger(rawId) ? String(rawId) : null;
      const username = text(body["username"]);
      if (userId === null || username === null || username === "") return malformed();
      return { userId, username, followersCount: count(body["followers_count"]), followsCount: count(body["follows_count"]), mediaCount: count(body["media_count"]) };
    },

    async listMedia(token, at) {
      const media: IgMedia[] = [];
      let malformedItems = 0;
      let url = graphUrl("me/media");
      let query: Record<string, string> = { fields: MEDIA_FIELDS, limit: String(MEDIA_PAGE_SIZE) };
      for (let page = 1; page <= MAX_MEDIA_PAGES; page += 1) {
        const { body } = await read(url, token, query);
        const data = body["data"];
        if (!Array.isArray(data)) return malformed();
        for (const item of data) {
          const parsed = parseMedia(item);
          if (parsed === null) {
            malformedItems += 1;
            continue;
          }
          // Newest first: the first media outside the window ends the listing (AC-5.3).
          if (!inTrackingWindow(parsed.publishedAt, at)) return { media, pages: page, malformed: malformedItems, truncated: false };
          media.push(parsed);
        }
        const paging = body["paging"];
        const next = isRecord(paging) ? paging["next"] : undefined;
        if (next === undefined || next === null || next === "") return { media, pages: page, malformed: malformedItems, truncated: false };
        url = vetNext(next);
        query = {};
      }
      return { media, pages: MAX_MEDIA_PAGES, malformed: malformedItems, truncated: true };
    },

    async listStories(token) {
      const { body } = await read(graphUrl("me/stories"), token, { fields: MEDIA_FIELDS });
      const data = body["data"] ?? [];
      if (!Array.isArray(data)) return malformed();
      return data.map(parseMedia).filter((m): m is IgMedia => m !== null);
    },

    async insights(token, mediaId, metrics) {
      // The id is part of the path: only what Instagram itself issues (digits) is allowed, never something that could change the path.
      if (!/^[A-Za-z0-9_]+$/.test(mediaId)) throw new IgError({ kind: "invalid_parameter" });
      const { body } = await read(graphUrl(`${mediaId}/insights`), token, { metric: metrics.join(",") });
      const data = body["data"];
      if (!Array.isArray(data)) return malformed();
      return { data };
    },

    async exchangeCode(code) {
      const app = options.app;
      if (app === undefined) throw new TypeError("exchangeCode needs the Meta app");
      const { body } = await send(context, {
        method: "POST",
        url: new URL(`${options.endpoints.api}/oauth/access_token`),
        form: { client_id: app.appId, client_secret: app.appSecret, grant_type: "authorization_code", redirect_uri: app.redirectUri, code },
      });
      // Documented as `{ data: [{ access_token, user_id, permissions }] }`; a flat object is read too.
      const data = body["data"];
      const entry = Array.isArray(data) ? data[0] : body;
      if (!isRecord(entry)) return malformed();
      const token = text(entry["access_token"]);
      if (token === null || token === "") return malformed();
      const permissions = entry["permissions"];
      const list = typeof permissions === "string" ? permissions.split(",") : Array.isArray(permissions) ? permissions.filter((p): p is string => typeof p === "string") : [];
      return { accessToken: new Secret(token), permissions: list.map((p) => p.trim()).filter((p) => p !== "") };
    },

    async upgradeToken(shortLived) {
      const app = options.app;
      if (app === undefined) throw new TypeError("upgradeToken needs the Meta app");
      const { body } = await send(context, {
        method: "GET",
        url: new URL(`${options.endpoints.graph}/access_token`),
        query: { grant_type: "ig_exchange_token", client_secret: app.appSecret, access_token: shortLived },
      });
      return grant(body);
    },

    async refreshToken(token) {
      const { body } = await send(context, {
        method: "GET",
        url: new URL(`${options.endpoints.graph}/refresh_access_token`),
        query: { grant_type: "ig_refresh_token", access_token: token },
      });
      return grant(body);
    },
  };
}
