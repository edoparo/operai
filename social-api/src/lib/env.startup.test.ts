/**
 * AC-3.6 end to end: the process that imports `src/lib/env` with a missing or malformed SOCIAL_TOKEN_KEYS EXITS with status 1, names the
 * variable on stderr and prints no part of the value; and SOCIAL_INSTAGRAM_MODE=fake with NODE_ENV=production is refused the same way.
 * A child process, because `process.exit(1)` at import is what "refuses to start" means.
 */
import { describe, expect, it } from "bun:test";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const GOOD_KEY = `1:${Buffer.alloc(32, 5).toString("base64")}`;

const BASE: Record<string, string> = {
  DATABASE_URL: "postgresql://u:p@localhost:5435/social_test",
  ALLOWED_ORIGINS: "http://localhost:5173",
  AUTH_JWKS_URL: "http://localhost:3001/auth/jwks",
  AUTH_ISSUER: "http://localhost:3001",
  AUTH_AUDIENCE: "operai-suite",
  AUTH_BASE_URL: "http://localhost:3001",
  SOCIAL_TOKEN_KEYS: GOOD_KEY,
};

async function start(overrides: Record<string, string | undefined>) {
  const env: Record<string, string> = { PATH: process.env["PATH"] ?? "", ...BASE };
  for (const [name, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  // The child must see exactly `env`: `--no-env-file` stops Bun auto-loading a person's gitignored local env file from `cwd`
  // (which would supply a SOCIAL_TOKEN_KEYS the "missing" case relies on being absent), and `--preload` is not given because
  // bunfig's test preload applies to `bun test` only.
  const child = Bun.spawn([process.execPath, "--no-env-file", "-e", 'await import("./src/lib/env")'], { cwd: ROOT, env, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { code: await child.exited, output: stdout + stderr };
}

describe("start-up refusal (AC-3.6)", () => {
  it("starts with a valid environment", async () => {
    expect((await start({})).code).toBe(0);
  });

  const BAD: Array<[string, string | undefined]> = [
    ["missing", undefined],
    ["the wrong length", `1:${Buffer.alloc(31, 5).toString("base64")}`],
    ["a duplicate version", `${GOOD_KEY},${GOOD_KEY}`],
    ["bad base64", `1:${"*".repeat(43)}=`],
  ];
  for (const [what, value] of BAD) {
    it(`exits 1 naming SOCIAL_TOKEN_KEYS and never its value when it is ${what}`, async () => {
      const { code, output } = await start({ SOCIAL_TOKEN_KEYS: value });
      expect(code).toBe(1);
      expect(output).toContain("SOCIAL_TOKEN_KEYS");
      if (value) for (const piece of [value.slice(2, 14), value.slice(-14)]) expect(output).not.toContain(piece);
    });
  }

  it("exits 1 for the fake Instagram in production, naming SOCIAL_INSTAGRAM_MODE", async () => {
    const { code, output } = await start({
      NODE_ENV: "production",
      SOCIAL_INSTAGRAM_MODE: "fake",
      SOCIAL_S3_ENDPOINT: "https://s3.eu-west-1.amazonaws.com",
      SOCIAL_S3_BUCKET: "social",
      SOCIAL_S3_REGION: "eu-west-1",
      SOCIAL_S3_ACCESS_KEY_ID: "a",
      SOCIAL_S3_SECRET_ACCESS_KEY: "b",
    });
    expect(code).toBe(1);
    expect(output).toContain("SOCIAL_INSTAGRAM_MODE");
  });
});
