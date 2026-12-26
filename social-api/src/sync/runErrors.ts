/**
 * Why a run failed, as the closed set `RunView.errorCode` carries (specs/20261222-postforge plan § API contracts, AC-4.6). Codes only:
 * the one piece of foreign text a run keeps is Instagram's own message, redacted, in `sync_run.errorMessage`, and never returned.
 */

import { IgError } from "../instagram/errors";
import { redactText } from "../lib/redact";
import type { Secret } from "../lib/secret";

export const RUN_ERROR_CODES = [
  "token_invalid",
  "refresh_failed",
  "credential_replaced",
  "rate_limited",
  "instagram_unavailable",
  "run_timeout",
  "account_disconnected",
  "lease_lost",
  "internal",
  "imported_failure",
] as const;

export type RunErrorCode = (typeof RUN_ERROR_CODES)[number];

/** A failure the runner decided on, with the code it ends under. `detail` is already safe text, or absent. */
export class RunFailure extends Error {
  constructor(
    readonly code: RunErrorCode,
    readonly detail?: string,
  ) {
    super(`sync run failed: ${code}`);
    this.name = "RunFailure";
  }
}

/** The run lost its lease (a disconnect, a lapse, another run's claim): it stops and writes nothing more (R-B2). */
export class LeaseLost extends Error {
  constructor() {
    super("the run no longer holds the account's lease");
    this.name = "LeaseLost";
  }
}

/** Codes that say something about the account's access, shown as its "last error" (AC-2.10, AC-2.13). The run's own fate is not one. */
export const ACCOUNT_ERROR_CODES: ReadonlySet<RunErrorCode> = new Set(["token_invalid", "refresh_failed", "rate_limited", "instagram_unavailable", "run_timeout", "internal"]);

/** What an `IgError` is, as far as the run's outcome goes (a 4xx we cannot proceed from reads as Instagram not answering usefully). */
export function codeOfIgError(error: IgError): RunErrorCode {
  if (error.kind === "token_invalid") return "token_invalid";
  if (error.kind === "rate_limited") return "rate_limited";
  return "instagram_unavailable";
}

/** The sanitised message of a failed Instagram call: kind, status, code and Instagram's own words, with every secret removed, ≤ 300. */
export function describeIgError(error: IgError, secrets: readonly Secret[]): string {
  const facts = [`instagram ${error.kind}`, ...(error.status === undefined ? [] : [`status ${error.status}`]), ...(error.code === undefined ? [] : [`code ${error.code}`])].join(" ");
  return redactText(error.detail === undefined ? facts : `${facts}: ${error.detail}`, secrets);
}
