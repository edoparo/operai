/**
 * Whether a refused code exchange is Instagram refusing THIS PERSON (AC-2.6) or a failure of the exchange (AC-2.8).
 *
 * While the Meta app is in development mode (ledger D13) Instagram refuses, on the return or on the code exchange, an account that is
 * not a tester of the app, with an OAuthException that names the developer role or the tester. That is the one refusal the person can
 * act on (an administrator adds the account as a tester), so it gets its own code and the page its own sentence. Pure: it reads the
 * already-redacted `detail` of an `IgError` and returns a word; the text itself is never returned to anyone.
 */

import type { IgError } from "../instagram/errors";

export type ExchangeRefusal = "instagram_refused" | "instagram_exchange_failed";

const TESTER_REFUSAL = /developer role|\btester\b|development mode|not a developer|not (?:an? )?(?:authorized|approved) (?:developer|tester)/i;

export function classifyExchangeError(error: Pick<IgError, "kind" | "detail">): ExchangeRefusal {
  // Only a 4xx the app's own mode explains: a 5xx, a rate limit or a dead network is never "refused".
  if (error.kind !== "client_error" && error.kind !== "invalid_parameter") return "instagram_exchange_failed";
  return error.detail !== undefined && TESTER_REFUSAL.test(error.detail) ? "instagram_refused" : "instagram_exchange_failed";
}
