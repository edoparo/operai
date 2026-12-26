/**
 * The ONE place a request to Instagram is built and sent (specs/20261222-postforge plan § The Instagram client, ADR 20261222-a-third-party-
 * credential-…): the Instagram client's request builder, the second of the two places allowed to call `Secret.reveal()` (the cipher is the
 * first). A token, an authorization code and the app secret reach the wire here and nowhere else.
 *
 * What it enforces for every call:
 *  - the URL's origin is one of the three constant Instagram origins (`InstagramEndpoints`), never one read from an answer;
 *  - `redirect: "error"`: a redirect is a refusal, never followed;
 *  - 10 s per call, also stopped by the run's own deadline;
 *  - the answer is read up to 1 MiB and refused beyond it;
 *  - no retry;
 *  - whatever goes wrong becomes an `IgError` — NEVER a message read from `fetch` or Bun, which can hold the URL and so the token.
 *    Instagram's own `error.message` is carried only as `detail`, after `redactText` removed every secret of this request.
 */

import { redactText } from "../lib/redact";
import { Secret } from "../lib/secret";
import { INSTAGRAM_HOSTS, MAX_ANSWER_BYTES } from "./constants";
import { classifyIgError, IgError, type IgFailure, type IgTransport } from "./errors";

/** The origins the client talks to. Live: the three constant hosts over https. Fake: all three are the loopback fake. */
export interface InstagramEndpoints {
  /** `https://graph.instagram.com`: data reads, the upgrade and the refresh. */
  readonly graph: string;
  /** `https://api.instagram.com`: the code exchange. */
  readonly api: string;
  /** `https://www.instagram.com`: the authorize page (the browser goes there, never the server). */
  readonly www: string;
}

export const LIVE_ENDPOINTS: InstagramEndpoints = {
  graph: `https://${INSTAGRAM_HOSTS.graph}`,
  api: `https://${INSTAGRAM_HOSTS.api}`,
  www: `https://${INSTAGRAM_HOSTS.www}`,
};

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The endpoints of the fake: a bare loopback origin only, so `fake` can never point the client at a real host. */
export function fakeEndpoints(origin: string): InstagramEndpoints {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new TypeError("the fake Instagram origin is not a URL");
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !LOOPBACK_HOSTNAMES.has(url.hostname) || url.origin !== origin) {
    throw new TypeError("the fake Instagram origin must be a bare loopback origin");
  }
  return { graph: url.origin, api: url.origin, www: url.origin };
}

export function instagramEndpoints(mode: "live" | "fake", fakeOrigin: string | null): InstagramEndpoints {
  if (mode === "live") return LIVE_ENDPOINTS;
  if (fakeOrigin === null) throw new TypeError("fake mode needs the fake Instagram origin");
  return fakeEndpoints(fakeOrigin);
}

export interface RequestContext {
  readonly endpoints: InstagramEndpoints;
  readonly fetch: typeof fetch;
  /** The run's deadline; every call is also stopped by it. */
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs: number;
}

export type Params = Readonly<Record<string, string | Secret>>;

export interface SendInit {
  readonly method: "GET" | "POST";
  readonly url: URL;
  /** Query parameters; a `Secret` is revealed here and is a secret of this request for redaction. */
  readonly query?: Params;
  /** A form body (POST). */
  readonly form?: Params;
  /** `Authorization: Bearer <secret>`. */
  readonly bearer?: Secret;
}

export interface Answer {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const integer = (value: unknown): number | undefined => (typeof value === "number" && Number.isInteger(value) ? value : undefined);

/** Sends one request and returns its JSON object, or throws an `IgError`. The only reader of a `Secret`'s value in this module. */
export async function send(context: RequestContext, init: SendInit): Promise<Answer> {
  const allowed = new Set([context.endpoints.graph, context.endpoints.api, context.endpoints.www]);
  if (!allowed.has(init.url.origin) || init.url.username !== "" || init.url.password !== "") {
    // A programming error, never reachable from an answer: the callers build URLs from the constants and vet `paging.next`.
    throw new IgError({ kind: "instagram_unavailable" });
  }

  const secrets: Secret[] = [];
  const reveal = (secret: Secret): string => {
    secrets.push(secret);
    return secret.reveal();
  };

  const url = new URL(init.url);
  for (const [name, value] of Object.entries(init.query ?? {})) url.searchParams.set(name, typeof value === "string" ? value : reveal(value));

  const headers = new Headers({ accept: "application/json" });
  if (init.bearer !== undefined) headers.set("authorization", `Bearer ${reveal(init.bearer)}`);

  let body: URLSearchParams | undefined;
  if (init.form !== undefined) {
    body = new URLSearchParams();
    for (const [name, value] of Object.entries(init.form)) body.set(name, typeof value === "string" ? value : reveal(value));
  }

  const timeout = AbortSignal.timeout(context.timeoutMs);
  const signal = context.signal === undefined ? timeout : AbortSignal.any([timeout, context.signal]);

  const fail = (failure: IgFailure & { detail?: string }): never => {
    throw new IgError({
      kind: classifyIgError(failure),
      ...(failure.status === undefined ? {} : { status: failure.status }),
      ...(failure.code === undefined ? {} : { code: failure.code }),
      ...(failure.subcode === undefined ? {} : { subcode: failure.subcode }),
      ...(failure.detail === undefined ? {} : { detail: failure.detail }),
    });
  };
  const transportFailure = (transport: IgTransport): never => fail({ transport });

  let status: number;
  let text: string;
  try {
    const response = await context.fetch(url, { method: init.method, headers, ...(body === undefined ? {} : { body }), redirect: "error", signal });
    status = response.status;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_ANSWER_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      return transportFailure("too_large");
    }
    const read = await readCapped(response, MAX_ANSWER_BYTES);
    if (read === null) return transportFailure("too_large");
    text = read;
  } catch (cause) {
    if (cause instanceof IgError) throw cause;
    // Whatever `fetch` threw — an abort, a refused redirect, DNS, TLS, a reset — is a code. Its message could hold the URL and the token.
    return transportFailure(signal.aborted ? "timeout" : "network");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }

  const described = describeError(parsed);
  if (status < 200 || status >= 300 || described !== null) {
    const failure: IgFailure & { detail?: string } = {
      status,
      ...(described?.code === undefined ? {} : { code: described.code }),
      ...(described?.subcode === undefined ? {} : { subcode: described.subcode }),
      ...(described?.message === undefined ? {} : { message: described.message }),
    };
    if (described?.message !== undefined) failure.detail = redactText(described.message, secrets);
    // A 2xx whose body is an error with no readable code is still an error of the client's kind.
    return fail(status >= 200 && status < 300 && failure.code === undefined ? { ...failure, status: 400 } : failure);
  }
  if (!isRecord(parsed)) return transportFailure("malformed");
  return { status, body: parsed };
}

interface DescribedError {
  readonly code?: number;
  readonly subcode?: number;
  readonly message?: string;
}

/** The two error shapes of Instagram: `{ error: { message, code, error_subcode } }` (Graph) and `{ error_type, code, error_message }` (the exchange). */
function describeError(body: unknown): DescribedError | null {
  if (!isRecord(body)) return null;
  const nested = body["error"];
  if (isRecord(nested)) {
    const code = integer(nested["code"]);
    const subcode = integer(nested["error_subcode"]);
    const message = typeof nested["message"] === "string" ? nested["message"] : undefined;
    return { ...(code === undefined ? {} : { code }), ...(subcode === undefined ? {} : { subcode }), ...(message === undefined ? {} : { message }) };
  }
  if (typeof body["error_message"] === "string" || typeof body["error_type"] === "string") {
    // `code` here is the HTTP status the exchange repeats, not an Instagram error code: it is not read.
    return typeof body["error_message"] === "string" ? { message: body["error_message"] } : {};
  }
  return null;
}

/** The body as text, or `null` when it is longer than `maxBytes`. Stops reading at the limit (the BAZG `readCapped` shape). */
async function readCapped(response: Response, maxBytes: number): Promise<string | null> {
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(bytes);
}

