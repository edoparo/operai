/**
 * What a media's row says about how far to trust its figures (AC-5.2, AC-5.4, AC-5.5), and the small pure facts a row and a detail both
 * carry. Computed at `asOf` once; the browser reads them and judges nothing.
 */

import { measuredProductType } from "../instagram/constants";
import { isEndedUnread, type MediaFact } from "./diagnosis";

export const MAY_STILL_CHANGE_HOURS = 48;

export type TypeGroup = "reel" | "post" | "story";

/** FEED, carousels included, and any product type this build does not know are `post`. */
export function typeGroupOf(productType: string): TypeGroup {
  const measured = measuredProductType(productType);
  return measured === "REELS" ? "reel" : measured === "STORY" ? "story" : "post";
}

export interface RowNotes {
  readonly mayStillChange: boolean;
  readonly carousel: boolean;
  readonly story: null | { readonly state: "live" | "ended"; readonly final: boolean; readonly endedUnread: boolean };
}

/**
 * `mayStillChange`: published less than 48 hours before `asOf` (AC-5.2). `story.final`: the story has ended and has a last snapshot to
 * mark; `endedUnread`: it ended with none (so the two never both hold). A story with a snapshot that has not ended is live.
 */
export function rowNotes(fact: MediaFact, mediaType: string, asOf: Date): RowNotes {
  const story =
    fact.productType === "STORY"
      ? { state: fact.storyEndedAt === null ? ("live" as const) : ("ended" as const), final: fact.storyEndedAt !== null && fact.latest !== null, endedUnread: isEndedUnread(fact) }
      : null;
  return {
    mayStillChange: fact.publishedAt.getTime() > asOf.getTime() - MAY_STILL_CHANGE_HOURS * 3_600_000,
    carousel: mediaType === "CAROUSEL_ALBUM",
    story,
  };
}

/** The first line of a caption that has any text, trimmed; `null` for no caption or a blank one. */
export function captionFirstLine(caption: string | null): string | null {
  if (caption === null) return null;
  for (const line of caption.split(/\r\n|\r|\n/)) {
    const trimmed = line.trim();
    if (trimmed !== "") return trimmed;
  }
  return null;
}

const INSTAGRAM_PERMALINK = "https://www.instagram.com/";

/**
 * A permalink is shown only when it is an `https://www.instagram.com/` address (the database refuses any other; this is the second
 * check, so a row written some other way cannot put a `javascript:` link in front of a person).
 */
export const safePermalink = (permalink: string | null): string | null => (permalink !== null && permalink.startsWith(INSTAGRAM_PERMALINK) ? permalink : null);
