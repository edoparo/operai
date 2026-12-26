/**
 * `parseEnv` and the start-up refusal (specs/20261222-postforge T3): AC-3.6 (the token keys), AC-2.9 (the Meta app, all or none),
 * the fake Instagram refused in production, and no message ever carries a received value (secrets live in this environment).
 */
import { describe, expect, it } from "bun:test";
import { parseEnv } from "./env";

const KEY = Buffer.alloc(32, 9).toString("base64");
const APP_SECRET = "s3cr3t-app-secret-value-0123456789";

const BASE = {
  DATABASE_URL: "postgresql://u:pw-sentinel@localhost:5435/social",
  ALLOWED_ORIGINS: "http://localhost:5173",
  AUTH_JWKS_URL: "http://localhost:3001/auth/jwks",
  AUTH_ISSUER: "http://localhost:3001",
  AUTH_AUDIENCE: "operai-suite",
  AUTH_BASE_URL: "http://localhost:3001",
  SOCIAL_TOKEN_KEYS: `1:${KEY}`,
} as const;

const APP = {
  INSTAGRAM_APP_ID: "1234567890",
  INSTAGRAM_APP_SECRET: APP_SECRET,
  INSTAGRAM_REDIRECT_URI: "http://localhost:5173/social/connect/instagram",
} as const;

const S3 = {
  SOCIAL_S3_ENDPOINT: "http://localhost:9000",
  SOCIAL_S3_BUCKET: "social",
  SOCIAL_S3_REGION: "us-east-1",
  SOCIAL_S3_ACCESS_KEY_ID: "minioadmin",
  SOCIAL_S3_SECRET_ACCESS_KEY: "minioadmin",
} as const;

/** A bucket that passes the EU-residency check: a local endpoint on the operator-declared list. */
const S3_OK = { ...S3, SOCIAL_S3_EU_ENDPOINT_HOSTS: "localhost" } as const;

const errorsOf = (source: Record<string, string | undefined>) => {
  const result = parseEnv(source);
  if (result.ok) throw new Error("expected a refusal");
  return result.errors;
};

describe("parseEnv", () => {
  it("accepts the base set: port 8091, development, live, sync on, connect off", () => {
    const result = parseEnv(BASE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.env.PORT).toBe(8091);
    expect(result.env.NODE_ENV).toBe("development");
    expect(result.env.SOCIAL_INSTAGRAM_MODE).toBe("live");
    expect(result.env.SOCIAL_SYNC).toBe("on");
    expect(result.env.instagramApp).toBeNull();
    expect(result.env.fakeInstagramUrl).toBeNull();
  });

  for (const name of Object.keys(BASE) as Array<keyof typeof BASE>) {
    it(`refuses a missing ${name}, naming only that variable`, () => {
      const { [name]: _omitted, ...rest } = BASE;
      expect(Object.keys(errorsOf(rest))).toEqual([name]);
    });
  }

  it("refuses a wildcard origin", () => {
    expect(Object.keys(errorsOf({ ...BASE, ALLOWED_ORIGINS: "*" }))).toEqual(["ALLOWED_ORIGINS"]);
  });

  describe("SOCIAL_TOKEN_KEYS (AC-3.6)", () => {
    const BAD: Array<[string, string]> = [
      ["wrong length", `1:${Buffer.alloc(31, 9).toString("base64")}`],
      ["a duplicate version", `1:${KEY},1:${Buffer.alloc(32, 8).toString("base64")}`],
      ["bad base64", `1:${"%".repeat(43)}=`],
      ["no version", KEY],
    ];
    for (const [what, value] of BAD) {
      it(`exits naming SOCIAL_TOKEN_KEYS for ${what}, and the output holds no part of the value`, () => {
        const errors = errorsOf({ ...BASE, SOCIAL_TOKEN_KEYS: value });
        expect(Object.keys(errors)).toEqual(["SOCIAL_TOKEN_KEYS"]);
        const output = JSON.stringify(errors);
        expect(output).toContain("SOCIAL_TOKEN_KEYS");
        for (const piece of [KEY.slice(0, 10), value.slice(2, 12)]) expect(output).not.toContain(piece);
      });
    }
    it("refuses a blank value as missing", () => {
      expect(Object.keys(errorsOf({ ...BASE, SOCIAL_TOKEN_KEYS: "" }))).toEqual(["SOCIAL_TOKEN_KEYS"]);
    });
  });

  describe("the Meta app, all three or none (AC-2.9)", () => {
    it("derives instagramApp when all three are set", () => {
      const result = parseEnv({ ...BASE, ...APP });
      expect(result.ok && result.env.instagramApp).toEqual({ appId: APP.INSTAGRAM_APP_ID, appSecret: APP_SECRET, redirectUri: APP.INSTAGRAM_REDIRECT_URI });
    });
    it("reads blank values as none", () => {
      const result = parseEnv({ ...BASE, INSTAGRAM_APP_ID: "", INSTAGRAM_APP_SECRET: " ", INSTAGRAM_REDIRECT_URI: "" });
      expect(result.ok && result.env.instagramApp).toBeNull();
    });
    for (const missing of Object.keys(APP) as Array<keyof typeof APP>) {
      it(`refuses ${missing} alone missing, naming it`, () => {
        const { [missing]: _omitted, ...rest } = APP;
        expect(Object.keys(errorsOf({ ...BASE, ...rest }))).toEqual([missing]);
      });
    }
    it("refuses a secret under 16 characters without echoing it", () => {
      const errors = errorsOf({ ...BASE, ...APP, INSTAGRAM_APP_SECRET: "short-secret" });
      expect(Object.keys(errors)).toEqual(["INSTAGRAM_APP_SECRET"]);
      expect(JSON.stringify(errors)).not.toContain("short-secret");
    });
    it("refuses a redirect URI whose origin is not an allowed origin", () => {
      const errors = errorsOf({ ...BASE, ...APP, INSTAGRAM_REDIRECT_URI: "http://evil.test/social/connect/instagram" });
      expect(Object.keys(errors)).toEqual(["INSTAGRAM_REDIRECT_URI"]);
    });
    it("refuses an http redirect URI in production", () => {
      const errors = errorsOf({ ...BASE, ...APP, ...S3_OK, NODE_ENV: "production" });
      expect(Object.keys(errors)).toEqual(["INSTAGRAM_REDIRECT_URI"]);
    });
    it("accepts an https redirect URI in production", () => {
      const result = parseEnv({
        ...BASE,
        ...APP,
        ...S3_OK,
        NODE_ENV: "production",
        ALLOWED_ORIGINS: "https://operai.welld.io",
        INSTAGRAM_REDIRECT_URI: "https://operai.welld.io/social/connect/instagram",
      });
      expect(result.ok).toBe(true);
    });
  });

  describe("the fake Instagram", () => {
    it("is refused with NODE_ENV=production, naming SOCIAL_INSTAGRAM_MODE", () => {
      const errors = errorsOf({ ...BASE, ...S3_OK, NODE_ENV: "production", SOCIAL_INSTAGRAM_MODE: "fake" });
      expect(Object.keys(errors)).toEqual(["SOCIAL_INSTAGRAM_MODE"]);
    });
    it("defaults to the fake server's own port and reads only a loopback origin", () => {
      const fake = parseEnv({ ...BASE, SOCIAL_INSTAGRAM_MODE: "fake" });
      expect(fake.ok && fake.env.fakeInstagramUrl).toBe("http://127.0.0.1:4999");
      for (const url of ["http://localhost:4999", "http://127.0.0.1:1234", "http://[::1]:4999"]) {
        const result = parseEnv({ ...BASE, SOCIAL_INSTAGRAM_MODE: "fake", SOCIAL_FAKE_INSTAGRAM_URL: url });
        expect(result.ok && result.env.fakeInstagramUrl).toBe(url);
      }
      for (const url of ["http://evil.test", "http://127.0.0.1.evil.test", "http://user@127.0.0.1:4999", "http://127.0.0.1:4999/path", "https://graph.instagram.com"]) {
        expect(Object.keys(errorsOf({ ...BASE, SOCIAL_INSTAGRAM_MODE: "fake", SOCIAL_FAKE_INSTAGRAM_URL: url }))).toEqual(["SOCIAL_FAKE_INSTAGRAM_URL"]);
      }
    });
    it("is not read in live mode", () => {
      const result = parseEnv({ ...BASE, SOCIAL_FAKE_INSTAGRAM_URL: "http://evil.test" });
      expect(result.ok && result.env.fakeInstagramUrl).toBeNull();
    });
  });

  it("refuses a mode or a sync switch that is neither of its two values", () => {
    expect(Object.keys(errorsOf({ ...BASE, SOCIAL_INSTAGRAM_MODE: "mock" }))).toEqual(["SOCIAL_INSTAGRAM_MODE"]);
    expect(Object.keys(errorsOf({ ...BASE, SOCIAL_SYNC: "yes" }))).toEqual(["SOCIAL_SYNC"]);
  });

  describe("the bucket", () => {
    it("is optional outside production, but all five or none", () => {
      expect(parseEnv({ ...BASE, ...S3_OK }).ok).toBe(true);
      const { SOCIAL_S3_BUCKET: _b, ...partial } = S3;
      expect(Object.keys(errorsOf({ ...BASE, ...partial }))).toEqual(["SOCIAL_S3_BUCKET"]);
    });
    it("is required in production", () => {
      const errors = errorsOf({ ...BASE, NODE_ENV: "production" });
      expect(Object.keys(errors).sort()).toEqual(Object.keys(S3).sort());
    });
  });

  it("never echoes a received secret in any refusal", () => {
    const errors = errorsOf({ ...BASE, ...APP, AUTH_JWKS_URL: "nope", INSTAGRAM_APP_SECRET: "tiny", DATABASE_URL: "" });
    const output = JSON.stringify(errors);
    for (const secret of ["pw-sentinel", "tiny", KEY]) expect(output).not.toContain(secret);
  });
});
