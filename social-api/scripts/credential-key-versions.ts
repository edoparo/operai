/**
 * `bun run credentials:key-versions` (specs/20261222-postforge plan § The credential, AC-3.5): prints how many stored credentials sit
 * under each key version of `SOCIAL_TOKEN_KEYS`, so an operator knows when an old version can be removed. Read-only; prints counts and
 * version numbers only, never a key, a token, a ciphertext or an account id.
 *
 * Reads DATABASE_URL (and SOCIAL_TOKEN_KEYS, only for which versions are configured) from the environment like the service does; it
 * does not load the service's env module, so a missing variable of another group does not stop it.
 */

import { db } from "../src/lib/db";
import { countCredentialsByKeyVersion, formatKeyVersionReport } from "../src/crypto/keyVersions";
import { parseTokenKeys } from "../src/lib/tokenKeys";

async function main(): Promise<number> {
  const text = process.env["SOCIAL_TOKEN_KEYS"];
  const parsed = text ? parseTokenKeys(text) : null;
  const configured = parsed?.ok ? new Set(parsed.keys.map((entry) => entry.version)) : null;
  if (configured === null) console.error("SOCIAL_TOKEN_KEYS is not set or not valid here: the configured column reads unknown.");

  try {
    console.log(formatKeyVersionReport(await countCredentialsByKeyVersion(db, configured)));
    return 0;
  } catch {
    // The database's text may name the connection string: say what failed, not why.
    console.error("Could not read the credential table (is DATABASE_URL set and migrated?).");
    return 1;
  } finally {
    await db.$disconnect();
  }
}

process.exit(await main());
