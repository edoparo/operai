/**
 * The authorization state of a connect attempt (ADR 20261222-a-third-party-account-is-connected-…): 32 random bytes, base64url (43
 * characters); only its SHA-256 is stored, so a copy of the table cannot complete anyone's flow.
 */

import { createHash, randomBytes } from "node:crypto";

export const STATE_LENGTH = 43;
export const STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** An attempt lives 10 minutes (P6, AC-2.7). */
export const ATTEMPT_TTL_MS = 10 * 60 * 1000;
/** Attempts that expired more than a day ago are deleted by the next start (a write inside a request, not a sweep). */
export const ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1000;

export const newState = (): string => randomBytes(32).toString("base64url");

export const hashState = (state: string): string => createHash("sha256").update(state, "utf8").digest("hex");
