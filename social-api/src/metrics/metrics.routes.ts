/**
 * `GET /v1/accounts/{id}/metrics` (specs/20261222-postforge T11; AC-7.1 to AC-7.12): the whole Metrics page of one account, every figure
 * computed here at one `asOf` (plan § Metrics page figures). Any `social:access` holder; read only; never cached.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { SocialVariables } from "../authz/socialAuthz";
import { ProblemError } from "../lib/problem";
import { problemResponses } from "../openapi/problemSchema";
import { metricsNow } from "./clock";
import { loadMetrics } from "./metricsView";
import { MetricsViewSchema } from "./metrics.schemas";
import { DEFAULT_PERIOD_DAYS, PeriodQuery } from "./period";

const IdParams = z.object({ id: z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), "Must not contain a NUL character") });

const route = createRoute({
  method: "get",
  path: "/v1/accounts/{id}/metrics",
  tags: ["Metrics"],
  summary: "The Metrics page of one account",
  description:
    "The three KPIs (fixed 7-day meaning), and every media of the account published in the chosen period with its latest measurement, views change, rates and " +
    "diagnosis, all computed at `asOf`. `periodDays` is 30, 60, 90 or 365 (60 when absent); a media is in the period when `publishedAt > periodFrom`. " +
    "A media outside the period is only left out: nothing is deleted. Figures describe this account only.",
  request: { params: IdParams, query: PeriodQuery },
  responses: {
    200: { content: { "application/json": { schema: MetricsViewSchema } }, description: "The page's figures" },
    ...problemResponses({ 400: "invalid_request, with `field: \"periodDays\"` for a period that is not 30, 60, 90 or 365", 404: "account_not_found" }),
  },
});

export const metricsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

metricsRouter.openapi(route, async (c) => {
  const { id } = c.req.valid("param");
  const { periodDays = DEFAULT_PERIOD_DAYS } = c.req.valid("query");
  const view = await loadMetrics(id, periodDays, metricsNow());
  if (view === null) throw new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });
  return c.json(view, 200);
});
