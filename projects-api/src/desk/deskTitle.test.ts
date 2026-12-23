/**
 * The title rule (specs/20261221-service-desk-portal T29; AC-10.3, AC-10.4; plan § The title rule). One function for the
 * deployment's default and a desk's own title.
 */
import { describe, expect, it } from "bun:test";
import { BUILT_IN_TITLE, TITLE_MAX, parseDeskTitle } from "./deskTitle";

const accepted = (title: string | null) => ({ ok: true as const, title });
const character = { ok: false as const, reason: "character" as const };
const tooLong = { ok: false as const, reason: "too_long" as const };

describe("the constants", () => {
  it("the built-in title is spelled as the spec spells it (AC-10.1), and 60 is the limit (AC-10.4)", () => {
    expect(BUILT_IN_TITLE).toBe("Service desk WellD");
    expect(TITLE_MAX).toBe(60);
  });
});

describe("outer spaces and none (AC-10.3)", () => {
  it("removes the spaces at the start and end, keeping inner spaces, case and accents", () => {
    expect(parseDeskTitle("  Aiuto  Città  SA  ")).toEqual(accepted("Aiuto  Città  SA"));
  });

  it.each(["", " ", "     ", " \u00a0\u3000 "])("is none for %j", (raw) => {
    expect(parseDeskTitle(raw)).toEqual(accepted(null));
  });

  it("removes the spaces before it counts: 60 characters between spaces are accepted", () => {
    const sixty = "a".repeat(60);
    expect(parseDeskTitle(`   ${sixty}   `)).toEqual(accepted(sixty));
  });
});

describe("the count (AC-10.4)", () => {
  it("accepts 60 and refuses 61, never cutting", () => {
    expect(parseDeskTitle("a".repeat(60))).toEqual(accepted("a".repeat(60)));
    expect(parseDeskTitle("a".repeat(61))).toEqual(tooLong);
  });

  it("counts code points, not UTF-16 units: 60 emoji are accepted, 61 refused", () => {
    expect(parseDeskTitle("🙂".repeat(60))).toEqual(accepted("🙂".repeat(60)));
    expect(parseDeskTitle("🙂".repeat(61))).toEqual(tooLong);
  });

  it("does not normalise: a letter and a combining accent count as two and stay two", () => {
    const decomposed = "a\u0300".repeat(30);
    expect(parseDeskTitle(decomposed)).toEqual(accepted(decomposed));
    expect(parseDeskTitle(`${decomposed}a`)).toEqual(tooLong);
  });
});

describe("refused characters (AC-10.4)", () => {
  // Every Unicode control character (Cc), the two Unicode line and paragraph separators, and half a surrogate pair.
  const controls = [
    ...Array.from({ length: 0x20 }, (_, i) => i),
    ...Array.from({ length: 0xa0 - 0x7f }, (_, i) => 0x7f + i),
    0x2028,
    0x2029,
  ];
  const refused = [...controls.map((code) => String.fromCharCode(code)), "\ud800", "\udfff"];

  it("refuses each of them at the start, in the middle and at the end, before any trimming", () => {
    for (const bad of refused) {
      for (const raw of [`${bad}Acme`, `Ac${bad}me`, `Acme${bad}`, bad, ` ${bad} `]) {
        expect({ raw, result: parseDeskTitle(raw) }).toEqual({ raw, result: character });
      }
    }
  });

  it("says `character` for a long title that also holds one", () => {
    expect(parseDeskTitle(`${"a".repeat(80)}\n`)).toEqual(character);
  });
});

describe("any other character is accepted as written (AC-10.4)", () => {
  it.each([
    "<b>x</b> https://x.test",
    'Città, "S&A" <Test> 🙂',
    "👩‍💻 Help",
    "Acme \u202eevil\u202c",
    "\u200b",
    "a\u00a0b",
  ])("keeps %j", (raw) => {
    expect(parseDeskTitle(raw)).toEqual(accepted(raw));
  });
});
