/**
 * The fence (specs/20261222-postforge plan § The fence, R-B2): every DATA write a run makes happens in a transaction that first checks
 * that the run still holds the account's live lease, `FOR SHARE`. A run whose lease lapsed (its instance paused), was cleared (a
 * disconnect) or was taken by another run (a second claim) therefore writes nothing, so "at most one run in progress" holds for
 * writes, not only for starts. The check is on the run's id, never on the credential's generation: a credential recreated after a
 * disconnect restarts at generation 1, and the fence must still refuse the run that began before it.
 *
 * The one write without a fence is the run's own end (`finishRun`), which touches only the run's row and a lease that is still its own.
 */

import { db } from "../lib/db";
import type { Prisma } from "../lib/generated/prisma/client";
import { LeaseLost } from "./runErrors";

export type Tx = Prisma.TransactionClient;

/** Runs `write` in a transaction that holds the account row `FOR SHARE` while the lease is this run's and live; else `LeaseLost`. */
export async function withFence<T>(accountId: string, runId: string, write: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    const held = await tx.$queryRaw<Array<{ held: number }>>`
      SELECT 1 AS held FROM social_account WHERE id = ${accountId} AND "leaseRunId" = ${runId} AND "leaseUntil" > now() FOR SHARE`;
    if (held.length === 0) throw new LeaseLost();
    return write(tx);
  });
}

/** The same question without a lock, asked before an Instagram call so a stopped run makes no further call. */
export async function assertLease(accountId: string, runId: string): Promise<void> {
  const held = await db.$queryRaw<Array<{ held: number }>>`
    SELECT 1 AS held FROM social_account WHERE id = ${accountId} AND "leaseRunId" = ${runId} AND "leaseUntil" > now()`;
  if (held.length === 0) throw new LeaseLost();
}
