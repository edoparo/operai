/**
 * `BrandView` and `BrandRef` (specs/20261222-postforge plan § API contracts): a brand as the brands routes show it, and the short
 * reference every account carries. A brand is never deleted, only archived, so the `archived` flag is part of the reference: the
 * UI offers an archived brand nowhere to connect to, but its accounts and their metrics stay visible (AC-1.2).
 */

import { z } from "@hono/zod-openapi";
import type { Brand } from "../lib/generated/prisma/client";

export const BrandViewSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    archived: z.boolean(),
    archivedAt: z.string().nullable(),
    version: z.number().int().openapi({ description: "Send as `If-Match: \"<version>\"` on a PATCH. Bumped only by a person's write." }),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi("BrandView");

export type BrandView = z.infer<typeof BrandViewSchema>;

export const BrandRefSchema = z.object({ id: z.string(), name: z.string(), archived: z.boolean() }).openapi("BrandRef");
export type BrandRef = z.infer<typeof BrandRefSchema>;

export const toBrandView = (row: Brand): BrandView => ({
  id: row.id,
  name: row.name,
  archived: row.archivedAt !== null,
  archivedAt: row.archivedAt?.toISOString() ?? null,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export const toBrandRef = (row: { id: string; name: string; archivedAt: Date | null }): BrandRef => ({ id: row.id, name: row.name, archived: row.archivedAt !== null });
