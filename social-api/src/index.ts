// env is validated at import time — process.exit(1) on missing vars
import { env } from "./lib/env";

import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import type { Context } from "hono";
import { jwtMiddleware } from "./auth/jwt.middleware";
import { accountsRouter } from "./accounts/accounts.routes";
import { brandsRouter } from "./brands/brands.routes";
import { connectionsRouter } from "./connections/connections.routes";
import { runsRouter } from "./runs/runs.routes";
import { thumbnailsRouter } from "./thumbnails/thumbnail.routes";
import { mediaRouter } from "./media/media.routes";
import { metricsRouter } from "./metrics/metrics.routes";
import { socialAuthz } from "./authz/socialAuthz";
import { healthRouter } from "./health/health.routes";
import { handleError, handleNotFound, invalidRequestHook } from "./lib/errors";
import { requestLogger } from "./lib/logger";
import { problem } from "./lib/problem";
import { meRouter } from "./me/me.routes";
import { setupOpenAPI } from "./openapi/registry";
import { startSyncScheduler } from "./sync/scheduler";

// Exported so the authorization matrix (src/matrix.test.ts) can read the ASSEMBLED app's own route table; Bun serves only the default
// export below.
export const app = new OpenAPIHono({ defaultHook: invalidRequestHook });

// ─── Middleware ───────────────────────────────────────────────────────────────

// The browser calls social-api from the SHELL's origin (social-ui runs inside it). The credential is the Bearer header, never a
// cookie, but the shell's `apiFetch` sends EVERY request with `credentials: 'include'` (as hours-api and accounting-api expect), and a
// browser refuses the preflight of such a request unless the answer says `Access-Control-Allow-Credentials: true`. That header is only
// legal with an exact origin, never `*`: `ALLOWED_ORIGINS` is that exact list (env.ts refuses a wildcard). `If-Match` is the one
// custom request header (the version of a record, T6).
app.use(
  "*",
  cors({
    origin: env.ALLOWED_ORIGINS,
    allowHeaders: ["Content-Type", "Authorization", "If-Match"],
    allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
    credentials: true,
  }),
);

// Log method / PATH ONLY (no query string) / status / duration — NEVER log bodies or queries (the OAuth return carries `code` and
// `state` in a body, never a query, but the rule stays), see src/lib/logger.ts.
app.use("*", requestLogger());

// A global cap on request bodies: the largest is the OAuth return (a code of at most 2048 characters), so 16 KiB is generous. Refused
// as a 413 Problem before anything is parsed, and before the session is checked, so nothing large is read for anyone.
export const MAX_REQUEST_BODY_BYTES = 16 * 1024;
app.use(
  "*",
  bodyLimit({
    maxSize: MAX_REQUEST_BODY_BYTES,
    onError: (c: Context) => problem({ status: 413, code: "payload_too_large", detail: "Request body is too large" }, c.req.path),
  }),
);

// ─── Public routes ───────────────────────────────────────────────────────────
// Answer anyone: liveness and the API documents. Nothing else may be mounted above the session guard below, and the authorization
// matrix (src/matrix.test.ts) fails on a route it was not told is public.

app.route("/", healthRouter);
setupOpenAPI(app);

// ─── Everything below is the person's, and is never cached ───────────────────────────────────────────────────
// An answer carrying an account, a connect URL or a thumbnail link must not sit in a shared cache; so no authenticated answer does,
// the refusals included.

app.use("*", async (c, next) => {
  await next();
  if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
});

// ─── The session guard ───────────────────────────────────────────────────────
// Default-deny: every path below this line, including one nothing serves, needs a valid session (RS256, issuer, `aud=AUTH_AUDIENCE`),
// so a route added later without its own check is still refused, and a probe learns nothing about which paths exist.

app.use("*", jwtMiddleware);

// ─── The authorization guard ─────────────────────────────────────────────────
// `social:access`, asked live of auth on every request, no cache, 503 when auth cannot answer (AC-8.4, AC-8.9). Default-deny as well:
// a person without it is refused on every path, an existing id and a random one alike (AC-8.10).

app.use("*", socialAuthz);

// ─── Routes ──────────────────────────────────────────────────────────────────
// Every area router is mounted here, once (src/index.ts is shared by T6–T11): me, then brands, accounts, connections, runs, media,
// metrics as their tasks land. Each write calls `requireAccountManage(c)` first.

app.route("/", meRouter);
app.route("/", brandsRouter);
app.route("/", accountsRouter);
app.route("/", connectionsRouter);
app.route("/", runsRouter);
app.route("/", thumbnailsRouter);
app.route("/", mediaRouter);
app.route("/", metricsRouter);

// ─── Error answers (RFC 7807 Problem JSON) ───────────────────────────────────

app.onError(handleError);
app.notFound(handleNotFound);

// ─── Start ───────────────────────────────────────────────────────────────────

// The in-process sync tick (off under NODE_ENV=test and with SOCIAL_SYNC=off). A deploy runs two instances side by side for a while;
// the claim, not the replica count, keeps an account read once per period.
startSyncScheduler();

console.log(`Social API → http://localhost:${env.PORT}`);
console.log(`API docs   → http://localhost:${env.PORT}/docs`);

export default {
  port: env.PORT,
  // Railway private networking is IPv6-only — bind to :: there so peer services can reach us
  // over *.railway.internal. Off Railway (local dev), keep Bun's default (IPv4 0.0.0.0).
  ...(process.env["RAILWAY_PRIVATE_DOMAIN"] ? { hostname: "::" } : {}),
  fetch: app.fetch,
};
