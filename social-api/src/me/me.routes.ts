import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { env } from "../lib/env";
import type { SocialVariables } from "../authz/socialAuthz";

const MeSchema = z.object({
  manageAccounts: z.boolean().openapi({ description: "Holds `account:manage`: the UI offers Connect, Reconnect, Disconnect, rename and brand changes only then." }),
  instagramConnect: z.object({
    configured: z.boolean().openapi({ description: "The Meta app's credentials are set. Without them Connect Instagram is disabled and the start request answers 503 `oauth_not_configured`." }),
  }),
});

const meRoute = createRoute({
  method: "get",
  path: "/v1/me",
  tags: ["Me"],
  summary: "What the caller may do, for the UI's controls",
  description:
    "Needs `social:access` (403 `forbidden` otherwise), asked live of auth on this request (503 `authz_unavailable` when auth cannot answer). " +
    "The UI never decides from `usePermissions()`: it reads this.",
  responses: {
    200: { content: { "application/json": { schema: MeSchema } }, description: "The caller's controls" },
  },
});

export const meRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

meRouter.openapi(meRoute, (c) =>
  c.json(
    {
      manageAccounts: c.get("grants").accountManage,
      instagramConnect: { configured: env.instagramApp !== null },
    },
    200,
  ),
);
