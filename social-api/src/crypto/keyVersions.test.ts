import { beforeEach, describe, expect, it } from "bun:test";
import { db, makeAccount, resetWorld } from "../../test-support/world";
import { countCredentialsByKeyVersion, formatKeyVersionReport } from "./keyVersions";

async function storeCredential(keyVersion: number) {
  const account = await makeAccount();
  const now = new Date();
  await db.socialCredential.create({
    data: { accountId: account.id, keyVersion, iv: Buffer.alloc(12, 1), ciphertext: Buffer.from("SENTINEL-CIPHERTEXT-BYTES-0000"), generation: 1, obtainedAt: now, refreshedAt: now, expiresAt: now },
  });
}

describe("credentials:key-versions report (AC-3.5)", () => {
  beforeEach(resetWorld);

  it("counts credentials per key version, and lists a configured version that holds none", async () => {
    await storeCredential(1);
    await storeCredential(1);
    await storeCredential(2);
    const rows = await countCredentialsByKeyVersion(db, new Set([2, 3]));
    expect(rows).toEqual([
      { keyVersion: 1, credentials: 2, configured: false },
      { keyVersion: 2, credentials: 1, configured: true },
      { keyVersion: 3, credentials: 0, configured: true },
    ]);
  });

  it("reads `configured` as unknown when the variable could not be read", async () => {
    await storeCredential(1);
    expect(await countCredentialsByKeyVersion(db, null)).toEqual([{ keyVersion: 1, credentials: 1, configured: null }]);
  });

  it("prints counts and versions only: no id, no byte of a row", async () => {
    await storeCredential(1);
    const report = formatKeyVersionReport(await countCredentialsByKeyVersion(db, new Set([1])));
    expect(report).toBe("key version 1: 1 credential, configured: yes");
    expect(report).not.toMatch(/acct|SENTINEL|brand/);
  });

  it("says so when there is nothing to report", () => {
    expect(formatKeyVersionReport([])).toBe("no credentials stored and no key versions known");
  });
});
