import { describe, expect, it } from "bun:test";
import { tokenState, EXPIRING_WITHIN_MS, type TokenStateInput } from "./tokenState";

const NOW = new Date("2026-12-23T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);
const input = (overrides: Partial<TokenStateInput> = {}): TokenStateInput => ({
  now: NOW,
  credential: { keyVersion: 1, expiresAt: at(30 * DAY) },
  disconnectCode: null,
  configuredKeyVersions: new Set([1]),
  ...overrides,
});

describe("tokenState (AC-2.10, AC-3.5): derived on read, never stored", () => {
  it("connected: a credential under a configured key, expiring after more than 7 days", () => {
    expect(tokenState(input())).toEqual({ state: "connected", reason: null });
    expect(tokenState(input({ credential: { keyVersion: 1, expiresAt: at(7 * DAY + 1) } }))).toEqual({ state: "connected", reason: null });
  });

  it("expiring at exactly 7 days, and up to the last millisecond before the expiry", () => {
    expect(EXPIRING_WITHIN_MS).toBe(7 * DAY);
    expect(tokenState(input({ credential: { keyVersion: 1, expiresAt: at(7 * DAY) } }))).toEqual({ state: "expiring", reason: null });
    expect(tokenState(input({ credential: { keyVersion: 1, expiresAt: at(1) } }))).toEqual({ state: "expiring", reason: null });
  });

  it("disconnected `token_expired` at the expiry instant and after it", () => {
    expect(tokenState(input({ credential: { keyVersion: 1, expiresAt: at(0) } }))).toEqual({ state: "disconnected", reason: "token_expired" });
    expect(tokenState(input({ credential: { keyVersion: 1, expiresAt: at(-DAY) } }))).toEqual({ state: "disconnected", reason: "token_expired" });
  });

  it("disconnected `key_unavailable` when the credential's key version is not configured, with no exception", () => {
    const state = () => tokenState(input({ credential: { keyVersion: 1, expiresAt: at(30 * DAY) }, configuredKeyVersions: new Set([2]) }));
    expect(state).not.toThrow();
    expect(state()).toEqual({ state: "disconnected", reason: "key_unavailable" });
  });

  it("key_unavailable wins over token_expired: a credential that cannot be read cannot be judged", () => {
    expect(
      tokenState(input({ credential: { keyVersion: 1, expiresAt: at(-DAY) }, configuredKeyVersions: new Set([2]) })),
    ).toEqual({ state: "disconnected", reason: "key_unavailable" });
  });

  it("no credential: `not_connected` by default, else the disconnect code", () => {
    expect(tokenState(input({ credential: null }))).toEqual({ state: "disconnected", reason: "not_connected" });
    expect(tokenState(input({ credential: null, disconnectCode: "token_invalid" }))).toEqual({ state: "disconnected", reason: "token_invalid" });
    expect(tokenState(input({ credential: null, disconnectCode: "disconnected_by_user" }))).toEqual({
      state: "disconnected",
      reason: "disconnected_by_user",
    });
  });

  it("an unknown disconnect code reads as `not_connected`, never as a reason the contract does not have", () => {
    expect(tokenState(input({ credential: null, disconnectCode: "something_else" }))).toEqual({ state: "disconnected", reason: "not_connected" });
  });

  it("a credential present beats a stale disconnect code (a reconnect clears it, but the read must not depend on that)", () => {
    expect(tokenState(input({ disconnectCode: "token_invalid" }))).toEqual({ state: "connected", reason: null });
  });

  it("covers all five reasons", () => {
    const reasons = new Set([
      tokenState(input({ credential: null })).reason,
      tokenState(input({ credential: null, disconnectCode: "token_invalid" })).reason,
      tokenState(input({ credential: { keyVersion: 1, expiresAt: at(-1) } })).reason,
      tokenState(input({ configuredKeyVersions: new Set([9]) })).reason,
      tokenState(input({ credential: null, disconnectCode: "disconnected_by_user" })).reason,
    ]);
    expect([...reasons].sort()).toEqual(["disconnected_by_user", "key_unavailable", "not_connected", "token_expired", "token_invalid"]);
  });
});
