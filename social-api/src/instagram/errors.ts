/**
 * What a failed Instagram call is, and nothing else (specs/20261222-postforge plan § The Instagram client, AC-2.11, AC-2.12, AC-3.2).
 *
 * An `IgError` never carries a message read from `fetch` or Bun (they can hold the request URL, and the URL can hold the token: the
 * meetings `GoogleApiError` rule). Its `message` is one of a closed set built from `kind`; Instagram's own `error.message` is carried
 * only as `detail`, already passed through `redactText`, and is for metric classification and the sanitised run message, never for an
 * answer.
 */

export type IgErrorKind =
  /** Code 190 (any subcode) or HTTP 401: the token is dead. The run that learns it disconnects the account (AC-2.11). */
  | "token_invalid"
  /** Codes 4, 17, 32, 613, 80002 or HTTP 429. The token state does not change (AC-2.12). */
  | "rate_limited"
  /** 5xx, a timeout, a network failure, an answer we cannot read. The token state does not change (AC-2.12). */
  | "instagram_unavailable"
  /** Code 100: a parameter (a metric, an object id) Instagram refuses. */
  | "invalid_parameter"
  /** Code 10 "Not enough viewers": a story's insights under 5 viewers. */
  | "not_enough_viewers"
  /** Any other 4xx. */
  | "client_error";

/** Why a call produced no HTTP answer we could use. */
export type IgTransport = "timeout" | "network" | "malformed" | "too_large";

/** What `classifyIgError` reads: facts only, no text from a failure except the one optional `message` of code 10. */
export interface IgFailure {
  readonly status?: number;
  readonly code?: number;
  readonly subcode?: number;
  readonly transport?: IgTransport;
  /** Instagram's own message, used for one thing: telling "not enough viewers" from another reading of code 10. */
  readonly message?: string;
}

const RATE_LIMIT_CODES: ReadonlySet<number> = new Set([4, 17, 32, 613, 80002]);

/**
 * Pure. Order matters: no answer at all is the server's failure; a dead token beats everything (190 comes with 400, 401 with none);
 * a rate limit beats a 5xx (Meta sends code 17 or 4 with several statuses); a 5xx is the server's whatever its body says; only then
 * the 4xx codes.
 */
export function classifyIgError(failure: IgFailure): IgErrorKind {
  if (failure.transport !== undefined) return "instagram_unavailable";
  const { status, code } = failure;
  if (code === 190 || status === 401) return "token_invalid";
  if ((code !== undefined && RATE_LIMIT_CODES.has(code)) || status === 429) return "rate_limited";
  if (status !== undefined && status >= 500) return "instagram_unavailable";
  if (code === 100) return "invalid_parameter";
  if (code === 10) {
    // Code 10 is also Meta's "no permission for this action". With a message that does not speak of viewers it is not a story under 5
    // viewers, and skipping every media silently would hide it.
    return failure.message === undefined || /viewers/i.test(failure.message) ? "not_enough_viewers" : "client_error";
  }
  return "client_error";
}

export interface IgErrorInit {
  readonly kind: IgErrorKind;
  readonly status?: number;
  readonly code?: number;
  readonly subcode?: number;
  /** Instagram's `error.message`, ALREADY redacted and capped (`redactText`). */
  readonly detail?: string;
}

export class IgError extends Error {
  readonly kind: IgErrorKind;
  readonly status?: number;
  readonly code?: number;
  readonly subcode?: number;
  readonly detail?: string;

  constructor(init: IgErrorInit) {
    super(`instagram call failed: ${init.kind}`);
    this.name = "IgError";
    this.kind = init.kind;
    if (init.status !== undefined) this.status = init.status;
    if (init.code !== undefined) this.code = init.code;
    if (init.subcode !== undefined) this.subcode = init.subcode;
    if (init.detail !== undefined) this.detail = init.detail;
  }
}
