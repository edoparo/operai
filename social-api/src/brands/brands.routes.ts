/**
 * Brands (specs/20261222-postforge T6; AC-1.1, AC-1.2, AC-8.6): list, create, rename and archive. A brand is a label for whose voice
 * an account speaks; it is never deleted (no DELETE route exists) and never un-archived in v1. Reads need `social:access`, writes
 * `account:manage` (the `manageGuard`, before the body is read), and every PATCH is a compare-and-set on `version` named by `If-Match`.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { randomUUID } from "node:crypto";
import { manageGuard } from "../accounts/manageGuard";
import { requireIfMatch, versionConflict } from "../accounts/ifMatch";
import type { SocialVariables } from "../authz/socialAuthz";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { problemResponses } from "../openapi/problemSchema";
import { BrandViewSchema, toBrandView } from "./brandView";

const MAX_NAME_LENGTH = 80;
const NO_NUL = "Must not contain a NUL character";

/** Trimmed, 1–80 characters, no NUL (Postgres text cannot hold one). The database repeats the first two as CHECKs. */
const NameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NAME_LENGTH)
  .refine((value) => !value.includes("\u0000"), NO_NUL)
  .openapi({ description: "Trimmed, 1–80 characters. Unique among non-archived brands, ignoring case." });

const IdParams = z.object({ id: z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL) });

const IfMatchHeader = z.object({
  "if-match": z.string().optional().openapi({ description: 'The version you edited, quoted: `"3"`. Required (428 `precondition_required`).' }),
});

const brandNameTaken = () => new ProblemError({ status: 409, code: "brand_name_taken", detail: "A brand with this name already exists" });
const brandNotFound = () => new ProblemError({ status: 404, code: "brand_not_found", detail: "Brand not found" });

/**
 * The key two names are compared by: the DATABASE's `lower()`, asked of the database, so it is exactly what the table's
 * `"nameKey" = lower(name)` CHECK accepts (JavaScript's `toLowerCase` differs for some letters and under some collations, and a
 * name the CHECK refused would be a 500). The partial unique index over it is what refuses a second live brand of the same name.
 */
async function nameKeyOf(name: string): Promise<string> {
  const rows = await db.$queryRaw<Array<{ key: string }>>`SELECT lower(${name}) AS key`;
  return rows[0]!.key;
}

/** Prisma's unique-constraint code, whether it comes from the engine or from the driver adapter. */
const isUniqueViolation = (error: unknown): boolean => typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

const listRoute = createRoute({
  method: "get",
  path: "/v1/brands",
  tags: ["Brands"],
  summary: "List brands",
  description:
    "Every brand, archived ones included and flagged. Active brands first, then archived ones; each group by name ignoring case, then id (R-D19), " +
    "the same on every read.",
  responses: { 200: { content: { "application/json": { schema: z.object({ brands: z.array(BrandViewSchema) }) } }, description: "The brands" } },
});

const createBrandRoute = createRoute({
  method: "post",
  path: "/v1/brands",
  tags: ["Brands"],
  summary: "Create a brand",
  description: "Needs `account:manage`.",
  middleware: [manageGuard],
  request: { body: { content: { "application/json": { schema: z.object({ name: NameSchema }).strict() } }, required: true } },
  responses: {
    201: { content: { "application/json": { schema: BrandViewSchema } }, description: "The brand" },
    ...problemResponses({ 400: "invalid_request", 403: "account_manage_required", 409: "brand_name_taken: a non-archived brand has this name (ignoring case and surrounding spaces)" }),
  },
});

const PatchBodySchema = z
  .object({
    name: NameSchema.optional(),
    archived: z.literal(true).optional().openapi({ description: "Archive the brand. There is no un-archive in v1." }),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.archived !== undefined, { message: "At least one of name and archived is required" });

const patchBrandRoute = createRoute({
  method: "patch",
  path: "/v1/brands/{id}",
  tags: ["Brands"],
  summary: "Rename or archive a brand",
  description:
    "Needs `account:manage` and `If-Match`. A brand is never deleted. An archived brand is not offered when connecting an account; " +
    "its accounts and metrics stay visible, and it can still be renamed.",
  middleware: [manageGuard],
  request: { params: IdParams, headers: IfMatchHeader, body: { content: { "application/json": { schema: PatchBodySchema } }, required: true } },
  responses: {
    200: { content: { "application/json": { schema: BrandViewSchema } }, description: "The brand" },
    ...problemResponses({
      400: "invalid_request",
      403: "account_manage_required",
      404: "brand_not_found",
      409: "brand_name_taken, or version_conflict with currentVersion",
      428: "precondition_required",
    }),
  },
});

export const brandsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

brandsRouter.openapi(listRoute, async (c) => {
  // `ORDER BY ("archivedAt" IS NOT NULL), "nameKey", id` of the plan, as one ordered read split into its two groups: the database's
  // own collation orders each group, the split keeps that order.
  const rows = await db.brand.findMany({ orderBy: [{ nameKey: "asc" }, { id: "asc" }] });
  const brands = [...rows.filter((row) => row.archivedAt === null), ...rows.filter((row) => row.archivedAt !== null)].map(toBrandView);
  return c.json({ brands }, 200);
});

brandsRouter.openapi(createBrandRoute, async (c) => {
  const { name } = c.req.valid("json");
  const nameKey = await nameKeyOf(name);
  try {
    const row = await db.brand.create({ data: { id: randomUUID(), name, nameKey, createdBy: c.get("userId") } });
    return c.json(toBrandView(row), 201);
  } catch (error) {
    // The partial unique index over live names arbitrates two creates at once (AC-1.1); the id is ours and cannot collide.
    if (isUniqueViolation(error)) throw brandNameTaken();
    throw error;
  }
});

brandsRouter.openapi(patchBrandRoute, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const expected = requireIfMatch(c);

  const current = await db.brand.findUnique({ where: { id } });
  if (!current) throw brandNotFound();
  if (current.version !== expected) throw versionConflict(current.version);

  const data: { name?: string; nameKey?: string; archivedAt?: Date } = {};
  if (body.name !== undefined && body.name !== current.name) {
    data.name = body.name;
    data.nameKey = await nameKeyOf(body.name);
  }
  if (body.archived === true && current.archivedAt === null) data.archivedAt = new Date();
  // Nothing to change (the same name, an archived brand archived again): the answer is the record as it is, and its version stays, so
  // an idempotent repeat never turns another administrator's `If-Match` stale.
  if (Object.keys(data).length === 0) return c.json(toBrandView(current), 200);

  try {
    // Compare-and-set: of two writes of one version, one matches and the other finds the version moved.
    const swapped = await db.brand.updateMany({ where: { id, version: expected }, data: { ...data, version: { increment: 1 } } });
    if (swapped.count === 0) {
      const now = await db.brand.findUnique({ where: { id }, select: { version: true } });
      throw now ? versionConflict(now.version) : brandNotFound();
    }
  } catch (error) {
    if (isUniqueViolation(error)) throw brandNameTaken();
    throw error;
  }
  return c.json(toBrandView(await db.brand.findUniqueOrThrow({ where: { id } })), 200);
});
