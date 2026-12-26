/**
 * Starts a claimed manual run in the background (specs/20261222-postforge T9; AC-4.12). The request that claimed the account answers
 * 202 at once and never waits for Instagram: the run goes on under its own deadline (`executeRun`), and the person polls
 * `GET /v1/runs/{id}` (AC-7.10).
 *
 * A seam, not a feature: tests replace the starter (`setRunStarter`) so a route test neither calls Instagram nor leaves a run racing
 * the next test's reset. The default is the real runner, with its own error boundary: a run that throws (it should not) is ended
 * `failed` `internal` through the one unfenced write, so the lease it holds is never left to lapse for 30 minutes.
 */

import { finishRun, executeRun } from "../sync/run";
import type { Claim } from "../sync/claim";

export type RunStarter = (claim: Claim) => void;

const startReal: RunStarter = (claim) => {
  void executeRun({ accountId: claim.accountId, runId: claim.runId }).catch(async (error: unknown) => {
    console.error(`[sync] manual run ${claim.runId} threw: ${error instanceof Error ? error.name : "unknown"}`);
    await finishRun({
      accountId: claim.accountId,
      runId: claim.runId,
      outcome: "failed",
      errorCode: "internal",
      warningCode: null,
      errorMessage: "internal error",
      stats: { mediaSeen: 0, storiesSeen: 0, snapshotsWritten: 0, mediaSkipped: 0, thumbnailsStored: 0 },
    });
  });
};

let starter: RunStarter = startReal;

export const startRun: RunStarter = (claim) => starter(claim);

/** Replaces the starter; returns a function that puts the real one back. */
export function setRunStarter(replacement: RunStarter): () => void {
  starter = replacement;
  return () => {
    starter = startReal;
  };
}
