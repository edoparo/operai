/**
 * Runs and manual sync (specs/20261222-postforge T9; AC-4.6, AC-4.12–4.14, AC-7.10): start a sync, list an account's 20 most recent runs,
 * read one run. All of them need `social:access` only (the plan's table has no **M** on them); a run is the account's, and every holder
 * sees every account (AC-8.11).
 *
 * A `RunView` never carries `errorMessage` or `requestedBy`: the select is `RUN_SELECT`. `running` and `interrupted` come from the
 * account's live lease on every read (`runOutcome`), never from an open row.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { SocialVariables } from "../authz/socialAuthz";
import { RUN_SELECT, RunViewSchema, toRunView } from "../accounts/runView";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { problemResponses } from "../openapi/problemSchema";
import { requestManualSync } from "./manualSync";

const NO_NUL = "Must not contain a NUL character";
const IdSchema = z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL);
const IdParams = z.object({ id: IdSchema });

/** 1 to 20, canonical (no sign, no leading zero, no fraction); a repeated parameter is an array and fails the string. */
const LimitQuery = z.object({
  limit: z
    .string()
    .regex(/^(?:[1-9]|1\d|20)$/, "Must be an integer from 1 to 20")
    .transform(Number)
    .optional()
    .openapi({ type: "integer", minimum: 1, maximum: 20, default: 20, description: "How many runs, newest first. Default and maximum 20." }),
});

export const RECENT_RUNS = 20;

const syncRoute = createRoute({
  method: "post",
  path: "/v1/accounts/{id}/sync",
  tags: ["Runs"],
  summary: "Sync now",
  description:
    "Starts a manual run for a `social:access` holder and answers at once with the run, in progress; poll `GET /v1/runs/{id}`. " +
    "Refused when a run holds the account's lease (409 `sync_in_progress` with `runId`), when any run of the account started less than 5 minutes ago " +
    "(429 `sync_throttled` with `nextPossibleAt` and `Retry-After`), and when the account has no usable token (409 `account_disconnected`). " +
    "A manual run does not move the account's schedule.",
  request: { params: IdParams },
  responses: {
    202: { content: { "application/json": { schema: z.object({ run: RunViewSchema }) } }, description: "The run, started" },
    ...problemResponses({
      404: "account_not_found",
      409: "sync_in_progress, with runId; or account_disconnected",
      429: "sync_throttled, with nextPossibleAt and a Retry-After header in seconds",
    }),
  },
});

const listRoute = createRoute({
  method: "get",
  path: "/v1/accounts/{id}/runs",
  tags: ["Runs"],
  summary: "An account's recent runs",
  description: "The 20 most recent runs (fewer with `limit`), newest first by start, then id. No error text and no requester.",
  request: { params: IdParams, query: LimitQuery },
  responses: {
    200: { content: { "application/json": { schema: z.object({ runs: z.array(RunViewSchema) }) } }, description: "The runs" },
    ...problemResponses({ 400: "invalid_request: limit outside 1..20 or not canonical", 404: "account_not_found" }),
  },
});

const getRoute = createRoute({
  method: "get",
  path: "/v1/runs/{id}",
  tags: ["Runs"],
  summary: "Read one run",
  request: { params: IdParams },
  responses: {
    200: { content: { "application/json": { schema: RunViewSchema } }, description: "The run" },
    ...problemResponses({ 404: "run_not_found" }),
  },
});

export const runsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

runsRouter.openapi(syncRoute, async (c) => {
  const { id } = c.req.valid("param");
  const run = await requestManualSync(id, c.get("userId"));
  return c.json({ run }, 202);
});

runsRouter.openapi(listRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { limit } = c.req.valid("query");
  const account = await db.socialAccount.findUnique({
    where: { id },
    select: {
      leaseRunId: true,
      leaseUntil: true,
      runs: { orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: limit ?? RECENT_RUNS, select: RUN_SELECT },
    },
  });
  if (!account) throw new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });
  const now = new Date();
  return c.json({ runs: account.runs.map((run) => toRunView(run, account, now)) }, 200);
});

runsRouter.openapi(getRoute, async (c) => {
  const { id } = c.req.valid("param");
  const run = await db.syncRun.findUnique({ where: { id }, select: { ...RUN_SELECT, account: { select: { leaseRunId: true, leaseUntil: true } } } });
  if (!run) throw new ProblemError({ status: 404, code: "run_not_found", detail: "Run not found" });
  const { account, ...row } = run;
  return c.json(toRunView(row, account, new Date()), 200);
});
