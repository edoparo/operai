import { describe, expect, it } from "bun:test";
import { redactText, MAX_REDACTED_LENGTH } from "./redact";
import { Secret } from "./secret";

const TOKEN = "IGAAXsentineltoken0123456789abcdef";
const APP_SECRET = "app-secret-sentinel-9876543210";
const known = [new Secret(TOKEN), new Secret(APP_SECRET)];

describe("redactText (AC-3.2, AC-3.3: foreign text is stored and logged only after this)", () => {
  it("removes every known secret value, wherever it sits and however often", () => {
    const out = redactText(`bad ${TOKEN} then ${APP_SECRET} and again ${TOKEN}`, known);
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(APP_SECRET);
    expect(out).toBe("bad [redacted] then [redacted] and again [redacted]");
  });

  it("removes the URL-encoded form of a known value", () => {
    const secret = new Secret("a+b/c=d&e");
    expect(redactText(`x ${encodeURIComponent("a+b/c=d&e")} y`, [secret])).toBe("x [redacted] y");
  });

  it("removes a longer secret before a shorter one that it contains", () => {
    const out = redactText("tokenABCDEF end", [new Secret("tokenAB"), new Secret("tokenABCDEF")]);
    expect(out).toBe("[redacted] end");
  });

  it("scrubs access_token=, client_secret= and code= query parameters it was not told about", () => {
    const out = redactText(
      "GET https://graph.instagram.com/me?fields=id&access_token=UNKNOWN123&client_secret=S3CR3T&code=AQBcode#_ failed",
      [],
    );
    expect(out).not.toContain("UNKNOWN123");
    expect(out).not.toContain("S3CR3T");
    expect(out).not.toContain("AQBcode");
    expect(out).toContain("fields=id");
    expect(out).toContain("access_token=[redacted]");
    expect(out).toContain("client_secret=[redacted]");
    expect(out).toContain("code=[redacted]");
  });

  it("scrubs the same parameters in a JSON echo", () => {
    const out = redactText('{"access_token":"UNKNOWN123","client_secret" : "S3CR3T","code":"AQBcode"}', []);
    expect(out).not.toMatch(/UNKNOWN123|S3CR3T|AQBcode/);
  });

  it("scrubs a Bearer credential, whatever its case", () => {
    expect(redactText("Authorization: Bearer abc.DEF-123_x/y+z== trailing", [])).toBe("Authorization: Bearer [redacted] trailing");
    expect(redactText("authorization: bearer abc123", [])).not.toContain("abc123");
  });

  it("scrubs the parameters case-insensitively", () => {
    expect(redactText("ACCESS_TOKEN=UPPER1&Client_Secret=Mixed2", [])).not.toMatch(/UPPER1|Mixed2/);
  });

  it("leaves harmless text alone, error_code= included", () => {
    expect(redactText("Error validating access token: Session has expired (error_code=190)", [])).toBe(
      "Error validating access token: Session has expired (error_code=190)",
    );
  });

  it("caps the result at 300 characters, after redaction, never cutting a secret in half", () => {
    const text = "x".repeat(295) + TOKEN;
    const out = redactText(text, known);
    expect(out.length).toBeLessThanOrEqual(MAX_REDACTED_LENGTH);
    expect(MAX_REDACTED_LENGTH).toBe(300);
    // The cap is applied AFTER redaction: the cut can fall in the placeholder, never in a fragment of the value.
    expect(out).not.toContain(TOKEN.slice(0, 6));
    expect(redactText("y".repeat(1000), []).length).toBe(300);
    expect(redactText("short", [])).toBe("short");
  });

  it("does not cut a pair whose high surrogate is the last one, U+DBFF (U+10FFFF), in half", () => {
    const out = redactText("a".repeat(299) + "\u{10FFFF}", []);
    expect(out).toBe("a".repeat(299));
    // Whole when it fits: 298 + the pair is exactly the cap.
    expect(redactText("a".repeat(298) + "\u{10FFFF}" + "b", [])).toBe("a".repeat(298) + "\u{10FFFF}");
  });

  it("does not cut a surrogate pair in half", () => {
    const out = redactText("a".repeat(299) + "😀", []);
    expect(out.length).toBeLessThanOrEqual(300);
    // A lone surrogate would make this throw.
    expect(() => encodeURIComponent(out)).not.toThrow();
  });
});
