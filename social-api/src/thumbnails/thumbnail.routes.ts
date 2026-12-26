/**
 * `GET /v1/media/{id}/thumbnail` (specs/20261222-postforge T10; AC-6.5): re-issues the 15-minute link to a media's stored thumbnail, for
 * social-ui when a link has expired or an image failed. Any `social:access` holder (every holder sees every account, AC-8.11); the
 * metrics answer carries the same link for each row. The browser reaches only the bucket host with it, never the CDN.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { SocialVariables } from "../authz/socialAuthz";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { storageOrNull } from "../lib/storage";
import { problemResponses } from "../openapi/problemSchema";
import { thumbnailLink } from "./thumbnailLink";

const IdParams = z.object({ id: z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), "Must not contain a NUL character") });

export const ThumbnailLinkSchema = z
  .object({
    url: z.string().openapi({ description: "A presigned GET on the suite's own bucket. Valid until `expiresAt`; never log or store it." }),
    expiresAt: z.string().openapi({ format: "date-time", description: "15 minutes after it was issued." }),
  })
  .openapi("ThumbnailLink");

const route = createRoute({
  method: "get",
  path: "/v1/media/{id}/thumbnail",
  tags: ["Media"],
  summary: "A fresh link to a media's thumbnail",
  description:
    "A presigned GET, valid 15 minutes, with the stored image type pinned and `inline` disposition, for a `social:access` holder. " +
    "404 `thumbnail_not_stored` when no copy was made (the page shows a placeholder); 503 `storage_unconfigured` when the service has no bucket. " +
    "`Cache-Control: no-store`.",
  request: { params: IdParams },
  responses: {
    200: { content: { "application/json": { schema: ThumbnailLinkSchema } }, description: "The link" },
    ...problemResponses({ 404: "media_not_found, or thumbnail_not_stored", 503: "storage_unconfigured" }),
  },
});

export const thumbnailsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

thumbnailsRouter.openapi(route, async (c) => {
  const { id } = c.req.valid("param");
  const media = await db.media.findUnique({ where: { id }, select: { thumbnailKey: true, thumbnailType: true } });
  if (!media) throw new ProblemError({ status: 404, code: "media_not_found", detail: "Media not found" });
  if (media.thumbnailKey === null) throw new ProblemError({ status: 404, code: "thumbnail_not_stored", detail: "This media has no stored thumbnail" });
  const storage = storageOrNull();
  if (storage === null) throw new ProblemError({ status: 503, code: "storage_unconfigured", detail: "Thumbnail storage is not configured" });
  const link = await thumbnailLink(storage, media);
  return c.json(link!, 200);
});
