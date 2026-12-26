import { z } from "zod";
import { checkEuResidency, isAwsS3Endpoint } from "./s3Residency";
import { parseTokenKeys } from "./tokenKeys";

// ─── Schema ──────────────────────────────────────────────────────────────────
//
// social-api is a JWKS resource server (specs/20261222-postforge): who is calling is the JWT, what they may do is asked LIVE of `auth` on
// every request (src/authz). It calls no other Operai service. Every variable is validated here, so the tasks that use one read it
// without editing this file; a message names the variable and the rule, NEVER a received value (the token keys and the Meta app
// secret live in this environment: AC-3.6, AC-3.1). The EU-residency check of the S3 group is below (T10).

/** A set-but-blank variable (`KEY=` in a dotenv file) reads as unset. */
const blankAsUnset = (value: unknown): unknown => (typeof value === "string" && value.trim() === "" ? undefined : value);

const optionalString = (schema: z.ZodString) => z.preprocess(blankAsUnset, schema.optional());

const INSTAGRAM_KEYS = ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET", "INSTAGRAM_REDIRECT_URI"] as const;
const S3_KEYS = ["SOCIAL_S3_ENDPOINT", "SOCIAL_S3_BUCKET", "SOCIAL_S3_REGION", "SOCIAL_S3_ACCESS_KEY_ID", "SOCIAL_S3_SECRET_ACCESS_KEY"] as const;

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True for `http(s)://<loopback host>[:port]` and nothing more (no path, query, userinfo or fragment). */
function isLoopbackOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    LOOPBACK_HOSTS.has(url.hostname) &&
    url.username === "" &&
    url.password === "" &&
    url.pathname === "/" &&
    url.search === "" &&
    url.hash === "" &&
    value === url.origin
  );
}

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    ALLOWED_ORIGINS: z
      .string()
      .min(1, "ALLOWED_ORIGINS is required")
      .transform((v) =>
        v
          .split(",")
          .map((o) => o.trim())
          .filter((o) => o.length > 0),
      )
      .refine((origins) => origins.length > 0, "ALLOWED_ORIGINS is empty")
      .refine((origins) => origins.every((o) => o !== "*"), "ALLOWED_ORIGINS must not contain a wildcard"),
    // ─── Identity (JWKS resource server, ADR 20260703-jwt-resource-server-remote-jwks, 20260713-jwt-audience-claim-enforcement) ───────────────────────
    AUTH_JWKS_URL: z.string().url("AUTH_JWKS_URL must be a valid URL"),
    AUTH_ISSUER: z.string().url("AUTH_ISSUER must be a valid URL"),
    AUTH_AUDIENCE: z.string().min(1, "AUTH_AUDIENCE is required"),
    // `auth GET /authz/resolve`, called with the caller's own Bearer on every request.
    AUTH_BASE_URL: z.string().url("AUTH_BASE_URL must be a valid URL"),
    // ─── The credential key (AC-3.6) ───────────────────────────────────────────────────────────────────────────
    // `<version>:<base64 of 32 bytes>[,…]`, the highest version current. Required in every environment; missing or malformed stops
    // the start naming this variable and never its value.
    SOCIAL_TOKEN_KEYS: z
      .string({ error: "SOCIAL_TOKEN_KEYS is required" })
      .min(1, "SOCIAL_TOKEN_KEYS is required")
      .superRefine((value, ctx) => {
        const parsed = parseTokenKeys(value);
        if (!parsed.ok) ctx.addIssue({ code: "custom", message: `SOCIAL_TOKEN_KEYS ${parsed.reason}` });
      }),
    // ─── The Meta app (AC-2.9) ─────────────────────────────────────────────────────────────────────────────────
    // All three or none; none = Connect is off (`/v1/me` says `configured: false`, `POST /v1/connections` answers 503 `oauth_not_configured`).
    INSTAGRAM_APP_ID: optionalString(z.string().min(1)),
    INSTAGRAM_APP_SECRET: optionalString(z.string().min(16, "INSTAGRAM_APP_SECRET must be at least 16 characters")),
    INSTAGRAM_REDIRECT_URI: optionalString(z.string().url("INSTAGRAM_REDIRECT_URI must be a valid URL")),
    // `fake` points the Instagram client at a local fake server (the dev stack and the e2e); never in production.
    SOCIAL_INSTAGRAM_MODE: z.enum(["live", "fake"], { error: "SOCIAL_INSTAGRAM_MODE must be live or fake" }).default("live"),
    SOCIAL_FAKE_INSTAGRAM_URL: optionalString(z.string()),
    // The sync scheduler (T8): `on` (default) or `off`. A malformed value stops the start. The tick is always off under NODE_ENV=test.
    SOCIAL_SYNC: z.enum(["on", "off"], { error: "SOCIAL_SYNC must be on or off" }).default("on"),
    // ─── Thumbnails bucket (T10): its OWN private EU bucket, never another tool's ───────────────────────────────────────────────
    SOCIAL_S3_ENDPOINT: optionalString(z.string().url("SOCIAL_S3_ENDPOINT must be a valid URL")),
    SOCIAL_S3_BUCKET: optionalString(z.string()),
    SOCIAL_S3_REGION: optionalString(z.string()),
    SOCIAL_S3_ACCESS_KEY_ID: optionalString(z.string()),
    SOCIAL_S3_SECRET_ACCESS_KEY: optionalString(z.string()),
    SOCIAL_S3_EU_ENDPOINT_HOSTS: z
      .string()
      .optional()
      .transform((v) =>
        (v ?? "")
          .split(",")
          .map((h) => h.trim().toLowerCase())
          .filter((h) => h.length > 0),
      ),
    PORT: z.coerce.number().int().positive().default(8091),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  })
  .superRefine((val, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

    // The Meta app: all three or none.
    const instagramSet = INSTAGRAM_KEYS.filter((key) => val[key] !== undefined);
    if (instagramSet.length > 0 && instagramSet.length < INSTAGRAM_KEYS.length) {
      for (const key of INSTAGRAM_KEYS.filter((k) => val[k] === undefined)) {
        issue(key, `${key} is required when any of ${INSTAGRAM_KEYS.join(", ")} is set`);
      }
    }
    if (val.INSTAGRAM_REDIRECT_URI !== undefined && z.string().url().safeParse(val.INSTAGRAM_REDIRECT_URI).success) {
      const redirect = new URL(val.INSTAGRAM_REDIRECT_URI);
      if (val.NODE_ENV === "production" && redirect.protocol !== "https:") issue("INSTAGRAM_REDIRECT_URI", "INSTAGRAM_REDIRECT_URI must be https in production");
      // The return page is the shell's: its origin is an origin that may call this API.
      if (!val.ALLOWED_ORIGINS.includes(redirect.origin)) issue("INSTAGRAM_REDIRECT_URI", "INSTAGRAM_REDIRECT_URI's origin must be one of ALLOWED_ORIGINS");
    }

    // The fake Instagram: never in production, and only a loopback origin.
    if (val.SOCIAL_INSTAGRAM_MODE === "fake") {
      if (val.NODE_ENV === "production") issue("SOCIAL_INSTAGRAM_MODE", "SOCIAL_INSTAGRAM_MODE=fake is refused in production");
      if (val.SOCIAL_FAKE_INSTAGRAM_URL !== undefined && !isLoopbackOrigin(val.SOCIAL_FAKE_INSTAGRAM_URL)) {
        issue("SOCIAL_FAKE_INSTAGRAM_URL", "SOCIAL_FAKE_INSTAGRAM_URL must be a loopback origin (http://localhost, http://127.0.0.1 or http://[::1], with an optional port)");
      }
    }

    // The thumbnails bucket: required in production; elsewhere all five or none (none = thumbnails answer 503 `storage_unconfigured`).
    const s3Set = S3_KEYS.filter((key) => val[key] !== undefined);
    if (s3Set.length < S3_KEYS.length && (val.NODE_ENV === "production" || s3Set.length > 0)) {
      for (const key of S3_KEYS.filter((k) => val[k] === undefined)) {
        issue(key, val.NODE_ENV === "production" ? `${key} is required in production` : `${key} is required when any SOCIAL_S3_* is set`);
      }
    } else if (s3Set.length === S3_KEYS.length) {
      // EU residency (AGENTS.md, ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…): a real AWS endpoint must name an EU region, any
      // other host must be on the operator-declared EU list, and an empty list stops the start. The message never echoes a received value.
      const residencyError = checkEuResidency(val.SOCIAL_S3_ENDPOINT!, val.SOCIAL_S3_REGION!, val.SOCIAL_S3_EU_ENDPOINT_HOSTS);
      if (residencyError) issue(isAwsS3Endpoint(val.SOCIAL_S3_ENDPOINT!) ? "SOCIAL_S3_REGION" : "SOCIAL_S3_EU_ENDPOINT_HOSTS", residencyError);
    }
  })
  // Derived members, so no consumer re-parses (and none sees a raw secret it need not): the fake server's origin in fake mode only.
  .transform((val) => ({
    ...val,
    /** The Meta app's three values, present together or not at all (AC-2.9). */
    instagramApp:
      val.INSTAGRAM_APP_ID !== undefined && val.INSTAGRAM_APP_SECRET !== undefined && val.INSTAGRAM_REDIRECT_URI !== undefined
        ? { appId: val.INSTAGRAM_APP_ID, appSecret: val.INSTAGRAM_APP_SECRET, redirectUri: val.INSTAGRAM_REDIRECT_URI }
        : null,
    /** Read only in fake mode; the default is the fake server's own port (`bun run fake:instagram`, 4999). */
    fakeInstagramUrl: val.SOCIAL_INSTAGRAM_MODE === "fake" ? (val.SOCIAL_FAKE_INSTAGRAM_URL ?? "http://127.0.0.1:4999") : null,
  }));

export type EnvResult =
  | { readonly ok: true; readonly env: z.output<typeof envSchema> }
  | { readonly ok: false; readonly errors: Readonly<Record<string, readonly string[]>> };

/** Pure: no exit, no logging. `env` below is this applied to `process.env`. */
export function parseEnv(source: Readonly<Record<string, string | undefined>>): EnvResult {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return { ok: true, env: parsed.data };
  const errors: Record<string, string[]> = {};
  for (const issue of parsed.error.issues) {
    // Messages only — never a received value (secrets live in this environment).
    (errors[issue.path.map(String).join(".") || "(env)"] ??= []).push(issue.message);
  }
  return { ok: false, errors };
}

const result = parseEnv(process.env);

if (!result.ok) {
  console.error("Invalid environment variables — fix before starting:");
  for (const [key, messages] of Object.entries(result.errors)) console.error(`  ${key}: ${messages.join(", ")}`);
  process.exit(1);
}

// Not frozen on purpose: a test points a URL at its own fake host.
export const env = result.env;
export type Env = typeof env;
