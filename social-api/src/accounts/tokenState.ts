/**
 * Token state, DERIVED ON READ (specs/20261222-postforge plan § Data model, Token state; AC-2.10, AC-3.5): pure, given `now` and the
 * key versions this process has configured. Nothing here is stored or swept (ADR 20260714-invitation-lifecycle-derived-expiry-state).
 *
 *   no credential                      → disconnected, reason = disconnectCode (token_invalid | disconnected_by_user) or not_connected
 *   key version not configured         → disconnected, key_unavailable   (checked before the date: a credential we cannot read is not judged)
 *   expiresAt ≤ now                    → disconnected, token_expired
 *   expiresAt ≤ now + 7 days           → expiring
 *   otherwise                          → connected
 *
 * A row in `social_credential` exists exactly while a token is held, so the credential argument is that row or null.
 */

export type TokenState = "connected" | "expiring" | "disconnected";
export type TokenReason = "not_connected" | "token_invalid" | "token_expired" | "key_unavailable" | "disconnected_by_user";

export interface TokenStateResult {
  readonly state: TokenState;
  readonly reason: TokenReason | null;
}

export interface TokenStateInput {
  readonly now: Date;
  /** The credential row's key version and expiry, or null when no row exists. */
  readonly credential: { readonly keyVersion: number; readonly expiresAt: Date } | null;
  /** `social_account.disconnectCode`; read only while there is no credential. */
  readonly disconnectCode: string | null;
  /** `CredentialCipher.configuredVersions`. */
  readonly configuredKeyVersions: ReadonlySet<number>;
}

/** "Expiring" means expiry within 7 days (spec P6, AC-2.10). */
export const EXPIRING_WITHIN_MS = 7 * 24 * 60 * 60 * 1000;

const DISCONNECT_CODES: ReadonlySet<string> = new Set<TokenReason>(["token_invalid", "disconnected_by_user"]);

export function tokenState(input: TokenStateInput): TokenStateResult {
  const { credential, now } = input;
  if (credential === null) {
    // The database CHECK keeps `disconnectCode` to the two codes; an unknown one still must not become a reason the contract lacks.
    const reason: TokenReason = input.disconnectCode !== null && DISCONNECT_CODES.has(input.disconnectCode) ? (input.disconnectCode as TokenReason) : "not_connected";
    return { state: "disconnected", reason };
  }
  if (!input.configuredKeyVersions.has(credential.keyVersion)) return { state: "disconnected", reason: "key_unavailable" };
  const remaining = credential.expiresAt.getTime() - now.getTime();
  if (remaining <= 0) return { state: "disconnected", reason: "token_expired" };
  if (remaining <= EXPIRING_WITHIN_MS) return { state: "expiring", reason: null };
  return { state: "connected", reason: null };
}
