/**
 * Optimistic concurrency of the brand and account writes (specs/20261222-postforge plan § Versions, § API contracts; AC-1.2, AC-1.5,
 * ADR 20260807-optimistic-concurrency-version-if-match-cas-amends-0004): a write names the version it edited in `If-Match: "<n>"`,
 * the record's own `version` is bumped only by a person's write, and the write is a compare-and-set on it, so two administrators who
 * loaded the same version cannot both save. Same shape as projects-api's `src/lib/http.ts`.
 */

import { ProblemError } from "../lib/problem";

/** What the helper needs of a request: its headers (a Hono `Context` fits). */
export interface HeaderSource {
  readonly req: { header(name: string): string | undefined };
}

/**
 * The version the caller's `If-Match` names. Absent, a list, a weak tag or anything but a quoted integer is a 428: the caller must
 * say which version it edited.
 */
export function requireIfMatch(c: HeaderSource): number {
  const header = c.req.header("If-Match")?.trim();
  const match = header ? /^"(\d{1,9})"$/.exec(header) : null;
  if (!match) {
    throw new ProblemError({
      status: 428,
      code: "precondition_required",
      detail: 'This write needs an If-Match header carrying the version you edited, e.g. If-Match: "3"',
    });
  }
  return Number(match[1]);
}

/** 409 `version_conflict` carrying the version now stored, so the UI can reload and say so. */
export const versionConflict = (currentVersion: number): ProblemError =>
  new ProblemError({
    status: 409,
    code: "version_conflict",
    detail: "The record was changed by someone else since you loaded it. Reload and try again.",
    extras: { currentVersion },
  });
