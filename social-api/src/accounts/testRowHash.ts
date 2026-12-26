/**
 * Test helper (not a test): a content hash of whole tables, so a test can prove a write changed NOTHING else ("row-hash unchanged",
 * specs/20261222-postforge AC-1.5, AC-8.6): the hash covers every column of every row, in a fixed order, so a rewritten `updatedAt`
 * shows as a difference.
 */

import { db } from "../lib/db";

export const ALL_TABLES = [
  "brand",
  "social_account",
  "social_credential",
  "connect_attempt",
  "media",
  "media_snapshot",
  "account_snapshot",
  "sync_run",
  "refused_metric",
] as const;

export type TableName = (typeof ALL_TABLES)[number];

/** `md5` over each row's text form, rows sorted by that text: the same rows give the same hash, one changed byte another. */
export async function tableHash(table: TableName): Promise<string> {
  const rows = await db.$queryRawUnsafe<Array<{ h: string | null }>>(`SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS h FROM "${table}" t`);
  return rows[0]?.h ?? "";
}

export async function hashTables(tables: readonly TableName[] = ALL_TABLES): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const table of tables) out[table] = await tableHash(table);
  return out;
}
