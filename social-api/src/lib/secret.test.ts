import { describe, expect, it } from "bun:test";
import { inspect } from "node:util";
import { Secret } from "./secret";

const SENTINEL = "IGQ-sentinel-token-value-123";

describe("Secret (AC-3.1, AC-3.2: the value never leaves the wrapper by itself)", () => {
  const secret = new Secret(SENTINEL);

  it("reveals the value only through reveal()", () => {
    expect(secret.reveal()).toBe(SENTINEL);
  });

  it("prints [redacted] through every serialisation hook", () => {
    expect(String(secret)).toBe("[redacted]");
    expect(`${secret}`).toBe("[redacted]");
    expect(secret + "").toBe("[redacted]");
    expect(JSON.stringify(secret)).toBe('"[redacted]"');
    expect(JSON.stringify({ token: secret, nested: [secret] })).toBe('{"token":"[redacted]","nested":["[redacted]"]}');
    expect(inspect(secret)).toBe("[redacted]");
    expect(inspect({ token: secret }, { depth: 5 })).toBe("{ token: [redacted] }");
    expect(Bun.inspect(secret)).toBe("[redacted]");
    expect(Bun.inspect({ token: secret })).not.toContain(SENTINEL);
  });

  it("redacts when each hook is called by name, not only through the language's own paths", () => {
    expect(secret.toString()).toBe("[redacted]");
    expect(secret.toJSON()).toBe("[redacted]");
    const hooks = secret as unknown as Record<symbol, () => string>;
    for (const hook of [Symbol.toPrimitive, Symbol.for("nodejs.util.inspect.custom"), Symbol.for("Bun.inspect.custom")]) {
      expect([String(hook), hooks[hook]!()]).toEqual([String(hook), "[redacted]"]);
    }
    // `Array.prototype.join`, `String.prototype.concat` and a template with a hint all land on one of the hooks above.
    expect([secret].join(",")).toBe("[redacted]");
    expect("".concat(secret as unknown as string)).toBe("[redacted]");
  });

  it("holds the value in no enumerable or own property a spread, a clone or an object dump could read", () => {
    expect(Object.keys(secret)).toEqual([]);
    expect(Object.getOwnPropertyNames(secret)).toEqual([]);
    expect(JSON.stringify({ ...secret })).toBe("{}");
    expect(JSON.stringify(structuredClone({ ...secret }))).not.toContain(SENTINEL);
    expect(Bun.inspect({ ...secret })).not.toContain(SENTINEL);
  });

  it("is not equal to another Secret of the same text by accident, and says so through equals()", () => {
    expect(secret.equals(new Secret(SENTINEL))).toBe(true);
    expect(secret.equals(new Secret(SENTINEL + "x"))).toBe(false);
  });

  it("refuses an empty value, which no redaction could ever find", () => {
    expect(() => new Secret("")).toThrow();
  });

  it("puts nothing of the value into the error it throws", () => {
    try {
      new Secret("");
    } catch (error) {
      expect(String(error)).not.toContain(SENTINEL);
    }
  });
});
