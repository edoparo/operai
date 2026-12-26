/**
 * The state of a connect attempt (specs/20261222-postforge plan § Connect an Instagram account; AC-2.1, AC-2.7; ADR 20261222-a-third-party-
 * account-is-connected-…): 32 random bytes as 43 base64url characters, never stored but as their SHA-256 in hex. Vectors, because the hash
 * is computed and compared by this one function, so a different algorithm or encoding would still "work" and no route test would see it.
 */
import { describe, expect, it } from "bun:test";
import { ATTEMPT_RETENTION_MS, ATTEMPT_TTL_MS, STATE_LENGTH, STATE_PATTERN, hashState, newState } from "./connectState";

describe("newState (AC-2.1)", () => {
  it("is 32 random bytes as 43 base64url characters, and a new one every time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const state = newState();
      expect(state).toHaveLength(STATE_LENGTH);
      expect(state).toMatch(STATE_PATTERN);
      expect(Buffer.from(state, "base64url")).toHaveLength(32);
      seen.add(state);
    }
    expect(seen.size).toBe(200);
  });

  it("is a pattern of exactly 43 characters of the base64url alphabet, and nothing else", () => {
    expect(STATE_LENGTH).toBe(43);
    expect(STATE_PATTERN.test("a".repeat(43))).toBe(true);
    for (const bad of ["a".repeat(42), "a".repeat(44), `${"a".repeat(42)}+`, `${"a".repeat(42)}=`, `${"a".repeat(42)} `, `${"a".repeat(41)}\n`, ""]) {
      expect([bad, STATE_PATTERN.test(bad)]).toEqual([bad, false]);
    }
  });
});

describe("hashState (AC-2.7: only a hash is stored)", () => {
  it("is the SHA-256 of the state's UTF-8 bytes, as lower-case hex (known vectors)", () => {
    expect(hashState("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hashState("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    const state = newState();
    expect(hashState(state)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashState(state)).not.toContain(state);
    expect(hashState(state)).toBe(hashState(state));
  });
});

describe("the windows (AC-2.7)", () => {
  it("an attempt lives 10 minutes and an expired one is kept a day before the next start deletes it", () => {
    expect(ATTEMPT_TTL_MS).toBe(10 * 60 * 1000);
    expect(ATTEMPT_RETENTION_MS).toBe(24 * 60 * 60 * 1000);
  });
});
