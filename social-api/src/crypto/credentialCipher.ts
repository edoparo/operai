/**
 * The credential cipher (specs/20261222-postforge plan § The credential, ADR 20261222-a-third-party-credential-a-service-must-refresh-
 * is-stored-encrypted-at-rest-under-a-versioned-environment-key-…): AES-256-GCM over `node:crypto`, no dependency.
 *
 *  - a FRESH random 12-byte IV for every encryption (never derived, never reused: the stored `iv` column is that value);
 *  - the 16-byte tag is appended to the ciphertext, so the column holds `ciphertext || tag`;
 *  - AAD = `social-credential|<accountId>|<keyVersion>`: a ciphertext copied onto another account's row, or relabelled with another
 *    key version, fails to decrypt (and GCM makes any changed byte fail too, rather than yield a wrong token);
 *  - the key of a version is one entry of `SOCIAL_TOKEN_KEYS` (src/lib/tokenKeys.ts parses it); the HIGHEST version encrypts, every
 *    configured one decrypts, so a rotation is additive (AC-3.5).
 *
 * Failure is a value, never an exception, and says as little as it can: `key_unavailable` is a fact about OUR configuration (the row's
 * version is not configured: the account reads `disconnected`, no crash), and `undecryptable` is every other cause (wrong key, wrong
 * account, a changed byte, malformed bytes) with no hint of which, so a failed read teaches nobody anything about the stored row.
 *
 * `reveal()` is called here (the key's base64 and the token to encrypt) and in the Instagram client's request builder, nowhere else.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Secret } from "../lib/secret";
import type { TokenKey } from "../lib/tokenKeys";

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** What `social_credential` holds besides the account id: the row an encryption produces and a decryption reads. */
export interface StoredCredential {
  readonly keyVersion: number;
  readonly iv: Uint8Array;
  readonly ciphertext: Uint8Array;
}

/** What an encryption returns: a `StoredCredential` whose bytes are typed as Prisma's `Bytes` takes them. */
export interface EncryptedCredential extends StoredCredential {
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: Uint8Array<ArrayBuffer>;
}

export type DecryptFailure = "key_unavailable" | "undecryptable";
export type DecryptResult = { readonly ok: true; readonly token: Secret } | { readonly ok: false; readonly reason: DecryptFailure };

function additionalData(accountId: string, keyVersion: number): Buffer {
  return Buffer.from(`social-credential|${accountId}|${keyVersion}`, "utf8");
}

export class CredentialCipher {
  /** Each key as a `Secret` of its base64: no printable or enumerable key material hangs off this object. */
  readonly #keys = new Map<number, Secret>();
  readonly #current: number;

  constructor(keys: readonly TokenKey[]) {
    if (keys.length === 0) throw new TypeError("a CredentialCipher needs at least one key");
    for (const { version, key } of keys) {
      if (key.length !== 32) throw new TypeError("a credential key must be exactly 32 bytes");
      this.#keys.set(version, new Secret(Buffer.from(key).toString("base64")));
    }
    this.#current = Math.max(...this.#keys.keys());
  }

  /** The version new encryptions use: the highest configured. */
  get currentVersion(): number {
    return this.#current;
  }

  /** The versions this process can decrypt: what `tokenState` reads to say `key_unavailable`. */
  get configuredVersions(): ReadonlySet<number> {
    return new Set(this.#keys.keys());
  }

  encrypt(accountId: string, token: Secret): EncryptedCredential {
    const keyVersion = this.#current;
    const key = Buffer.from(this.#keys.get(keyVersion)!.reveal(), "base64");
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(additionalData(accountId, keyVersion));
    const plaintext = Buffer.from(token.reveal(), "utf8");
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
    plaintext.fill(0);
    key.fill(0);
    return { keyVersion, iv: Uint8Array.from(iv), ciphertext: Uint8Array.from(ciphertext) };
  }

  decrypt(accountId: string, stored: StoredCredential): DecryptResult {
    const secret = this.#keys.get(stored.keyVersion);
    if (!secret) return { ok: false, reason: "key_unavailable" };
    // A token is never empty, so a message of a tag alone is refused here as malformed.
    if (stored.iv.length !== IV_BYTES || stored.ciphertext.length <= TAG_BYTES) return { ok: false, reason: "undecryptable" };

    const key = Buffer.from(secret.reveal(), "base64");
    let plaintext: Buffer | undefined;
    try {
      const body = stored.ciphertext.subarray(0, stored.ciphertext.length - TAG_BYTES);
      const tag = stored.ciphertext.subarray(stored.ciphertext.length - TAG_BYTES);
      const decipher = createDecipheriv("aes-256-gcm", key, stored.iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(additionalData(accountId, stored.keyVersion));
      decipher.setAuthTag(tag);
      plaintext = Buffer.concat([decipher.update(body), decipher.final()]);
      return { ok: true, token: new Secret(plaintext.toString("utf8")) };
    } catch {
      // Deliberately not looking at the error: it is the library's text, and every cause answers the same.
      return { ok: false, reason: "undecryptable" };
    } finally {
      plaintext?.fill(0);
      key.fill(0);
    }
  }
}
