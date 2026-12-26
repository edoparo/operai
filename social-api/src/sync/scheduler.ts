/**
 * The tick (specs/20261222-postforge plan § The sync runner and its scheduler, The tick; AC-4.1, AC-4.11): every 60 seconds, per
 * process, find the accounts that are due, claim each (the claim, not this select, decides who runs it) and start the claimed runs
 * WITHOUT awaiting each other, each with its own deadline and its own error boundary, so one account's failure or slowness delays no
 * other's. Same shape as activities-api's `dueReminders.ts`: `setInterval` + `unref`, off under `NODE_ENV=test` and `SOCIAL_SYNC=off`.
 *
 * At most `MAX_CONCURRENT_RUNS` runs per process. The tick claims only as many accounts as there are free slots: a claimed run that
 * waited for a slot would spend its lease and its deadline waiting.
 */

import { credentialCipher } from "../connections/cipher";
import { db } from "../lib/db";
import { env } from "../lib/env";
import type { PrismaClient } from "../lib/generated/prisma/client";
import { claimScheduled, type Claim } from "./claim";
import { executeRun, type RunOptions, type RunResult } from "./run";

export const TICK_MS = 60_000;
export const MAX_CONCURRENT_RUNS = 4;
const DUE_BATCH = 50;

export interface TickOptions {
  /** Which database the select and the claims use (a test names its second instance here). */
  readonly database?: PrismaClient;
  /** Runs a claimed account. Default `executeRun`. */
  readonly execute?: (claim: Claim) => Promise<RunResult>;
  readonly runOptions?: Omit<RunOptions, "accountId" | "runId">;
  readonly configuredKeyVersions?: readonly number[];
}

export interface StartedRun {
  readonly claim: Claim;
  /** Settles when the run has ended; never rejects. */
  readonly finished: Promise<RunResult>;
}

let active = 0;
let selecting = false;

/** The runs this process has in flight (a test reads it to wait for quiet). */
export const activeRuns = (): number => active;

/** One tick: select the due accounts, claim as many as there are free slots, start the claimed runs and return them. */
export async function tick(options: TickOptions = {}): Promise<StartedRun[]> {
  if (selecting) return [];
  selecting = true;
  const started: StartedRun[] = [];
  try {
    const database = options.database ?? db;
    const free = MAX_CONCURRENT_RUNS - active;
    if (free <= 0) return [];
    const versions = options.configuredKeyVersions ?? [...credentialCipher().configuredVersions];
    const due = await database.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM social_account
      WHERE "nextSyncAt" <= now() AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
        AND EXISTS (SELECT 1 FROM social_credential c WHERE c."accountId" = social_account.id AND c."expiresAt" > now() AND c."keyVersion" = ANY(${versions}::int[]))
      ORDER BY "nextSyncAt" LIMIT ${DUE_BATCH}`;
    for (const { id } of due) {
      if (active >= MAX_CONCURRENT_RUNS) break;
      let claim: Claim | null;
      try {
        claim = await claimScheduled(id, versions, database);
      } catch (error) {
        console.error(`[sync] claim failed: ${error instanceof Error ? error.name : "unknown"}`);
        continue;
      }
      if (claim === null) continue;
      active += 1;
      const run = options.execute ?? ((c: Claim) => executeRun({ ...options.runOptions, accountId: c.accountId, runId: c.runId }));
      // Its own error boundary: a run that throws (it should not) is logged by name and never reaches another account's run.
      const finished = run(claim)
        .catch((error: unknown): RunResult => {
          console.error(`[sync] run ${claim.runId} threw: ${error instanceof Error ? error.name : "unknown"}`);
          return { outcome: "failed", errorCode: "internal", warningCode: null };
        })
        .finally(() => {
          active -= 1;
        });
      started.push({ claim, finished });
    }
  } finally {
    selecting = false;
  }
  return started;
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Starts the tick (the server entry calls it). Off under `NODE_ENV=test` and with `SOCIAL_SYNC=off`. */
export function startSyncScheduler(intervalMs: number = TICK_MS): void {
  if (timer !== null || env.NODE_ENV === "test" || env.SOCIAL_SYNC === "off") return;
  const beat = () =>
    void tick().catch((error: unknown) => console.error(`[sync] tick failed: ${error instanceof Error ? error.name : "unknown"}`));
  timer = setInterval(beat, intervalMs);
  timer.unref?.();
  beat();
}
