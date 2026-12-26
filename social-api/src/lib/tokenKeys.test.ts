import { describe, expect, it } from "bun:test";
import { parseTokenKeys } from "./tokenKeys";

const material = (fill: number) => Buffer.alloc(32, fill).toString("base64");

describe("parseTokenKeys (AC-3.6, AC-3.5)", () => {
  it("reads one entry and a list, the highest version current", () => {
    const one = parseTokenKeys(`1:${material(1)}`);
    expect(one.ok && one.currentVersion).toBe(1);
    const two = parseTokenKeys(`2:${material(2)}, 1:${material(1)}`);
    expect(two.ok).toBe(true);
    if (two.ok) {
      expect(two.currentVersion).toBe(2);
      expect(two.keys.map((entry) => entry.version).sort()).toEqual([1, 2]);
      expect(two.keys.every((entry) => entry["key"].length === 32)).toBe(true);
    }
  });

  const BAD: Array<[string, string]> = [
    ["empty", ""],
    ["no colon", material(1)],
    ["a version of zero", `0:${material(1)}`],
    ["a non-canonical version", `01:${material(1)}`],
    ["a negative version", `-1:${material(1)}`],
    ["a version too large for the column", `99999999999:${material(1)}`],
    ["a duplicate version", `1:${material(1)},1:${material(2)}`],
    ["31 bytes", `1:${Buffer.alloc(31, 1).toString("base64")}`],
    ["33 bytes", `1:${Buffer.alloc(33, 1).toString("base64")}`],
    ["bad base64", `1:${"!".repeat(43)}=`],
    ["the base64url alphabet", `1:${"-".repeat(43)}=`],
    ["a trailing comma", `1:${material(1)},`],
    // 43 symbols carry 258 bits for 256: the last symbol's two spare bits must be zero, or two texts would name one key.
    ["non-canonical padding bits", `1:${"A".repeat(42)}B=`],
    ["a longer text of the same alphabet", `1:${"A".repeat(60)}=`],
  ];
  for (const [what, text] of BAD) {
    it(`refuses ${what}, with a reason that holds no part of the value`, () => {
      const result = parseTokenKeys(text);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        const value = text.split(":").pop()!.replace(/,.*/, "");
        if (value.length > 8) expect(result.reason).not.toContain(value.slice(0, 8));
      }
    });
  }
});
