/** The OpenAPI schemas of the Metrics answer (plan § API contracts `MetricsView`, `MetricsRow`). No `tracked` member (R-D23). */
import { z } from "@hono/zod-openapi";
import { AccountViewSchema } from "../accounts/accountView";
import { ThumbnailLinkSchema } from "../thumbnails/thumbnail.routes";

export const MeasurementSchema = z
  .object({
    takenAt: z.string().openapi({ format: "date-time" }),
    metrics: z.record(z.string(), z.number()).openapi({ description: "The latest snapshot's numeric metrics. An absent key is a dash on the page, never 0 (AC-5.1)." }),
  })
  .openapi("Measurement");

export const DiagnosisSchema = z
  .union([
    z.object({ kind: z.enum(["awaiting", "too_few_peers", "in_line"]) }),
    z.object({ kind: z.literal("not_measured"), reason: z.enum(["story_ended_unread", "no_platform_data", "outside_tracking_window"]) }),
    z.object({ kind: z.literal("flagged"), rule: z.enum(["views", "saved", "comments", "likes", "shares"]) }),
  ])
  .openapi("Diagnosis", {
    description:
      "AC-7.6, AC-7.7. `not_measured` reasons, in order of precedence: `story_ended_unread` (an ended story with no snapshot), `no_platform_data` (a media no run " +
      "will measure again whose latest snapshot holds neither views nor reach), `outside_tracking_window` (any other media with no snapshot, published outside the " +
      "60-day tracking window). Only `awaiting` means a run will still measure it.",
  });

export const RowNotesSchema = z
  .object({
    mayStillChange: z.boolean().openapi({ description: "Published less than 48 hours before `asOf` (AC-5.2)." }),
    carousel: z.boolean(),
    story: z.object({ state: z.enum(["live", "ended"]), final: z.boolean(), endedUnread: z.boolean() }).nullable().openapi({ description: "`endedUnread` holds exactly for the reason `story_ended_unread`." }),
  })
  .openapi("RowNotes");

export const MetricsRowSchema = z
  .object({
    id: z.string(),
    mediaType: z.string(),
    productType: z.string(),
    typeGroup: z.enum(["reel", "post", "story"]).openapi({ description: "FEED, carousels included, is `post`." }),
    publishedAt: z.string().openapi({ format: "date-time" }),
    caption: z.string().nullable().openapi({ description: "Text. Render it as text, never as markup." }),
    captionFirstLine: z.string().nullable(),
    permalink: z.string().nullable().openapi({ description: "Only ever an `https://www.instagram.com/` address." }),
    thumbnail: ThumbnailLinkSchema.nullable().openapi({ description: "Null is the placeholder (AC-6.2)." }),
    latest: MeasurementSchema.nullable(),
    viewsChange: z.object({ baselineTakenAt: z.string().openapi({ format: "date-time" }), delta: z.number().int() }).nullable().openapi({ description: "Against the latest snapshot taken at least 20 hours before the latest one (AC-7.5)." }),
    rates: z.object({
      base: z.enum(["reach", "views"]).nullable(),
      savedTenthsPct: z.number().int().nullable().openapi({ description: "Tenths of a percent, rounded half up once: 12 is 1.2 %." }),
      sharesTenthsPct: z.number().int().nullable(),
    }),
    diagnosis: DiagnosisSchema,
    notes: RowNotesSchema,
  })
  .openapi("MetricsRow");

export const MetricsViewSchema = z
  .object({
    asOf: z.string().openapi({ format: "date-time", description: "The instant every window of this answer was judged at." }),
    periodDays: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(365)]),
    periodFrom: z.string().openapi({ format: "date-time", description: "`asOf` minus `periodDays` x 24 h. A media is in the period when `publishedAt > periodFrom`." }),
    account: AccountViewSchema,
    kpis: z
      .object({
        followers: z.object({
          latest: z.number().int().nullable(),
          latestAt: z.string().nullable(),
          change7d: z.number().int().nullable().openapi({ description: "Against a snapshot at least 7 days old; null until there is one." }),
          baselineAt: z.string().nullable(),
        }),
        views7d: z.object({ total: z.number().int(), mediaCount: z.number().int() }),
        savesShares7d: z.object({ total: z.number().int(), mediaCount: z.number().int() }),
      })
      .openapi({ description: "Fixed 7-day meaning, identical for every period (AC-7.12)." }),
    media: z.array(MetricsRowSchema).openapi({ description: "Every media published in the period, newest first, all types." }),
  })
  .openapi("MetricsView");
