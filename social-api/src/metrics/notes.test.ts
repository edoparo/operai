/** The small pure facts of a row (AC-5.2, AC-5.4, AC-5.5, AC-6.2 stored-XSS defence). */
import { describe, expect, it } from "bun:test";
import { captionFirstLine, rowNotes, safePermalink, typeGroupOf } from "./notes";
import type { MediaFact } from "./diagnosis";

describe("captionFirstLine", () => {
  it("is the first line that has text, trimmed", () => {
    expect(captionFirstLine("Hello world\nsecond")).toBe("Hello world");
    expect(captionFirstLine("\r\n  \n  Real line  \r\nnext")).toBe("Real line");
    expect(captionFirstLine("one\rtwo")).toBe("one");
  });
  it("is null for no caption or a blank one", () => {
    expect(captionFirstLine(null)).toBeNull();
    expect(captionFirstLine("")).toBeNull();
    expect(captionFirstLine(" \n \t ")).toBeNull();
  });
  it("is text, left as it is: markup is not interpreted here", () => {
    expect(captionFirstLine("<img src=x onerror=alert(1)>")).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("safePermalink: only an https://www.instagram.com/ address is ever shown as a link", () => {
  it("passes an instagram address", () => {
    expect(safePermalink("https://www.instagram.com/p/abc/")).toBe("https://www.instagram.com/p/abc/");
  });
  it("refuses everything else, javascript: and look-alike hosts included", () => {
    for (const bad of ["javascript:alert(1)", "http://www.instagram.com/p/a/", "https://www.instagram.com.evil.test/p/a/", "https://evil.test/https://www.instagram.com/", "//www.instagram.com/p/a/", " https://www.instagram.com/p/a/", "data:text/html,x", ""]) {
      expect([bad, safePermalink(bad)]).toEqual([bad, null]);
    }
    expect(safePermalink(null)).toBeNull();
  });
});

describe("typeGroupOf", () => {
  it("groups REELS, STORY and everything else as post", () => {
    expect([typeGroupOf("REELS"), typeGroupOf("STORY"), typeGroupOf("FEED"), typeGroupOf("AD"), typeGroupOf("reels")]).toEqual(["reel", "story", "post", "post", "reel"]);
  });
});

describe("rowNotes (AC-5.2, AC-5.4)", () => {
  const asOf = new Date("2026-12-20T12:00:00.000Z");
  const fact = (over: Partial<MediaFact>): MediaFact => ({ id: "m", productType: "FEED", publishedAt: new Date(asOf.getTime() - 1000), storyEndedAt: null, latest: null, ...over });
  it("`mayStillChange` is strict at 48 hours", () => {
    expect(rowNotes(fact({ publishedAt: new Date(asOf.getTime() - 48 * 3_600_000 + 1) }), "IMAGE", asOf).mayStillChange).toBe(true);
    expect(rowNotes(fact({ publishedAt: new Date(asOf.getTime() - 48 * 3_600_000) }), "IMAGE", asOf).mayStillChange).toBe(false);
  });
  it("a carousel is told apart by its media type", () => {
    expect(rowNotes(fact({}), "CAROUSEL_ALBUM", asOf).carousel).toBe(true);
    expect(rowNotes(fact({}), "VIDEO", asOf).carousel).toBe(false);
  });
  it("`final` and `endedUnread` never both hold", () => {
    const ended = new Date(asOf.getTime() - 5000);
    const latest = { takenAt: ended, metrics: { views: 1 } };
    expect(rowNotes(fact({ productType: "STORY", storyEndedAt: ended, latest }), "IMAGE", asOf).story).toEqual({ state: "ended", final: true, endedUnread: false });
    expect(rowNotes(fact({ productType: "STORY", storyEndedAt: ended }), "IMAGE", asOf).story).toEqual({ state: "ended", final: false, endedUnread: true });
    expect(rowNotes(fact({ productType: "STORY", latest }), "IMAGE", asOf).story).toEqual({ state: "live", final: false, endedUnread: false });
  });
});
