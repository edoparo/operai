import { describe, expect, it } from "bun:test";
import { classifyIgError, IgError, type IgErrorKind, type IgFailure } from "./errors";

const vectors: ReadonlyArray<readonly [string, IgFailure, IgErrorKind]> = [
  // token_invalid: 190 with any subcode, or HTTP 401
  ["190 over HTTP 400", { status: 400, code: 190 }, "token_invalid"],
  ["190 with the expired-session subcode", { status: 400, code: 190, subcode: 463 }, "token_invalid"],
  ["190 with another subcode", { status: 400, code: 190, subcode: 460 }, "token_invalid"],
  ["190 beats a 5xx status", { status: 500, code: 190 }, "token_invalid"],
  ["HTTP 401 with no code", { status: 401 }, "token_invalid"],
  ["HTTP 401 with an unrelated code", { status: 401, code: 100 }, "token_invalid"],
  // rate_limited
  ["code 4", { status: 400, code: 4 }, "rate_limited"],
  ["code 17", { status: 400, code: 17 }, "rate_limited"],
  ["code 32", { status: 400, code: 32 }, "rate_limited"],
  ["code 613", { status: 400, code: 613 }, "rate_limited"],
  ["code 80002", { status: 400, code: 80002 }, "rate_limited"],
  ["code 4 over HTTP 200", { status: 200, code: 4 }, "rate_limited"],
  ["HTTP 429 with no code", { status: 429 }, "rate_limited"],
  ["a rate-limit code beats a 5xx status", { status: 503, code: 17 }, "rate_limited"],
  // instagram_unavailable
  ["HTTP 500", { status: 500 }, "instagram_unavailable"],
  ["HTTP 502", { status: 502 }, "instagram_unavailable"],
  ["HTTP 503", { status: 503 }, "instagram_unavailable"],
  ["HTTP 599", { status: 599 }, "instagram_unavailable"],
  ["a 5xx with code 100 is still the server's failure", { status: 500, code: 100 }, "instagram_unavailable"],
  ["a timeout", { transport: "timeout" }, "instagram_unavailable"],
  ["a network failure", { transport: "network" }, "instagram_unavailable"],
  ["an answer that is not JSON", { transport: "malformed" }, "instagram_unavailable"],
  ["an answer over the cap", { transport: "too_large" }, "instagram_unavailable"],
  // invalid_parameter
  ["code 100", { status: 400, code: 100 }, "invalid_parameter"],
  ["code 100 with a subcode (an object that does not exist)", { status: 400, code: 100, subcode: 33 }, "invalid_parameter"],
  // not_enough_viewers
  ["code 10", { status: 400, code: 10 }, "not_enough_viewers"],
  ["code 10 whose message says viewers", { status: 400, code: 10, message: "(#10) Not enough viewers for the media to show insights" }, "not_enough_viewers"],
  // client_error
  ["code 10 whose message is a permission refusal, not a viewers one", { status: 400, code: 10, message: "(#10) Application does not have permission for this action" }, "client_error"],
  ["HTTP 400 with no code", { status: 400 }, "client_error"],
  ["HTTP 403", { status: 403 }, "client_error"],
  ["HTTP 404", { status: 404 }, "client_error"],
  ["an unknown code on HTTP 400", { status: 400, code: 2207 }, "client_error"],
  ["an error body on HTTP 200 with an unknown code", { status: 200, code: 1 }, "client_error"],
];

describe("classifyIgError (AC-2.11, AC-2.12: what a failure means for the token and the run)", () => {
  for (const [name, failure, kind] of vectors) {
    it(`${name} → ${kind}`, () => {
      expect(classifyIgError(failure)).toBe(kind);
    });
  }
});

describe("IgError", () => {
  it("carries a closed message, never one read from a failure", () => {
    const error = new IgError({ kind: "token_invalid", status: 400, code: 190, subcode: 463, detail: "Error validating access token" });
    expect(error.message).toBe("instagram call failed: token_invalid");
    expect(error.kind).toBe("token_invalid");
    expect(error.status).toBe(400);
    expect(error.code).toBe(190);
    expect(error.subcode).toBe(463);
    expect(error.detail).toBe("Error validating access token");
    expect(error.name).toBe("IgError");
    expect(error instanceof Error).toBe(true);
  });

  it("omits what it was not given", () => {
    const error = new IgError({ kind: "instagram_unavailable" });
    expect(error.status).toBeUndefined();
    expect(error.code).toBeUndefined();
    expect(error.detail).toBeUndefined();
  });
});
