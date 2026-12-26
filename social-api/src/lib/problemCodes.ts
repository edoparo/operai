/**
 * Every `code` a social-api Problem can carry (specs/20261222-postforge plan § API contracts, AC-8.10, AC-10.2). social-ui keeps an
 * English and an Italian sentence for each one (a cross-package test, T17), so a code is added here by the task that raises it, in
 * the same commit, and `problemCodes.test.ts` fails on a `code: "…"` in the source that is not listed.
 */
export const PROBLEM_CODES = [
  // ─── Every route, from T3 on ───────────────────────────────────────────────────────────────────────────────
  "unauthorized", // 401: no valid session (the JWT guard)
  "forbidden", // 403: no `social:access`
  "account_manage_required", // 403: a write that needs `account:manage`
  "authz_unavailable", // 503: `auth` could not say; never read as an allow
  "invalid_request", // 400: a body, query or path parameter that fails its schema
  "not_found", // 404: a path nothing serves
  "payload_too_large", // 413: a body over the 16 KiB cap
  "internal_error", // 500: a fault; nothing of it is returned
  "request_refused", // any other refusal the framework itself raises
  // ─── Brands and accounts, T6 ───────────────────────────────────────────────────────────────────────────────
  "brand_name_taken", // 409: a non-archived brand already has this name, ignoring case and surrounding spaces (AC-1.1)
  "brand_not_found", // 404 on a brand route; 422 when an account is moved to a brand that does not exist
  "brand_archived", // 422: an account is moved to an archived brand (AC-1.5)
  "account_not_found", // 404: no such account, whatever the reason (a person without access never gets this far)
  "precondition_required", // 428: a write without a well-formed If-Match
  "version_conflict", // 409: the record moved since the caller loaded it; carries currentVersion
  // ─── Connect and reconnect, T7 ─────────────────────────────────────────────────────────────────────────────
  "platform_not_supported", // 422: a platform other than instagram (AC-1.4)
  "oauth_not_configured", // 503: the Meta app's credentials are not set (AC-2.9)
  "oauth_state_invalid", // 409: unknown, expired, used or another person's authorization state (AC-2.7)
  "connect_cancelled", // 422: the person refused consent or cancelled at Instagram (AC-2.5)
  "instagram_refused", // 422: Instagram refused the account, e.g. not a tester of the app in development mode (AC-2.6)
  "account_mismatch", // 409: Reconnect was signed in as another Instagram account; carries expectedUsername (AC-2.4)
  "scope_missing", // 422: the person did not grant both permissions (AC-2.8)
  "instagram_exchange_failed", // 502: Instagram did not accept the code, or the identity read failed (AC-2.8)
  "instagram_token_upgrade_failed", // 502: Instagram did not issue the 60-day token (AC-2.8)
  "instagram_unavailable", // 503: Instagram could not be reached or answered with a server error (AC-2.8)
  // ─── Runs and manual sync, T9 ──────────────────────────────────────────────────────────────────────────────
  "sync_in_progress", // 409: a run holds the account's live lease; carries runId, the same id `sync.runningRunId` shows (AC-4.13)
  "sync_throttled", // 429: a run started less than 5 minutes ago; carries nextPossibleAt, with Retry-After (AC-4.13)
  "account_disconnected", // 409: no usable credential, so nothing to sync with (AC-4.13)
  "run_not_found", // 404: no such run
  // ─── Thumbnails, T10 ───────────────────────────────────────────────────────────────────────────────────────
  "media_not_found", // 404: no such media
  "thumbnail_not_stored", // 404: the media has no stored thumbnail (the page shows its placeholder, AC-6.2)
  "storage_unconfigured", // 503: the service has no thumbnails bucket configured
  // ─── Media list, T11 ──────────────────────────────────────────────────────────────────────────────────────
  "invalid_cursor", // 400: a media list cursor that is not one this API issued
] as const;

export type ProblemCode = (typeof PROBLEM_CODES)[number];
