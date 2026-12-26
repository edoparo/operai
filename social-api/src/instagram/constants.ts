/**
 * The Instagram client's constants (specs/20261222-postforge plan § The Instagram client). A version, a host, a limit and a metric name
 * are code constants like a model id, never environment: a bump is a commit that reruns the client tests and the live probe (T-live,
 * risk R-1, where a wrong fact is corrected here and re-tested).
 */

/**
 * Verified 2026-12-23: Graph API v27.0 was introduced 2026-11-04 and is the latest (its end of availability is "TBD");
 * https://developers.facebook.com/docs/graph-api/changelog and https://developers.facebook.com/blog/post/2026/11/04/introducing-graph-api-v27-and-marketing-api-v27/.
 * v25.0 is available until 2028-07-29 and v24.0 until 2028-02-18 (https://developers.facebook.com/docs/graph-api/changelog/versions), the fallbacks.
 */
export const GRAPH_API_VERSION = "v27.0";

/** The three hosts, `https`, nothing else (AC-2.1: the browser goes to `www` only by the person's own navigation). */
export const INSTAGRAM_HOSTS = {
  graph: "graph.instagram.com",
  api: "api.instagram.com",
  www: "www.instagram.com",
} as const;

/** One call: 10 s (`AbortSignal.timeout`), also stopped by the run's own deadline. */
export const CALL_TIMEOUT_MS = 10_000;
/** An answer is read up to 1 MiB and refused beyond it. */
export const MAX_ANSWER_BYTES = 1024 * 1024;
/** `me/media?limit=50`, at most 20 pages (1 000 media) per run. */
export const MEDIA_PAGE_SIZE = 50;
export const MAX_MEDIA_PAGES = 20;

export const MEDIA_FIELDS = "id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count";
export const ACCOUNT_FIELDS = "user_id,username,followers_count,follows_count,media_count";

/**
 * The metrics asked for each product type (checked against the Instagram Media Insights reference, 2026-12-23: every name is in the
 * current table). `plays` (replaced by `views`) and `impressions` (deprecated for media after 2024-07-02) are not asked for, and
 * `viewers` is not either: the changelog entry that introduced it says it is not available with Instagram Login, so `reach` stays the
 * base of the rates (risk R-1).
 */
export const METRICS_BY_PRODUCT_TYPE = {
  REELS: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"],
  FEED: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions"],
  STORY: ["views", "reach", "replies", "shares", "total_interactions", "navigation", "follows", "profile_visits"],
} as const satisfies Record<string, readonly string[]>;

export type MeasuredProductType = keyof typeof METRICS_BY_PRODUCT_TYPE;

/** The product type a media is measured as: its own when known, else FEED's set (the prototype's rule). */
export function measuredProductType(productType: string): MeasuredProductType {
  const upper = productType.toUpperCase();
  return upper === "REELS" || upper === "STORY" ? upper : "FEED";
}

export function metricsFor(productType: string): readonly string[] {
  return METRICS_BY_PRODUCT_TYPE[measuredProductType(productType)];
}
