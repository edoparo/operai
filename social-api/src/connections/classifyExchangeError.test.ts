import { describe, expect, it } from "bun:test";
import { IgError, type IgErrorKind } from "../instagram/errors";
import { classifyExchangeError } from "./classifyExchangeError";

const vectors: Array<[IgErrorKind, string | undefined, "instagram_refused" | "instagram_exchange_failed"]> = [
  ["client_error", "Insufficient Developer Role: the Instagram account is not a tester of this app", "instagram_refused"],
  ["client_error", "Invalid user: the app is in development mode and this user is not a tester", "instagram_refused"],
  ["client_error", "Insufficient developer role", "instagram_refused"],
  ["invalid_parameter", "(#100) This user is not a tester", "instagram_refused"],
  ["client_error", "Invalid authorization code", "instagram_exchange_failed"],
  ["client_error", "Error validating verification code. Please make sure your redirect_uri is identical", "instagram_exchange_failed"],
  ["client_error", "This authorization code has been used", "instagram_exchange_failed"],
  ["client_error", undefined, "instagram_exchange_failed"],
  // Never "refused" for a failure that is Instagram's or the network's, whatever its words say.
  ["instagram_unavailable", "Insufficient Developer Role", "instagram_exchange_failed"],
  ["rate_limited", "tester", "instagram_exchange_failed"],
  ["token_invalid", "tester", "instagram_exchange_failed"],
];

describe("classifyExchangeError (AC-2.6, AC-2.8)", () => {
  for (const [kind, detail, expected] of vectors) {
    it(`${kind} ${JSON.stringify(detail)} -> ${expected}`, () => {
      expect(classifyExchangeError(new IgError({ kind, ...(detail === undefined ? {} : { detail }) }))).toBe(expected);
    });
  }
});
