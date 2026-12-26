import { beforeEach, describe, expect, it } from "bun:test";
import { db, makeAccount, resetWorld } from "../../test-support/world";
import { CredentialCipher } from "./credentialCipher";
import { Secret } from "../lib/secret";

const TOKEN = "IGAAXdbsentineltoken0123456789abcdef";

describe("a stored credential (AC-3.4)", () => {
  beforeEach(resetWorld);
  const cipher = new CredentialCipher([{ version: 1, key: new Uint8Array(32).fill(5) }]);

  it("reads back from the database as ciphertext only, and decrypts only for its own account", async () => {
    const account = await makeAccount();
    const other = await makeAccount();
    const enc = cipher.encrypt(account.id, new Secret(TOKEN));
    const now = new Date();
    await db.socialCredential.create({
      data: { accountId: account.id, keyVersion: enc.keyVersion, iv: enc.iv, ciphertext: enc.ciphertext, generation: 1, obtainedAt: now, refreshedAt: now, expiresAt: now },
    });

    // Raw, as a database reader sees the row: no column holds the token or any recognisable part of it.
    const raw = await db.$queryRaw<Array<Record<string, unknown>>>`SELECT * FROM social_credential WHERE "accountId" = ${account.id}`;
    const dump = Buffer.from(JSON.stringify(raw, (_k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString("latin1") : v)), "latin1");
    expect(dump.includes(Buffer.from(TOKEN))).toBe(false);
    expect(dump.includes(Buffer.from(TOKEN.slice(0, 10)))).toBe(false);

    const row = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    const back = cipher.decrypt(account.id, row);
    expect(back.ok && back.token.reveal()).toBe(TOKEN);
    // The same row copied onto another account's id does not decrypt.
    expect(cipher.decrypt(other.id, row)).toEqual({ ok: false, reason: "undecryptable" });
  });
});
