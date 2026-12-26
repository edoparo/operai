/**
 * `SOCIAL_TOKEN_KEYS` (specs/20261222-postforge plan § The credential, ADR 20261222-a-third-party-credential-a-service-must-refresh-is-stored-encrypted-at-rest-…):
 * a comma-separated list of `<version>:<base64 of exactly 32 bytes>`, versions distinct positive integers, the HIGHEST version current
 * (one variable, no separate "current" that could disagree with the list).
 *
 * Pure: it reads the text it is given and returns bytes or a REASON. A reason names the rule and the entry's position, never any
 * part of the text (the value is a key: AC-3.6, AC-3.1). The credential cipher (src/crypto, T4) wraps the bytes it takes from here.
 */

export interface TokenKey {
  readonly version: number;
  /** Exactly 32 bytes (AES-256). Never logged, never returned; the cipher puts it in a `Secret`. */
  readonly key: Uint8Array;
}

export type TokenKeysResult =
  | { readonly ok: true; readonly keys: readonly TokenKey[]; readonly currentVersion: number }
  | { readonly ok: false; readonly reason: string };

/** `openssl rand -base64 32`: 44 characters, standard alphabet, exactly one `=` of padding. */
const BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=$/;
/** A canonical positive integer that fits the `keyVersion` column (Postgres integer). */
const VERSION = /^[1-9][0-9]{0,8}$/;

export function parseTokenKeys(text: string): TokenKeysResult {
  const entries = text.split(",").map((entry) => entry.trim());
  if (entries.length === 1 && entries[0] === "") return { ok: false, reason: "must hold at least one <version>:<base64 key> entry" };

  const keys: TokenKey[] = [];
  const seen = new Set<number>();
  for (const [index, entry] of entries.entries()) {
    const position = index + 1;
    const colon = entry.indexOf(":");
    if (colon < 0) return { ok: false, reason: `entry ${position} must be <version>:<base64 key>` };
    const versionText = entry.slice(0, colon);
    const keyText = entry.slice(colon + 1);
    if (!VERSION.test(versionText)) return { ok: false, reason: `entry ${position} must start with a positive integer version` };
    const version = Number(versionText);
    if (seen.has(version)) return { ok: false, reason: `entry ${position} repeats a key version` };
    if (!BASE64_32_BYTES.test(keyText)) return { ok: false, reason: `entry ${position} must be the base64 of exactly 32 bytes` };
    const key = Uint8Array.from(Buffer.from(keyText, "base64"));
    // The pattern pins the length, and a non-zero final symbol would mean non-canonical padding bits: refuse what does not round-trip.
    if (key.length !== 32 || Buffer.from(key).toString("base64") !== keyText) {
      return { ok: false, reason: `entry ${position} must be the base64 of exactly 32 bytes` };
    }
    seen.add(version);
    keys.push({ version, key });
  }
  return { ok: true, keys, currentVersion: Math.max(...seen) };
}
