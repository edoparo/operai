/**
 * Connect and reconnect an Instagram account (specs/20261222-postforge T7; AC-1.4, AC-2.1 to AC-2.9, AC-5.6, plan § Connect an Instagram
 * account): `POST /v1/connections` starts, `POST /v1/connections/complete` finishes. Both need `account:manage`, checked before the body
 * is read (the `manageGuard`). Neither answers a code, a token or a word of Instagram's.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { AccountViewSchema } from "../accounts/accountView";
import { manageGuard } from "../accounts/manageGuard";
import type { SocialVariables } from "../authz/socialAuthz";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { ProblemError } from "../lib/problem";
import { instagramEndpoints } from "../instagram/request";
import { problemResponses } from "../openapi/problemSchema";
import { authorizeUrl } from "./authorizeUrl";
import { completeConnection } from "./completeConnection";
import { ATTEMPT_RETENTION_MS, ATTEMPT_TTL_MS, hashState, newState, STATE_PATTERN } from "./connectState";

const NO_NUL = "Must not contain a NUL character";
const Id = z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL);

const StartBody = z
  .object({
    platform: z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL),
    brandId: Id.optional().openapi({ description: "Connect: the brand the new account will belong to." }),
    accountId: Id.optional().openapi({ description: "Reconnect: the account to give a fresh token." }),
  })
  .strict()
  .openapi("StartConnectionBody", { description: "`platform` and exactly one of `brandId` (Connect) and `accountId` (Reconnect)." });

const StartAnswer = z
  .object({ authorizeUrl: z.string(), expiresAt: z.string() })
  .openapi("StartConnectionAnswer", { description: "Send the browser to `authorizeUrl` (a top-level navigation). The attempt expires in 10 minutes." });

const CompleteBody = z
  .object({
    state: z.string().regex(STATE_PATTERN, "state must be 43 base64url characters"),
    code: z.string().min(1).max(2048).optional(),
    error: z.string().min(1).max(64).optional(),
    errorReason: z.string().min(1).max(64).optional(),
  })
  .strict()
  .refine((body) => (body.code === undefined) !== (body.error === undefined), { message: "Send exactly one of code and error" })
  .openapi("CompleteConnectionBody", { description: "What Instagram returned to the shell's page: `state` and exactly one of `code` and `error`." });

const CompleteAnswer = z
  .object({
    outcome: z.enum(["connected", "reconnected"]),
    account: AccountViewSchema,
    brandKept: z.boolean().openapi({ description: "True when the Instagram account was already an Operai account: it keeps its brand and history." }),
  })
  .openapi("CompleteConnectionAnswer");

const startRoute = createRoute({
  method: "post",
  path: "/v1/connections",
  tags: ["Connections"],
  summary: "Start connecting or reconnecting an Instagram account",
  description:
    "Needs `account:manage`. Records a single-use attempt bound to the caller (10 minutes) and answers the Instagram authorization URL, built from configuration: " +
    "exactly the two permissions `instagram_business_basic` and `instagram_business_manage_insights`, the configured `redirect_uri`, `force_reauth`.",
  middleware: [manageGuard],
  request: { body: { content: { "application/json": { schema: StartBody } }, required: true } },
  responses: {
    201: { content: { "application/json": { schema: StartAnswer } }, description: "The URL to send the browser to" },
    ...problemResponses({
      400: "invalid_request (not exactly one of brandId and accountId)",
      403: "account_manage_required",
      404: "account_not_found",
      422: "platform_not_supported, brand_not_found, or brand_archived",
      503: "oauth_not_configured",
    }),
  },
});

const completeRoute = createRoute({
  method: "post",
  path: "/v1/connections/complete",
  tags: ["Connections"],
  summary: "Finish a connection with what Instagram returned",
  description:
    "Needs `account:manage`. The attempt is consumed first, by one statement bound to the caller: unknown, expired, already used or someone else's is one identical 409 and " +
    "Instagram's token endpoint is not called. Then the code is exchanged, upgraded to the 60-day token and encrypted; nothing is stored on any refusal. " +
    "A Reconnect signed in as another Instagram account is a 409 `account_mismatch` carrying `expectedUsername`, the username of the account being reconnected.",
  middleware: [manageGuard],
  request: { body: { content: { "application/json": { schema: CompleteBody } }, required: true } },
  responses: {
    200: { content: { "application/json": { schema: CompleteAnswer } }, description: "The connected account" },
    ...problemResponses({
      400: "invalid_request",
      403: "account_manage_required",
      409: "oauth_state_invalid, or account_mismatch with expectedUsername",
      422: "connect_cancelled, instagram_refused, scope_missing, or brand_archived",
      502: "instagram_exchange_failed, or instagram_token_upgrade_failed",
      503: "oauth_not_configured, or instagram_unavailable",
    }),
  },
});

export const connectionsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

connectionsRouter.openapi(startRoute, async (c) => {
  const { platform, brandId, accountId } = c.req.valid("json");
  // The platform first: nothing else is looked at for a platform this API does not serve, and no attempt is recorded (AC-1.4).
  if (platform !== "instagram") throw new ProblemError({ status: 422, code: "platform_not_supported", detail: "Only Instagram can be connected" });
  const app = env.instagramApp;
  if (app === null) throw new ProblemError({ status: 503, code: "oauth_not_configured", detail: "Connecting Instagram is not configured" });
  if ((brandId === undefined) === (accountId === undefined)) {
    throw new ProblemError({ status: 400, code: "invalid_request", detail: "Send exactly one of brandId and accountId", extras: { field: "", errors: [] } });
  }

  if (brandId !== undefined) {
    const brand = await db.brand.findUnique({ where: { id: brandId }, select: { archivedAt: true } });
    if (!brand) throw new ProblemError({ status: 422, code: "brand_not_found", detail: "Brand not found" });
    if (brand.archivedAt !== null) throw new ProblemError({ status: 422, code: "brand_archived", detail: "An archived brand cannot take an account" });
  } else if (!(await db.socialAccount.findUnique({ where: { id: accountId! }, select: { id: true } }))) {
    throw new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });
  }

  const state = newState();
  const now = Date.now();
  const expiresAt = new Date(now + ATTEMPT_TTL_MS);
  // Old attempts go in the same request (no sweep).
  await db.connectAttempt.deleteMany({ where: { expiresAt: { lt: new Date(now - ATTEMPT_RETENTION_MS) } } });
  await db.connectAttempt.create({
    data: {
      stateHash: hashState(state),
      userId: c.get("userId"),
      platform: "instagram",
      purpose: brandId !== undefined ? "connect" : "reconnect",
      brandId: brandId ?? null,
      accountId: accountId ?? null,
      expiresAt,
    },
  });

  const { www } = instagramEndpoints(env.SOCIAL_INSTAGRAM_MODE, env.fakeInstagramUrl);
  return c.json({ authorizeUrl: authorizeUrl({ www, appId: app.appId, redirectUri: app.redirectUri, state }), expiresAt: expiresAt.toISOString() }, 201);
});

connectionsRouter.openapi(completeRoute, async (c) => {
  const body = c.req.valid("json");
  const result = await completeConnection({ userId: c.get("userId"), state: body.state, code: body.code, error: body.error });
  return c.json(result, 200);
});
