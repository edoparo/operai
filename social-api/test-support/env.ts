/**
 * `bun test` preload (bunfig.toml): the test environment, set before any module reads `src/lib/env` (which validates at import and
 * exits the process on failure).
 *
 * DATABASE_URL: the suite TRUNCATEs tables, so it must never run against the dev database. Whatever DATABASE_URL the shell provides
 * (direnv builds it for `social`), the tests use the same server's `<name>_test` database; with none, the local compose Postgres'
 * `social_test`. Create it once (`docker compose run --rm social-createdb`) and migrate it with `bun run db:deploy` pointed at it.
 *
 * Everything else is set unconditionally: a developer's real AUTH_*, Meta app and keys must not leak into assertions. The URL of
 * `auth` is a PLACEHOLDER on a privileged port nothing listens on (the developer's stack runs on 3001 and 8080-8091 while the tests
 * run), and a call a test forgot to fake must be refused, never answered by a real service. Tests that reach `auth` start their own
 * fake host (test-support/fakeAuth.ts). The keys and the app secret are throwaway test values, never real secrets.
 */

export const TEST_ISSUER = "http://auth.test";
/** Where the real JWT middleware fetches its keys; tests of it serve this URL from a stub. */
export const TEST_JWKS_URL = "http://127.0.0.1:6/auth/jwks";
export const TEST_AUDIENCE = "operai-suite";
/** Auth's SERVICE_AUDIENCE: distinct from the user audience; a service credential must never open a user route. */
export const TEST_SERVICE_AUDIENCE = "operai-services";
export const TEST_KID = "operai-auth-rs256-v1-test";
/** The shell's origin: social-ui runs inside it, and the Meta redirect lands on its page. */
export const TEST_SHELL_ORIGIN = "http://localhost:5173";

/** A throwaway AES key for tests: 32 bytes of 0x07 (not random, not secret, never used outside the test environment). */
export const TEST_TOKEN_KEY_V1 = Buffer.alloc(32, 7).toString("base64");

function testDatabaseUrl(): string {
  const url = new URL(process.env["DATABASE_URL"] ?? "postgresql://postgres:postgres@localhost:5435/social_test");
  const name = url.pathname.replace(/^\//, "");
  if (!name.endsWith("_test")) url.pathname = `/${name || "social"}_test`;
  return url.toString();
}

process.env["DATABASE_URL"] = testDatabaseUrl();
process.env["ALLOWED_ORIGINS"] = TEST_SHELL_ORIGIN;
process.env["AUTH_JWKS_URL"] = TEST_JWKS_URL;
process.env["AUTH_ISSUER"] = TEST_ISSUER;
process.env["AUTH_AUDIENCE"] = TEST_AUDIENCE;
process.env["AUTH_BASE_URL"] = "http://127.0.0.1:6";
process.env["SOCIAL_TOKEN_KEYS"] = `1:${TEST_TOKEN_KEY_V1}`;
// A made-up Meta app, so Connect reads as configured; a test of the unconfigured case clears `env.instagramApp`.
process.env["INSTAGRAM_APP_ID"] = "1234567890123456";
process.env["INSTAGRAM_APP_SECRET"] = "test-app-secret-not-a-real-one";
process.env["INSTAGRAM_REDIRECT_URI"] = `${TEST_SHELL_ORIGIN}/social/connect/instagram`;
process.env["SOCIAL_INSTAGRAM_MODE"] = "live";
process.env["SOCIAL_SYNC"] = "off";
// No bucket in the unit environment (a test that needs storage uses the fake of T10).
for (const key of ["SOCIAL_S3_ENDPOINT", "SOCIAL_S3_BUCKET", "SOCIAL_S3_REGION", "SOCIAL_S3_ACCESS_KEY_ID", "SOCIAL_S3_SECRET_ACCESS_KEY", "SOCIAL_S3_EU_ENDPOINT_HOSTS", "SOCIAL_FAKE_INSTAGRAM_URL"]) {
  delete process.env[key];
}
process.env["NODE_ENV"] = "test";
