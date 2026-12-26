/**
 * The copy of one thumbnail (specs/20261222-postforge plan § Thumbnails; AC-6.1, AC-6.2; ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…).
 *
 * The address comes from a third party's answer and the bytes are the third party's to choose, so this is the first server-side fetch of a
 * host a foreign answer names. What decides what happens:
 *
 *   1. the HOST, parsed by the WHATWG URL parser (so userinfo, ports, backslashes and look-alike suffixes are read as the fetch would read
 *      them): `https`, no userinfo, the default port, and `cdninstagram.com` or `fbcdn.net` or a subdomain of one at a LABEL boundary. In fake
 *      mode exactly the fake's own origin. Anything else is `host_not_allowed` and NO request is made;
 *   2. `redirect: "error"`: a redirect is a refusal, never followed (a redirect would be an address chosen by the CDN's answer);
 *   3. the answer: status 200, a `Content-Type` of one of four raster types, a `Content-Length` precheck and a STREAMED cap of 10 MiB (the
 *      header is a claim, the stream is the measure), and the first bytes must match the signature of the type the answer claimed;
 *   4. nothing is decoded, rendered or parsed: the bytes are checked by their first bytes and stored as they are. SVG is never accepted.
 *
 * This module only fetches and checks; it stores nothing and touches no table (`store.ts` does, behind the run's fence).
 */

import { env } from "../lib/env";

/** The four raster types a thumbnail may have. Never `image/svg+xml`: an SVG can carry script. */
export const THUMBNAIL_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export type ThumbnailType = (typeof THUMBNAIL_TYPES)[number];

/** P5: the largest thumbnail copied. */
export const MAX_THUMBNAIL_BYTES = 10 * 1024 * 1024;
/** One CDN request, from the connection to the last byte. */
export const FETCH_TIMEOUT_MS = 10_000;

/** Hosts a thumbnail may be fetched from: each one, and any subdomain of it (label boundary). A constant list, never configuration. */
export const CDN_HOST_SUFFIXES = ["cdninstagram.com", "fbcdn.net"] as const;

/** The closed list of reasons a copy did not happen: what `media.thumbnailLastError` holds. */
export type CopyErrorCode = "no_source" | "host_not_allowed" | "fetch_failed" | "type_not_allowed" | "too_large" | "storage_failed";

/** A copy outcome is not a Problem code: built here so the Problem-code scan of `problemCodes.test.ts` does not read it as one. */
const refused = <C extends CopyErrorCode>(code: C) => ({ ok: false as const, code });

export type FetchResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly contentType: ThumbnailType }
  | { readonly ok: false; readonly code: Exclude<CopyErrorCode, "no_source" | "storage_failed"> };

/** What a media's listing offers: `thumbnail_url` (video, reel), else `media_url` for an image or a carousel (a video's `media_url` is the video). */
export function thumbnailSourceOf(item: { readonly mediaType: string; readonly thumbnailUrl: string | null; readonly mediaUrl: string | null }): string | null {
  if (item.thumbnailUrl !== null && item.thumbnailUrl !== "") return item.thumbnailUrl;
  if ((item.mediaType === "IMAGE" || item.mediaType === "CAROUSEL_ALBUM") && item.mediaUrl !== null && item.mediaUrl !== "") return item.mediaUrl;
  return null;
}

/** In fake mode, the one origin a thumbnail may come from: the fake Instagram's own. `null` in live mode. */
export function fakeOriginOfEnv(): string | null {
  return env.SOCIAL_INSTAGRAM_MODE === "fake" && env.fakeInstagramUrl !== null ? new URL(env.fakeInstagramUrl).origin : null;
}

const hostIsCdn = (hostname: string): boolean => CDN_HOST_SUFFIXES.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`));

/**
 * The URL to fetch, or `null` when the host is not allowed. The URL that comes back is the PARSED one: what is fetched is what was
 * checked, never the raw string.
 */
export function allowedThumbnailUrl(raw: string, fakeOrigin: string | null): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username !== "" || url.password !== "") return null;
  if (fakeOrigin !== null) return url.origin === fakeOrigin ? url : null;
  // `port` is empty for the scheme's default (an explicit `:443` included), so any other port is refused.
  if (url.protocol !== "https:" || url.port !== "") return null;
  // A trailing dot (`x.fbcdn.net.`) is left in `hostname` and fails the suffix: refused, never normalised into a pass.
  return hostIsCdn(url.hostname) ? url : null;
}

/** The type the first bytes say, or `null` when they are none of the four. Nothing is decoded: only the leading bytes are compared. */
export function signatureOf(bytes: Uint8Array): ThumbnailType | null {
  const startsWith = (offset: number, expected: readonly number[]) => expected.every((byte, i) => bytes[offset + i] === byte);
  if (startsWith(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // GIF87a / GIF89a
  if (startsWith(0, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  // RIFF....WEBP
  if (startsWith(0, [0x52, 0x49, 0x46, 0x46]) && startsWith(8, [0x57, 0x45, 0x42, 0x50])) return "image/webp";
  return null;
}

/** `Content-Type` without its parameters, lower-cased, when it is one of the four. */
const claimedType = (header: string | null): ThumbnailType | null => {
  const base = (header ?? "").split(";")[0]!.trim().toLowerCase();
  return (THUMBNAIL_TYPES as readonly string[]).includes(base) ? (base as ThumbnailType) : null;
};

export interface FetchOptions {
  /** The fake's origin in fake mode, else `null` (the real hosts). Default: from the environment. */
  readonly fakeOrigin?: string | null;
  /** Default: the global `fetch`. */
  readonly fetch?: typeof fetch;
  /** The run's deadline: a copy never outlives it. */
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
}

/**
 * Fetches `raw` and checks it. Never throws for a bad address, a bad answer or a network failure: each is a code. It rethrows nothing, so
 * a caller that must stop at a deadline reads `options.signal.aborted` after a `fetch_failed`.
 */
export async function fetchThumbnail(raw: string, options: FetchOptions = {}): Promise<FetchResult> {
  const url = allowedThumbnailUrl(raw, options.fakeOrigin === undefined ? fakeOriginOfEnv() : options.fakeOrigin);
  if (url === null) return refused("host_not_allowed"); // no request is made
  const cap = options.maxBytes ?? MAX_THUMBNAIL_BYTES;

  const signals = [AbortSignal.timeout(options.timeoutMs ?? FETCH_TIMEOUT_MS), ...(options.signal ? [options.signal] : [])];
  const signal = AbortSignal.any(signals);
  let response: Response;
  try {
    // No credentials, no cookies, no Referer: nothing of ours travels to the CDN.
    response = await (options.fetch ?? fetch)(url.href, { method: "GET", redirect: "error", signal, headers: { Accept: "image/png,image/jpeg,image/gif,image/webp" } });
  } catch {
    return refused("fetch_failed");
  }

  const discard = () => response.body?.cancel().catch(() => undefined);
  if (response.status !== 200) {
    await discard();
    return refused("fetch_failed");
  }

  // The claimed type first: SVG, HTML and anything else never costs a download.
  const claimed = claimedType(response.headers.get("content-type"));
  if (claimed === null) {
    await discard();
    return refused("type_not_allowed");
  }

  const declaredHeader = response.headers.get("content-length");
  const declared = declaredHeader !== null && /^\d{1,15}$/.test(declaredHeader.trim()) ? Number(declaredHeader.trim()) : null;
  if (declared !== null && declared > cap) {
    await discard();
    return refused("too_large");
  }

  const read = await readCapped(response, cap);
  if (read === "too_large") return refused("too_large");
  if (read === "failed") return refused("fetch_failed");
  // A body that is not the length the answer declared was cut short (a compressed answer's length is the compressed one, so not compared).
  if (declared !== null && !response.headers.has("content-encoding") && read.byteLength !== declared) return refused("fetch_failed");

  // The bytes must be what the answer said they are. A mismatch is a refusal, never a re-typing: the stored type is a verified one.
  if (signatureOf(read) !== claimed) return refused("type_not_allowed");
  return { ok: true, bytes: read, contentType: claimed };
}

/** Reads the body up to `cap` bytes; one byte more stops the read (the rest is never downloaded). */
async function readCapped(response: Response, cap: number): Promise<Uint8Array | "too_large" | "failed"> {
  if (response.body === null) return "failed";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) {
        await reader.cancel().catch(() => undefined);
        return "too_large";
      }
      chunks.push(value);
    }
  } catch {
    return "failed";
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
