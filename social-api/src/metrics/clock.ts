/**
 * The one clock of the Metrics page (specs/20261222-postforge plan § Metrics page figures): every window of one answer ("last 7 days",
 * "less than 48 hours", the period, the tracking window) is judged at the single instant read here at the start of the request, which the
 * answer states as `asOf`. Never the browser's clock, never a second read inside the same answer.
 *
 * A test replaces it to freeze time; nothing else in the service does.
 */

let clock: () => Date = () => new Date();

export const metricsNow = (): Date => clock();

/** Returns a function that puts the previous clock back. */
export function setMetricsClockForTests(next: () => Date): () => void {
  const previous = clock;
  clock = next;
  return () => {
    clock = previous;
  };
}
