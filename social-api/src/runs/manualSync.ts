/**
 * The manual sync (specs/20261222-postforge plan § The claim; AC-4.12, AC-4.13): one claim statement decides, and a refused claim is
 * explained by reading why. The claim is T8's (`claimManual`, one statement, lease condition + the 5-minute gap + a usable
 * credential); this module owns the refusals.
 *
 * Reasons are read in the order the plan lists them, from the database's own clock (the claim compares with `now()` too):
 *   1. no usable credential            -> 409 `account_disconnected` (a disconnected account has no lease and records no run);
 *   2. a live lease                    -> 409 `sync_in_progress` naming `leaseRunId`, the id `sync.runningRunId` shows;
 *   3. a run started < 5 minutes ago   -> 429 `sync_throttled` with `Retry-After` and `nextPossibleAt`.
 * Between the failed claim and the read the world can move (a run ends, a credential arrives): when nothing refuses any more the claim
 * is tried again, a few times, and only then is the person told to wait a moment (a 429 that is true: someone else is claiming).
 */

import { configuredKeyVersions } from "../accounts/accountView";
import { RUN_SELECT, isLeaseLive, toRunView, type RunView } from "../accounts/runView";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { claimManual } from "../sync/claim";
import { MANUAL_SYNC_GAP_MS } from "../sync/manualGap";
import { startRun } from "./runStarter";

/** A 429 that tells the client when to come back, in the header (whole seconds, at least 1) and the body. */
export class ThrottledError extends ProblemError {
  readonly retryAfterSeconds: number;
  constructor(nextPossibleAt: Date, now: Date) {
    super({
      status: 429,
      code: "sync_throttled",
      detail: "A sync of this account started less than 5 minutes ago",
      extras: { nextPossibleAt: nextPossibleAt.toISOString() },
    });
    this.retryAfterSeconds = Math.max(1, Math.ceil((nextPossibleAt.getTime() - now.getTime()) / 1000));
  }
  override toResponse(instance: string): Response {
    const response = super.toResponse(instance);
    response.headers.set("Retry-After", String(this.retryAfterSeconds));
    return response;
  }
}

const accountNotFound = () => new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });

const MAX_ATTEMPTS = 3;

async function refusalOf(accountId: string, versions: readonly number[]): Promise<ProblemError | null> {
  const [row] = await db.$queryRaw<
    Array<{ found: boolean; usable: boolean; leaseRunId: string | null; leaseUntil: Date | null; newestStart: Date | null; now: Date }>
  >`
    SELECT TRUE AS found, now() AS now, a."leaseRunId", a."leaseUntil",
      EXISTS (SELECT 1 FROM social_credential c WHERE c."accountId" = a.id AND c."expiresAt" > now() AND c."keyVersion" = ANY(${versions}::int[])) AS usable,
      (SELECT max(r."startedAt") FROM sync_run r WHERE r."accountId" = a.id) AS "newestStart"
    FROM social_account a WHERE a.id = ${accountId}`;
  if (!row) return accountNotFound();
  if (!row.usable) return new ProblemError({ status: 409, code: "account_disconnected", detail: "This account is disconnected: there is no usable token to sync with" });
  if (isLeaseLive(row, row.now)) {
    return new ProblemError({ status: 409, code: "sync_in_progress", detail: "A sync of this account is already in progress", extras: { runId: row.leaseRunId } });
  }
  if (row.newestStart !== null) {
    const next = new Date(row.newestStart.getTime() + MANUAL_SYNC_GAP_MS);
    if (next.getTime() > row.now.getTime()) return new ThrottledError(next, row.now);
  }
  return null;
}

/** Claims and starts a manual run for `requestedBy`, or throws the refusal. Returns the run as it reads right after the claim. */
export async function requestManualSync(accountId: string, requestedBy: string): Promise<RunView> {
  const versions = [...configuredKeyVersions()];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const claim = await claimManual(accountId, versions, requestedBy);
    if (claim !== null) {
      startRun(claim);
      return readRun(claim.runId, accountId);
    }
    const refusal = await refusalOf(accountId, versions);
    if (refusal !== null) throw refusal;
  }
  // Every claim lost to a claim that had ended by the time we looked: ask for a moment's patience, truthfully.
  throw new ThrottledError(new Date(Date.now() + 1000), new Date());
}

async function readRun(runId: string, accountId: string): Promise<RunView> {
  const [run, lease] = await Promise.all([
    db.syncRun.findUniqueOrThrow({ where: { id: runId }, select: RUN_SELECT }),
    db.socialAccount.findUniqueOrThrow({ where: { id: accountId }, select: { leaseRunId: true, leaseUntil: true } }),
  ]);
  return toRunView(run, lease, new Date());
}
