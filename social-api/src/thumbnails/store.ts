/**
 * Step 6 of a run (specs/20261222-postforge plan § The sync runner, § Thumbnails; AC-6.1, AC-6.2, AC-6.3): for the media this run listed
 * and that have no stored thumbnail, copy each one's picture from the CDN into social-api's own bucket and record the outcome on the media.
 *
 *  - Only a media WITHOUT a stored copy is tried, whatever happened before: a failed or never-made copy is retried by every run that lists
 *    the media, a stored one is never fetched again (a changed source image is not re-copied).
 *  - At most `MAX_FETCHES_PER_RUN` CDN requests per run. The media tried first are those never tried, then those tried longest ago, so a
 *    media whose picture never copies cannot starve the others. An address that is refused before any request costs nothing.
 *  - A failure is a code on the media row (`thumbnailLastError`, `thumbnailLastAttemptAt`) and NEVER fails the run (AC-6.2). The only ways
 *    out are the run's own: its deadline (`run_timeout`) and a lost lease (`lease_lost`), which stop it like any other step.
 *  - The bucket write is outside any database transaction and outside the fence (no HTTP call is made inside a transaction); the row that
 *    records it is a fenced compare-and-set on "no copy yet", and an object the row did not take is deleted again, so a lost race or a lost
 *    lease leaves no object nobody points at.
 */

import { randomUUID } from "node:crypto";
import { db } from "../lib/db";
import { thumbnailKeyOf, type Storage } from "../lib/storage";
import { assertLease, withFence } from "../sync/fence";
import { RunFailure } from "../sync/runErrors";
import { allowedThumbnailUrl, fakeOriginOfEnv, fetchThumbnail, thumbnailSourceOf, type CopyErrorCode } from "./copy";

/** The most CDN requests one run makes (ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…). */
export const MAX_FETCHES_PER_RUN = 30;

export interface ListedMedia {
  readonly id: string;
  readonly mediaType: string;
  readonly thumbnailUrl: string | null;
  readonly mediaUrl: string | null;
}

export interface CopyContext {
  readonly accountId: string;
  readonly runId: string;
  readonly signal: AbortSignal;
  readonly now: () => Date;
  readonly storage: Storage;
  /** Tests only. */
  readonly fetch?: typeof fetch;
  readonly fakeOrigin?: string | null;
  readonly maxFetches?: number;
  /** Called once per thumbnail stored, so a run that fails later still counts the ones it stored. */
  readonly onStored?: () => void;
}

/** Returns how many thumbnails this run stored. */
export async function copyMissingThumbnails(ctx: CopyContext, listed: readonly ListedMedia[]): Promise<number> {
  const byPlatformId = new Map(listed.map((item) => [item.id, item]));
  if (byPlatformId.size === 0) return 0;
  const rows = await db.media.findMany({
    where: { accountId: ctx.accountId, platformMediaId: { in: [...byPlatformId.keys()] }, thumbnailKey: null },
    select: { id: true, platformMediaId: true, thumbnailLastAttemptAt: true, publishedAt: true },
  });
  // Never tried first, then the longest ago; newest first among equals; the id last so the order is total.
  const triedAt = (row: (typeof rows)[number]) => row.thumbnailLastAttemptAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  rows.sort((a, b) => {
    if (triedAt(a) !== triedAt(b)) return triedAt(a) < triedAt(b) ? -1 : 1;
    return b.publishedAt.getTime() - a.publishedAt.getTime() || (a.id < b.id ? -1 : 1);
  });

  const fakeOrigin = ctx.fakeOrigin === undefined ? fakeOriginOfEnv() : ctx.fakeOrigin;
  const maxFetches = ctx.maxFetches ?? MAX_FETCHES_PER_RUN;
  let fetches = 0;
  let stored = 0;

  for (const row of rows) {
    // The deadline, and the lease, are the run's: no further request once either is gone.
    if (ctx.signal.aborted) throw new RunFailure("run_timeout");
    const item = byPlatformId.get(row.platformMediaId)!;

    const source = thumbnailSourceOf(item);
    if (source === null) {
      await recordFailure(ctx, row.id, "no_source");
      continue;
    }
    if (allowedThumbnailUrl(source, fakeOrigin) === null) {
      await recordFailure(ctx, row.id, "host_not_allowed"); // refused before any request: it costs no fetch
      continue;
    }
    if (fetches >= maxFetches) break;
    await assertLease(ctx.accountId, ctx.runId);

    fetches += 1;
    const copy = await fetchThumbnail(source, { fakeOrigin, signal: ctx.signal, ...(ctx.fetch ? { fetch: ctx.fetch } : {}) });
    if (!copy.ok) {
      // A request cut short by the run's deadline is the deadline's failure, not the picture's.
      if (ctx.signal.aborted) throw new RunFailure("run_timeout");
      await recordFailure(ctx, row.id, copy.code);
      continue;
    }

    const key = thumbnailKeyOf(row.id, randomUUID());
    try {
      await ctx.storage.putObject(key, copy.bytes, copy.contentType);
    } catch {
      await recordFailure(ctx, row.id, "storage_failed");
      continue;
    }

    let recorded = false;
    try {
      recorded = await withFence(ctx.accountId, ctx.runId, async (tx) => {
        // A compare-and-set on "no copy yet": a second writer, or a copy stored meanwhile, leaves this object unreferenced.
        const swapped = await tx.media.updateMany({
          where: { id: row.id, thumbnailKey: null },
          data: { thumbnailKey: key, thumbnailType: copy.contentType, thumbnailBytes: copy.bytes.byteLength, thumbnailStoredAt: ctx.now(), thumbnailLastError: null, thumbnailLastAttemptAt: ctx.now() },
        });
        return swapped.count === 1;
      });
    } finally {
      if (!recorded) await ctx.storage.deleteObject(key).catch(() => undefined);
    }
    if (recorded) {
      stored += 1;
      ctx.onStored?.();
    }
  }
  return stored;
}

/** One fenced write of the refusal on the media, only while it still has no copy. */
async function recordFailure(ctx: CopyContext, mediaId: string, code: CopyErrorCode): Promise<void> {
  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    await tx.media.updateMany({ where: { id: mediaId, thumbnailKey: null }, data: { thumbnailLastError: code, thumbnailLastAttemptAt: ctx.now() } });
  });
}
