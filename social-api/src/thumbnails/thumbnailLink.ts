/**
 * The short-lived link to a stored thumbnail (AC-6.5): a presigned GET of 15 minutes whose response type is pinned to the type the copy
 * verified (`thumbnailType`, never the object's own claim) and whose disposition is `inline`. The one place a link is made: the thumbnail
 * route, and the metrics and media answers that carry `thumbnail: { url, expiresAt }` (T11), so they cannot disagree.
 */

import type { Storage } from "../lib/storage";

export interface ThumbnailLink {
  readonly url: string;
  /** ISO 8601. */
  readonly expiresAt: string;
}

export interface StoredThumbnail {
  readonly thumbnailKey: string | null;
  readonly thumbnailType: string | null;
}

/** `null` when the media has no stored copy (the page shows the placeholder). Throws what the storage throws; the caller decides. */
export async function thumbnailLink(storage: Storage, row: StoredThumbnail): Promise<ThumbnailLink | null> {
  if (row.thumbnailKey === null || row.thumbnailType === null) return null;
  const { url, expiresAt } = await storage.mintPresignedGet(row.thumbnailKey, row.thumbnailType);
  return { url, expiresAt: expiresAt.toISOString() };
}
