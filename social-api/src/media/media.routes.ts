/**
 * Media (specs/20261222-postforge T11; AC-4.15, AC-5.2, AC-6.5, AC-7.8, AC-7.9): the list of an account's stored media for spec B's
 * hand-picking, one media's detail, and one metric's series for the detail's chart. All need `social:access` only and write nothing.
 * The thumbnail link of the detail is the one of `thumbnailLink` (the metrics rows and `GET /v1/media/{id}/thumbnail` use it too).
 * No route here takes the Metrics page's period: a list reaches every stored media, whatever its age.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { SocialVariables } from "../authz/socialAuthz";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { storageOrNull } from "../lib/storage";
import { numericMetrics } from "../metrics/counts";
import { metricsNow } from "../metrics/clock";
import type { MediaFact } from "../metrics/diagnosis";
import { MeasurementSchema, RowNotesSchema } from "../metrics/metrics.schemas";
import { rowNotes, safePermalink } from "../metrics/notes";
import { problemResponses } from "../openapi/problemSchema";
import { ThumbnailLinkSchema } from "../thumbnails/thumbnail.routes";
import { thumbnailLink } from "../thumbnails/thumbnailLink";
import { decodeCursor, encodeCursor } from "./cursor";
import type { Prisma } from "../lib/generated/prisma/client";

const NO_NUL = "Must not contain a NUL character";
const IdSchema = z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL);
const IdParams = z.object({ id: IdSchema });

export const DEFAULT_MEDIA_PAGE = 50;
export const MAX_MEDIA_PAGE = 200;

const ListQuery = z.object({
  accountId: IdSchema,
  unlinked: z.enum(["true", "false"]).optional().openapi({ description: "`true` limits the list to media with no content linked to them. In this spec no content exists, so every media is unlinked and the answer is the same." }),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/, "Must be an integer from 1 to 200")
    .refine((value) => Number(value) <= MAX_MEDIA_PAGE, "Must be an integer from 1 to 200")
    .transform(Number)
    .optional()
    .openapi({ type: "integer", minimum: 1, maximum: MAX_MEDIA_PAGE, default: DEFAULT_MEDIA_PAGE }),
  cursor: z.string().max(400).optional().openapi({ description: "Opaque: the `nextCursor` of the previous page." }),
});

const listItemFields = {
  id: z.string(),
  accountId: z.string(),
  mediaType: z.string(),
  productType: z.string(),
  publishedAt: z.string().openapi({ format: "date-time" }),
  caption: z.string().nullable().openapi({ description: "Text. Render it as text, never as markup." }),
  permalink: z.string().nullable().openapi({ description: "Only ever an `https://www.instagram.com/` address." }),
  hasThumbnail: z.boolean(),
  latest: MeasurementSchema.nullable(),
};

export const MediaListItemSchema = z.object(listItemFields).openapi("MediaListItem");

export const MediaDetailSchema = z
  .object({
    ...listItemFields,
    thumbnail: ThumbnailLinkSchema.nullable().openapi({ description: "Null is the placeholder." }),
    notes: RowNotesSchema,
  })
  .openapi("MediaDetail");

const SeriesSchema = z
  .object({
    metric: z.string(),
    points: z.array(z.object({ takenAt: z.string().openapi({ format: "date-time" }), value: z.number() })).openapi({ description: "Ascending; only snapshots that hold the metric." }),
  })
  .openapi("MediaSeries");

const listRoute = createRoute({
  method: "get",
  path: "/v1/media",
  tags: ["Media"],
  summary: "An account's stored media",
  description:
    "Newest first, cursor-paged, of one account, whatever the age of each media. Each carries its caption, permalink, whether a thumbnail is stored and its latest " +
    "measurement. `unlinked=true` is accepted (spec B gives it its meaning).",
  request: { query: ListQuery },
  responses: {
    200: { content: { "application/json": { schema: z.object({ media: z.array(MediaListItemSchema), nextCursor: z.string().nullable() }) } }, description: "A page" },
    ...problemResponses({ 400: "invalid_request, or invalid_cursor", 404: "account_not_found" }),
  },
});

const detailRoute = createRoute({
  method: "get",
  path: "/v1/media/{id}",
  tags: ["Media"],
  summary: "One media",
  request: { params: IdParams },
  responses: {
    200: { content: { "application/json": { schema: MediaDetailSchema } }, description: "The media, with a fresh thumbnail link when a copy is stored" },
    ...problemResponses({ 404: "media_not_found" }),
  },
});

const METRIC_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const seriesRoute = createRoute({
  method: "get",
  path: "/v1/media/{id}/series",
  tags: ["Media"],
  summary: "A metric over time",
  request: { params: IdParams, query: z.object({ metric: z.string().regex(METRIC_NAME, "Must be a metric name, such as views") }) },
  responses: {
    200: { content: { "application/json": { schema: SeriesSchema } }, description: "The points of one metric, oldest first" },
    ...problemResponses({ 400: "invalid_request", 404: "media_not_found" }),
  },
});

const MEDIA_SELECT = {
  id: true,
  accountId: true,
  mediaType: true,
  productType: true,
  caption: true,
  permalink: true,
  publishedAt: true,
  storyEndedAt: true,
  thumbnailKey: true,
  thumbnailType: true,
  snapshots: { orderBy: [{ takenAt: "desc" }, { id: "desc" }], take: 1, select: { takenAt: true, metrics: true } },
} satisfies Prisma.MediaSelect;

type MediaRow = Prisma.MediaGetPayload<{ select: typeof MEDIA_SELECT }>;

const latestOf = (row: MediaRow) => {
  const newest = row.snapshots[0];
  return newest === undefined ? null : { takenAt: newest.takenAt, metrics: numericMetrics(newest.metrics) };
};

function toListItem(row: MediaRow) {
  const latest = latestOf(row);
  return {
    id: row.id,
    accountId: row.accountId,
    mediaType: row.mediaType,
    productType: row.productType,
    publishedAt: row.publishedAt.toISOString(),
    caption: row.caption,
    permalink: safePermalink(row.permalink),
    hasThumbnail: row.thumbnailKey !== null,
    latest: latest === null ? null : { takenAt: latest.takenAt.toISOString(), metrics: latest.metrics },
  };
}

const mediaNotFound = () => new ProblemError({ status: 404, code: "media_not_found", detail: "Media not found" });

export const mediaRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

mediaRouter.openapi(listRoute, async (c) => {
  const { accountId, limit = DEFAULT_MEDIA_PAGE, cursor: cursorText } = c.req.valid("query");
  const account = await db.socialAccount.findUnique({ where: { id: accountId }, select: { id: true } });
  if (!account) throw new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });

  let after: ReturnType<typeof decodeCursor> = null;
  if (cursorText !== undefined) {
    after = decodeCursor(cursorText);
    if (after === null) throw new ProblemError({ status: 400, code: "invalid_cursor", detail: "The cursor is not one this API issued" });
  }

  const rows = await db.media.findMany({
    where: {
      accountId,
      ...(after ? { OR: [{ publishedAt: { lt: after.publishedAt } }, { publishedAt: after.publishedAt, id: { lt: after.id } }] } : {}),
    },
    select: MEDIA_SELECT,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = rows.length > limit && last ? encodeCursor({ publishedAt: last.publishedAt, id: last.id }) : null;
  return c.json({ media: page.map(toListItem), nextCursor }, 200);
});

mediaRouter.openapi(detailRoute, async (c) => {
  const { id } = c.req.valid("param");
  const row = await db.media.findUnique({ where: { id }, select: MEDIA_SELECT });
  if (!row) throw mediaNotFound();
  const asOf = metricsNow();
  const latest = latestOf(row);
  const fact: MediaFact = { id: row.id, productType: row.productType, publishedAt: row.publishedAt, storyEndedAt: row.storyEndedAt, latest };
  const storage = storageOrNull();
  let thumbnail = null;
  try {
    thumbnail = storage === null ? null : await thumbnailLink(storage, row);
  } catch {
    thumbnail = null; // the placeholder; the detail itself is still true
  }
  return c.json({ ...toListItem(row), thumbnail, notes: rowNotes(fact, row.mediaType, asOf) }, 200);
});

mediaRouter.openapi(seriesRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { metric } = c.req.valid("query");
  const media = await db.media.findUnique({ where: { id }, select: { id: true } });
  if (!media) throw mediaNotFound();
  const points = await db.$queryRaw<Array<{ takenAt: Date; value: number }>>`
    SELECT s."takenAt", (s.metrics -> ${metric})::float8 AS value
    FROM media_snapshot s
    WHERE s."mediaId" = ${id} AND jsonb_typeof(s.metrics -> ${metric}) = 'number'
    ORDER BY s."takenAt" ASC, s.id ASC`;
  return c.json({ metric, points: points.map((p) => ({ takenAt: p.takenAt.toISOString(), value: p.value })) }, 200);
});
