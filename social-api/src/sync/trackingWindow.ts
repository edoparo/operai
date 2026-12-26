/**
 * The tracking window (specs/20261222-postforge plan § The sync runner, R-D18): how far back a run lists, measures and copies. One pure
 * function, called by the Instagram client's listing (its stop) and by the metrics diagnosis (at `asOf`), so "a run would still read
 * this media" and "the page does not call it `outside_tracking_window`" cannot disagree.
 *
 * It is NOT the Metrics page's period: a longer period chosen on the page never widens what a run lists, measures or copies (AC-5.3).
 */

export const TRACKING_DAYS = 60;
export const TRACKING_WINDOW_MS = TRACKING_DAYS * 24 * 60 * 60 * 1000;

/** `publishedAt > at − TRACKING_DAYS × 24 h`, strictly: a media published exactly 60 days before `at` is out. An invalid date is out. */
export function inTrackingWindow(publishedAt: Date, at: Date): boolean {
  const published = publishedAt.getTime();
  const now = at.getTime();
  if (!Number.isFinite(published) || !Number.isFinite(now)) return false;
  return published > now - TRACKING_WINDOW_MS;
}
