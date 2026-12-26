/**
 * `AccountView` and `TokenView` (specs/20261222-postforge plan § API contracts; AC-1.3, AC-2.10, AC-3.7): an account as every
 * listing shows it: its brand, platform, username as the platform reports it, token state, last run and sync state.
 *
 * The credential reaches this module as `keyVersion`, `refreshedAt` and `expiresAt` ONLY: the account read selects those three
 * columns of `social_credential` and never its bytes, so no token, no prefix or suffix of one and none of its stored bytes can be in a
 * view, because nothing here ever held them (AC-3.7). The token state is `tokenState`'s, derived on read from the credential row, its
 * key version and the clock; nothing is stored or swept.
 */

import { z } from "@hono/zod-openapi";
import { env } from "../lib/env";
import { db } from "../lib/db";
import type { Prisma } from "../lib/generated/prisma/client";
import { parseTokenKeys } from "../lib/tokenKeys";
import { BrandRefSchema, toBrandRef } from "../brands/brandView";
import { tokenState } from "./tokenState";
import { RUN_SELECT, RunViewSchema, nextManualAt, runningRunId, toRunView } from "./runView";

export const TokenViewSchema = z
  .object({
    state: z.enum(["connected", "expiring", "disconnected"]),
    reason: z.enum(["not_connected", "token_invalid", "token_expired", "key_unavailable", "disconnected_by_user"]).nullable(),
    expiresAt: z.string().nullable(),
    lastRefreshedAt: z.string().nullable(),
    lastErrorCode: z.string().nullable(),
    lastErrorAt: z.string().nullable(),
  })
  .openapi("TokenView", { description: "The ONLY fields about the credential: its state, its expiry, its last refresh and the account's last error. Never the token." });

export type TokenView = z.infer<typeof TokenViewSchema>;

export const AccountViewSchema = z
  .object({
    id: z.string(),
    platform: z.literal("instagram"),
    platformAccountId: z.string(),
    username: z.string().openapi({ description: "As the platform reports it; follows each sync run." }),
    brand: BrandRefSchema,
    token: TokenViewSchema,
    lastRun: RunViewSchema.nullable(),
    sync: z.object({
      runningRunId: z.string().nullable().openapi({ description: "The run holding the account's live lease, else null. Never an open run row." }),
      nextManualAt: z.string().nullable().openapi({ description: "When a manual sync is allowed again, while it is not." }),
    }),
    version: z.number().int().openapi({ description: "Send as `If-Match: \"<version>\"` on a PATCH or a disconnect." }),
    createdAt: z.string(),
  })
  .openapi("AccountView");

export type AccountView = z.infer<typeof AccountViewSchema>;

const ACCOUNT_SELECT = {
  id: true,
  platform: true,
  platformAccountId: true,
  username: true,
  version: true,
  disconnectCode: true,
  lastErrorCode: true,
  lastErrorAt: true,
  leaseUntil: true,
  leaseRunId: true,
  createdAt: true,
  brand: { select: { id: true, name: true, archivedAt: true } },
  credential: { select: { keyVersion: true, refreshedAt: true, expiresAt: true } },
  runs: { orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: 1, select: RUN_SELECT },
} satisfies Prisma.SocialAccountSelect;

type AccountRow = Prisma.SocialAccountGetPayload<{ select: typeof ACCOUNT_SELECT }>;

let versionsOf: { readonly keys: string; readonly versions: ReadonlySet<number> } | null = null;

/**
 * The key versions this process can read, from `SOCIAL_TOKEN_KEYS` (already validated at start). Parsed once per value, so a test
 * that changes the variable sees the change.
 */
export function configuredKeyVersions(): ReadonlySet<number> {
  if (versionsOf?.keys !== env.SOCIAL_TOKEN_KEYS) {
    const parsed = parseTokenKeys(env.SOCIAL_TOKEN_KEYS);
    versionsOf = { keys: env.SOCIAL_TOKEN_KEYS, versions: new Set(parsed.ok ? parsed.keys.map((key) => key.version) : []) };
  }
  return versionsOf.versions;
}

export function toAccountView(row: AccountRow, now: Date, keyVersions: ReadonlySet<number>): AccountView {
  const credential = row.credential;
  const { state, reason } = tokenState({ now, credential, disconnectCode: row.disconnectCode, configuredKeyVersions: keyVersions });
  const lease = { leaseRunId: row.leaseRunId, leaseUntil: row.leaseUntil };
  const newest = row.runs[0] ?? null;
  return {
    id: row.id,
    platform: row.platform as AccountView["platform"],
    platformAccountId: row.platformAccountId,
    username: row.username,
    brand: toBrandRef(row.brand),
    token: {
      state,
      reason,
      expiresAt: credential?.expiresAt.toISOString() ?? null,
      lastRefreshedAt: credential?.refreshedAt.toISOString() ?? null,
      lastErrorCode: row.lastErrorCode,
      lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
    },
    lastRun: newest ? toRunView(newest, lease, now) : null,
    sync: { runningRunId: runningRunId(lease, now), nextManualAt: nextManualAt(newest?.startedAt ?? null, now) },
    version: row.version,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Every account, by brand name (ignoring case), then username, then id (R-D19). No brand, no person filters it (AC-8.11). */
export async function loadAccountViews(): Promise<AccountView[]> {
  const rows = await db.socialAccount.findMany({
    select: ACCOUNT_SELECT,
    orderBy: [{ brand: { nameKey: "asc" } }, { username: "asc" }, { id: "asc" }],
  });
  const now = new Date();
  const versions = configuredKeyVersions();
  return rows.map((row) => toAccountView(row, now, versions));
}

export async function loadAccountView(id: string): Promise<AccountView | null> {
  const row = await db.socialAccount.findUnique({ where: { id }, select: ACCOUNT_SELECT });
  return row ? toAccountView(row, new Date(), configuredKeyVersions()) : null;
}
