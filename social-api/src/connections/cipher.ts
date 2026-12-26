import { CredentialCipher } from "../crypto/credentialCipher";
import { env } from "../lib/env";
import { parseTokenKeys } from "../lib/tokenKeys";

let held: { readonly keys: string; readonly cipher: CredentialCipher } | null = null;

/**
 * The cipher of this process, built from `SOCIAL_TOKEN_KEYS` (validated at start) and kept per value, so a test that changes the
 * variable gets a new one. A malformed value cannot reach here: `env.ts` exits on it.
 */
export function credentialCipher(): CredentialCipher {
  if (held?.keys !== env.SOCIAL_TOKEN_KEYS) {
    const parsed = parseTokenKeys(env.SOCIAL_TOKEN_KEYS);
    if (!parsed.ok) throw new Error("SOCIAL_TOKEN_KEYS is not readable");
    held = { keys: env.SOCIAL_TOKEN_KEYS, cipher: new CredentialCipher(parsed.keys) };
  }
  return held.cipher;
}
