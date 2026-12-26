/**
 * `RunView` and the derivation of a run's outcome (specs/20261222-postforge plan § The sync runner "Running and interrupted", § API
 * contracts; AC-4.6, AC-4.10, R-B2). The database holds only `ok` or `failed` for an ended run; `running` and `interrupted` are
 * derived on read from the ACCOUNT'S LIVE LEASE, never from open run rows, so at any read at most one run of an account is `running`
 * (the lease is one column pair) and nothing sweeps a dead run. The two fields a run keeps for operators, `errorMessage` and
 * `requestedBy`, are not in the select and so can never be in the view.
 */

import { z } from "@hono/zod-openapi";
import type { Prisma } from "../lib/generated/prisma/client";
import { MANUAL_SYNC_GAP_MS } from "../sync/manualGap";

export type RunOutcome = "running" | "ok" | "failed" | "interrupted";


export interface LeaseState {
  readonly leaseRunId: string | null;
  readonly leaseUntil: Date | null;
}

export const isLeaseLive = (lease: LeaseState, now: Date): boolean => lease.leaseRunId !== null && lease.leaseUntil !== null && lease.leaseUntil.getTime() > now.getTime();

/** The account's `sync.runningRunId`: the lease's run while the lease is live, else null. Never an open run row. */
export const runningRunId = (lease: LeaseState, now: Date): string | null => (isLeaseLive(lease, now) ? lease.leaseRunId : null);

/**
 * An ended run reads its outcome; an open one reads `running` exactly while it holds the account's live lease, and `interrupted`
 * otherwise (no lease, another run's lease, a lapsed one: a run whose lease a disconnect cleared included).
 */
export function runOutcome(run: { readonly id: string; readonly endedAt: Date | null; readonly outcome: string | null }, lease: LeaseState, now: Date): RunOutcome {
  if (run.endedAt !== null && (run.outcome === "ok" || run.outcome === "failed")) return run.outcome;
  return lease.leaseRunId === run.id && isLeaseLive(lease, now) ? "running" : "interrupted";
}

export const RunViewSchema = z
  .object({
    id: z.string(),
    accountId: z.string(),
    trigger: z.enum(["scheduled", "manual", "import"]),
    startedAt: z.string(),
    endedAt: z.string().nullable(),
    outcome: z.enum(["running", "ok", "failed", "interrupted"]),
    mediaSeen: z.number().int().nullable(),
    storiesSeen: z.number().int().nullable(),
    snapshotsWritten: z.number().int().nullable(),
    mediaSkipped: z.number().int().nullable(),
    thumbnailsStored: z.number().int().nullable(),
    warningCode: z.literal("stories_unavailable").nullable(),
    errorCode: z.string().nullable().openapi({ description: "token_invalid, refresh_failed, credential_replaced, rate_limited, instagram_unavailable, run_timeout, account_disconnected, lease_lost, internal or imported_failure." }),
  })
  .openapi("RunView");

export type RunView = z.infer<typeof RunViewSchema>;

/** The columns a `RunView` is made of: no `errorMessage`, no `requestedBy`. */
export const RUN_SELECT = {
  id: true,
  accountId: true,
  trigger: true,
  startedAt: true,
  endedAt: true,
  outcome: true,
  mediaSeen: true,
  storiesSeen: true,
  snapshotsWritten: true,
  mediaSkipped: true,
  thumbnailsStored: true,
  warningCode: true,
  errorCode: true,
} satisfies Prisma.SyncRunSelect;

export type RunRow = Prisma.SyncRunGetPayload<{ select: typeof RUN_SELECT }>;

export function toRunView(run: RunRow, lease: LeaseState, now: Date): RunView {
  return {
    id: run.id,
    accountId: run.accountId,
    trigger: run.trigger as RunView["trigger"],
    startedAt: run.startedAt.toISOString(),
    endedAt: run.endedAt?.toISOString() ?? null,
    outcome: runOutcome(run, lease, now),
    mediaSeen: run.mediaSeen,
    storiesSeen: run.storiesSeen,
    snapshotsWritten: run.snapshotsWritten,
    mediaSkipped: run.mediaSkipped,
    thumbnailsStored: run.thumbnailsStored,
    warningCode: run.warningCode as RunView["warningCode"],
    errorCode: run.errorCode,
  };
}

/** `sync.nextManualAt`: when the newest run's 5-minute gap ends, while it has not; else null. */
export function nextManualAt(newestRunStartedAt: Date | null, now: Date): string | null {
  if (newestRunStartedAt === null) return null;
  const at = newestRunStartedAt.getTime() + MANUAL_SYNC_GAP_MS;
  return at > now.getTime() ? new Date(at).toISOString() : null;
}
