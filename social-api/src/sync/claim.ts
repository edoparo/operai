/**
 * The claim (specs/20261222-postforge plan § The sync runner and its scheduler, The claim; ADR 20261222-an-external-observation-…):
 * ONE statement decides which instance runs an account. It takes the lease, and for a scheduled claim moves `nextSyncAt` an hour on in
 * the same statement, so the account is read once per scheduled period even with two instances; the `sync_run` row is inserted in the
 * same transaction. Postgres serialises two statements on the account's row, and the loser re-reads the winner's row and matches
 * nothing: no advisory lock, no session state.
 *
 * An account is claimable only while it holds a credential that has not expired and whose key version this process can read, so a
 * disconnected account is never synced and records no run (AC-4.1, AC-3.5).
 */

import { randomUUID } from "node:crypto";
import { db } from "../lib/db";
import type { PrismaClient } from "../lib/generated/prisma/client";
import { MANUAL_GAP_MINUTES } from "./manualGap";

/** The lease outlives the 20-minute run deadline, so a healthy run never outlives it. */
export const LEASE_MINUTES = 30;
export const SYNC_PERIOD_MINUTES = 60;

export interface Claim {
  readonly runId: string;
  readonly accountId: string;
  readonly trigger: "scheduled" | "manual";
}

/** `$queryRaw` takes the client or a transaction; the claim runs on whichever client the caller names (the tests name a second one). */
type Database = Pick<PrismaClient, "$transaction">;

export async function claimScheduled(accountId: string, configuredKeyVersions: readonly number[], database: Database = db): Promise<Claim | null> {
  const runId = randomUUID();
  return database.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE social_account
      SET "leaseUntil" = now() + make_interval(mins => ${LEASE_MINUTES}), "leaseRunId" = ${runId},
          "nextSyncAt" = now() + make_interval(mins => ${SYNC_PERIOD_MINUTES}), "updatedAt" = now()
      WHERE id = ${accountId} AND "nextSyncAt" <= now() AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
        AND EXISTS (SELECT 1 FROM social_credential c WHERE c."accountId" = social_account.id
                    AND c."expiresAt" > now() AND c."keyVersion" = ANY(${[...configuredKeyVersions]}::int[]))
      RETURNING id`;
    if (rows.length === 0) return null;
    await tx.$executeRaw`INSERT INTO sync_run (id, "accountId", trigger, "startedAt") VALUES (${runId}, ${accountId}, 'scheduled', now())`;
    return { runId, accountId, trigger: "scheduled" as const };
  });
}

/**
 * A manual claim (AC-4.12): the same lease condition, no `nextSyncAt` condition and none moved, and no run of the account started in the
 * last 5 minutes. Why a refusal was refused is read by the route (T9), not here.
 */
export async function claimManual(accountId: string, configuredKeyVersions: readonly number[], requestedBy: string, database: Database = db): Promise<Claim | null> {
  const runId = randomUUID();
  return database.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE social_account
      SET "leaseUntil" = now() + make_interval(mins => ${LEASE_MINUTES}), "leaseRunId" = ${runId}, "updatedAt" = now()
      WHERE id = ${accountId} AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
        AND EXISTS (SELECT 1 FROM social_credential c WHERE c."accountId" = social_account.id
                    AND c."expiresAt" > now() AND c."keyVersion" = ANY(${[...configuredKeyVersions]}::int[]))
        AND NOT EXISTS (SELECT 1 FROM sync_run r WHERE r."accountId" = social_account.id AND r."startedAt" > now() - make_interval(mins => ${MANUAL_GAP_MINUTES}))
      RETURNING id`;
    if (rows.length === 0) return null;
    await tx.$executeRaw`INSERT INTO sync_run (id, "accountId", trigger, "requestedBy", "startedAt") VALUES (${runId}, ${accountId}, 'manual', ${requestedBy}, now())`;
    return { runId, accountId, trigger: "manual" as const };
  });
}
