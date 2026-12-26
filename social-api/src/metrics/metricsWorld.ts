/**
 * Fixtures for the metrics and media route tests (T11): media and snapshots dated by an OFFSET from a frozen `asOf`, so no fixture
 * depends on the process clock agreeing with the database's `now()`; the service reads only the frozen clock. Lives beside the code it
 * serves, like `thumbnails/fakeStorage.ts`; nothing in the service imports it.
 */

import { db, makeAccount, makeMedia } from "../../test-support/world";
import { setMetricsClockForTests } from "./clock";

export const ASOF = new Date("2026-12-20T12:00:00.000Z");
export const DAY = 86_400_000;
export const HOUR = 3_600_000;

/** `ASOF` shifted: `at(-2 * DAY)`. */
export const at = (offsetMs: number, from: Date = ASOF): Date => new Date(from.getTime() + offsetMs);

/** Freezes the metrics clock at `instant`; returns the restore. */
export const freezeAt = (instant: Date = ASOF): (() => void) => setMetricsClockForTests(() => instant);

let ids = 0;

export interface SeedMedia {
  /** Offset of `publishedAt` from `asOf`, in ms. */
  readonly published: number;
  readonly productType?: string;
  readonly mediaType?: string;
  readonly caption?: string | null;
  /** Offset of `storyEndedAt`. */
  readonly ended?: number;
  /** `[offset, metrics]`, any order. */
  readonly snapshots?: ReadonlyArray<readonly [number, Record<string, number>]>;
  readonly thumbnail?: { objectKey: string; type: string };
  readonly permalink?: string | null;
}

export async function seedMedia(accountId: string, spec: SeedMedia) {
  const media = await makeMedia(accountId, {
    publishedAt: at(spec.published),
    productType: spec.productType ?? "FEED",
    mediaType: spec.mediaType ?? "IMAGE",
    caption: spec.caption ?? null,
    permalink: spec.permalink ?? null,
    storyEndedAt: spec.ended === undefined ? null : at(spec.ended),
    ...(spec.thumbnail ? { thumbnailKey: spec.thumbnail.objectKey, thumbnailType: spec.thumbnail.type, thumbnailBytes: 10, thumbnailStoredAt: ASOF } : {}),
  });
  for (const [offset, metrics] of spec.snapshots ?? []) {
    await db.mediaSnapshot.create({ data: { id: `ws-${++ids}`, mediaId: media.id, takenAt: at(offset), metrics } });
  }
  return media;
}

export async function seedAccountSnapshot(accountId: string, offset: number, followersCount: number | null) {
  return db.accountSnapshot.create({ data: { id: `wa-${++ids}`, accountId, takenAt: at(offset), username: "u", followersCount, followsCount: 1, mediaCount: 1 } });
}

export { makeAccount };
