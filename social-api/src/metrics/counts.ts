/**
 * Reading what a snapshot's `metrics` JSON holds. The column is written by the sync run and by the prototype import, and read here as
 * data of unknown shape: a member that is not a finite number is not a measurement and reads as ABSENT (a dash on the page, AC-5.1),
 * never as 0.
 */

/** The numeric members of a stored `metrics` value; anything else is dropped. Never throws, whatever the column holds. */
export function numericMetrics(stored: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return out;
  for (const [name, value] of Object.entries(stored)) {
    // `__proto__` would set the prototype of `out` instead of a member.
    if (name === "__proto__") continue;
    if (typeof value === "number" && Number.isFinite(value)) out[name] = value;
  }
  return out;
}

export const has = (metrics: Readonly<Record<string, number>>, name: string): boolean => Object.hasOwn(metrics, name);

/** A figure the rate and diagnosis arithmetic can use exactly: a non-negative safe integer. Anything else is treated as absent there. */
export const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** The figure of `name` as a count, or `null` when absent or not a count. */
export function countOf(metrics: Readonly<Record<string, number>>, name: string): number | null {
  if (!has(metrics, name)) return null;
  const value = metrics[name];
  return isCount(value) ? value : null;
}
