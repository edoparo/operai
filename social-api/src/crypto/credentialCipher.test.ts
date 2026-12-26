import { createCipheriv, randomBytes } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { CredentialCipher, type StoredCredential } from "./credentialCipher";
import { Secret } from "../lib/secret";
import type { TokenKey } from "../lib/tokenKeys";

const keyOf = (version: number, fill: number): TokenKey => ({ version, key: new Uint8Array(32).fill(fill) });
const TOKEN = "IGAAXsentineltoken0123456789abcdef-é✓";
const ACCOUNT = "acct-1";

const asStored = (e: { keyVersion: number; iv: Uint8Array; ciphertext: Uint8Array }): StoredCredential => ({
  keyVersion: e.keyVersion,
  iv: Buffer.from(e.iv),
  ciphertext: Buffer.from(e.ciphertext),
});

describe("CredentialCipher (AC-3.4, AC-3.5)", () => {
  const v1 = new CredentialCipher([keyOf(1, 11)]);

  it("round-trips a token and records the key version that encrypted it", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    expect(enc.keyVersion).toBe(1);
    const dec = v1.decrypt(ACCOUNT, asStored(enc));
    expect(dec.ok).toBe(true);
    if (dec.ok) expect(dec.token.reveal()).toBe(TOKEN);
  });

  it("uses a fresh 12-byte IV for every encryption, and a ciphertext of the plaintext plus a 16-byte tag", () => {
    const seen = new Set<string>();
    const ciphertexts = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
      expect(enc.iv.length).toBe(12);
      expect(enc.ciphertext.length).toBe(Buffer.byteLength(TOKEN, "utf8") + 16);
      seen.add(Buffer.from(enc.iv).toString("hex"));
      ciphertexts.add(Buffer.from(enc.ciphertext).toString("hex"));
    }
    expect(seen.size).toBe(500);
    expect(ciphertexts.size).toBe(500);
  });

  it("stores nothing of the token in the clear (AC-3.4)", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    const haystack = Buffer.concat([Buffer.from(enc.iv), Buffer.from(enc.ciphertext)]);
    expect(haystack.includes(Buffer.from(TOKEN, "utf8"))).toBe(false);
    expect(haystack.includes(Buffer.from(TOKEN.slice(0, 8), "utf8"))).toBe(false);
  });

  it("does not decrypt under a wrong key of the same version", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    const other = new CredentialCipher([keyOf(1, 22)]);
    expect(other.decrypt(ACCOUNT, asStored(enc))).toEqual({ ok: false, reason: "undecryptable" });
  });

  it("does not decrypt on another account's row (the AAD binds the ciphertext to its account)", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    expect(v1.decrypt("acct-2", asStored(enc))).toEqual({ ok: false, reason: "undecryptable" });
  });

  it("fails the same way for a wrong key and a wrong account, so a failure says nothing about which part was wrong", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    const wrongKey = new CredentialCipher([keyOf(1, 22)]).decrypt(ACCOUNT, asStored(enc));
    const wrongAccount = v1.decrypt("acct-2", asStored(enc));
    expect(wrongKey).toEqual(wrongAccount);
  });

  it("does not decrypt a row whose key version was changed to another configured one (the version is in the AAD)", () => {
    const both = new CredentialCipher([keyOf(1, 11), keyOf(2, 11)]); // the SAME key material under two versions
    const enc = both.encrypt(ACCOUNT, new Secret(TOKEN));
    expect(enc.keyVersion).toBe(2);
    expect(both.decrypt(ACCOUNT, { ...asStored(enc), keyVersion: 1 })).toEqual({ ok: false, reason: "undecryptable" });
  });

  it("detects a changed ciphertext, tag or IV", () => {
    const enc = v1.encrypt(ACCOUNT, new Secret(TOKEN));
    const flip = (bytes: Uint8Array, at: number) => {
      const copy = Buffer.from(bytes);
      copy[at] = (copy[at] ?? 0) ^ 1;
      return copy;
    };
    const stored = asStored(enc);
    expect(v1.decrypt(ACCOUNT, { ...stored, ciphertext: flip(stored.ciphertext, 0) }).ok).toBe(false);
    expect(v1.decrypt(ACCOUNT, { ...stored, ciphertext: flip(stored.ciphertext, stored.ciphertext.length - 1) }).ok).toBe(false);
    expect(v1.decrypt(ACCOUNT, { ...stored, iv: flip(stored.iv, 0) }).ok).toBe(false);
  });

  it("answers `undecryptable`, never an exception, for malformed stored bytes", () => {
    const enc = asStored(v1.encrypt(ACCOUNT, new Secret(TOKEN)));
    expect(v1.decrypt(ACCOUNT, { ...enc, iv: Buffer.alloc(11) })).toEqual({ ok: false, reason: "undecryptable" });
    expect(v1.decrypt(ACCOUNT, { ...enc, iv: Buffer.alloc(16) })).toEqual({ ok: false, reason: "undecryptable" });
    expect(v1.decrypt(ACCOUNT, { ...enc, ciphertext: Buffer.alloc(0) })).toEqual({ ok: false, reason: "undecryptable" });
    expect(v1.decrypt(ACCOUNT, { ...enc, ciphertext: Buffer.alloc(15) })).toEqual({ ok: false, reason: "undecryptable" });
    // A message of a tag alone is a valid GCM message of an EMPTY plaintext; a token is never empty, so it is refused, not wrapped.
    const iv = randomBytes(12);
    const forged = createCipheriv("aes-256-gcm", Buffer.alloc(32, 11), iv, { authTagLength: 16 });
    forged.setAAD(Buffer.from(`social-credential|${ACCOUNT}|1`));
    forged.final();
    expect(v1.decrypt(ACCOUNT, { keyVersion: 1, iv, ciphertext: forged.getAuthTag() })).toEqual({ ok: false, reason: "undecryptable" });
  });

  describe("key rotation (AC-3.5)", () => {
    it("with keys {1,2}: encrypts under 2 and still decrypts a row written under 1", () => {
      const underV1 = asStored(v1.encrypt(ACCOUNT, new Secret(TOKEN)));
      const rotated = new CredentialCipher([keyOf(1, 11), keyOf(2, 33)]);
      expect(rotated.currentVersion).toBe(2);
      expect([...rotated.configuredVersions].sort()).toEqual([1, 2]);
      const old = rotated.decrypt(ACCOUNT, underV1);
      expect(old.ok && old.token.reveal()).toBe(TOKEN);
      // The re-encryption a refresh does: the same token, now under 2, and 2 alone can read it.
      const re = rotated.encrypt(ACCOUNT, old.ok ? old.token : new Secret("unreachable"));
      expect(re.keyVersion).toBe(2);
      expect(new CredentialCipher([keyOf(2, 33)]).decrypt(ACCOUNT, asStored(re)).ok).toBe(true);
      expect(v1.decrypt(ACCOUNT, asStored(re))).toEqual({ ok: false, reason: "key_unavailable" });
    });

    it("the order of the list does not decide the current version, the highest does", () => {
      expect(new CredentialCipher([keyOf(2, 33), keyOf(1, 11)]).currentVersion).toBe(2);
    });

    it("with keys {2} and a row under 1: `key_unavailable`, no exception", () => {
      const underV1 = asStored(v1.encrypt(ACCOUNT, new Secret(TOKEN)));
      const only2 = new CredentialCipher([keyOf(2, 33)]);
      expect(() => only2.decrypt(ACCOUNT, underV1)).not.toThrow();
      expect(only2.decrypt(ACCOUNT, underV1)).toEqual({ ok: false, reason: "key_unavailable" });
    });
  });

  it("refuses a key that is not exactly 32 bytes where the cipher is built, short or long", () => {
    for (const length of [0, 16, 31, 33, 64]) {
      expect(() => new CredentialCipher([{ version: 1, key: new Uint8Array(length).fill(7) }])).toThrow("exactly 32 bytes");
    }
    expect(() => new CredentialCipher([keyOf(1, 7), { version: 2, key: new Uint8Array(33) }])).toThrow("exactly 32 bytes");
  });

  it("refuses a stored row whose IV is not the 12 bytes this code writes, even when it is a valid AES-GCM message under the right key and AAD", () => {
    const key = Buffer.alloc(32, 11);
    for (const length of [8, 13, 16]) {
      const iv = randomBytes(length);
      const forged = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
      forged.setAAD(Buffer.from(`social-credential|${ACCOUNT}|1`));
      const ciphertext = Buffer.concat([forged.update(Buffer.from(TOKEN, "utf8")), forged.final(), forged.getAuthTag()]);
      expect([length, v1.decrypt(ACCOUNT, { keyVersion: 1, iv, ciphertext })]).toEqual([length, { ok: false, reason: "undecryptable" }]);
    }
    // The same forgery with the 12-byte IV is what the code itself would have written: it does decrypt (the control of this test).
    const iv = randomBytes(12);
    const ok = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    ok.setAAD(Buffer.from(`social-credential|${ACCOUNT}|1`));
    const ciphertext = Buffer.concat([ok.update(Buffer.from(TOKEN, "utf8")), ok.final(), ok.getAuthTag()]);
    expect(v1.decrypt(ACCOUNT, { keyVersion: 1, iv, ciphertext }).ok).toBe(true);
  });

  it("refuses to be built without a key, and never prints key material", () => {
    expect(() => new CredentialCipher([])).toThrow();
    const printed = [String(v1), JSON.stringify(v1), Bun.inspect(v1), Bun.inspect({ v1 })].join("|");
    expect(printed).not.toContain(Buffer.alloc(32, 11).toString("base64"));
    expect(printed).not.toContain(Buffer.alloc(32, 11).toString("hex"));
    expect(Object.getOwnPropertyNames(v1)).toEqual([]);
  });
});
