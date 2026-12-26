/**
 * The key-rotation report (AC-3.5, plan § The credential): how many stored credentials sit under each key version, so a person can see
 * when an old version `N` holds none and may be removed from `SOCIAL_TOKEN_KEYS`. Counts and version numbers ONLY: the report reads
 * no ciphertext, no IV and no key, and prints no account id.
 */

import type { PrismaClient } from "../lib/generated/prisma/client";

export interface KeyVersionCount {
  readonly keyVersion: number;
  readonly credentials: number;
  /** Whether this process's `SOCIAL_TOKEN_KEYS` lists the version; `null` when the variable could not be read. */
  readonly configured: boolean | null;
}

/** One row per version that holds a credential, plus every configured version that holds none (the one that may go), ascending. */
export async function countCredentialsByKeyVersion(
  client: Pick<PrismaClient, "socialCredential">,
  configuredVersions: ReadonlySet<number> | null,
): Promise<KeyVersionCount[]> {
  const grouped = await client.socialCredential.groupBy({ by: ["keyVersion"], _count: { _all: true } });
  const counts = new Map<number, number>(grouped.map((row) => [row.keyVersion, row._count._all]));
  for (const version of configuredVersions ?? []) if (!counts.has(version)) counts.set(version, 0);
  return [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([keyVersion, credentials]) => ({ keyVersion, credentials, configured: configuredVersions === null ? null : configuredVersions.has(keyVersion) }));
}

export function formatKeyVersionReport(rows: readonly KeyVersionCount[]): string {
  if (rows.length === 0) return "no credentials stored and no key versions known";
  return rows
    .map((row) => {
      const configured = row.configured === null ? "unknown" : row.configured ? "yes" : "no";
      return `key version ${row.keyVersion}: ${row.credentials} credential${row.credentials === 1 ? "" : "s"}, configured: ${configured}`;
    })
    .join("\n");
}
