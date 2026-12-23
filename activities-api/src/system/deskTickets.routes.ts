/**
 * The desk-ticket routes (specs/20261221-service-desk-portal T5; AC-4.1, AC-4.2, AC-4.4, AC-5.1, AC-5.4..5.7; plan
 * § "activities-api: `/system/v1/desk-tickets/*`"). What projects-api does, as itself, for a guest of a project's
 * service desk or for an application: a scoped service JWT (scope `desk-tickets.write`, `sub` `system:projects-api`,
 * `aud` = SERVICE_AUDIENCE), and every credential failure the same 401. projects-api has already decided WHO (session,
 * list, desk, project state); what is enforced HERE is what may be done:
 *
 *   GET    /system/v1/desk-tickets?projectId=     the project's tickets, newest first
 *   GET    /system/v1/desk-tickets/{id}           one of them
 *   PUT    /system/v1/desk-tickets/{id}           open one under the caller's id (201), or replay it (200)
 *   PATCH  /system/v1/desk-tickets/{id}           the owner edits it while it is open
 *
 * Every route sees only tickets of the named project; anything else is 404 `ticket_not_found`. Unlike the other routes
 * of this service, a request that fails its schema is **400 `validation_failed`** (R-B5), so projects-api passes it on
 * as it is; the answer names the member and repeats nothing that was sent.
 */

import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import { createSystemAuthMiddleware, type SystemAuthVariables } from "../auth/systemAuth.middleware";
import { IdParams, idText, noNul, requiredText } from "../lib/http";
import { ProblemError } from "../lib/problem";
import { textToDoc } from "../files/description";
import { EditorDocSchema } from "../files/editorDoc";
import { FILE_KINDS } from "../files/files";
import {
  SysTicketSchema,
  SysTicketSummarySchema,
  UploadSchema,
  decodeCursor,
  editTicket,
  listTickets,
  openTicket,
  readTicket,
} from "./deskTickets";

export const DESK_TICKET_SCOPE = "desk-tickets.write";
export const DESK_TICKET_CALLERS = ["system:projects-api"] as const;

const MAX_PAGE = 50;
const MAX_FILES_AT_CREATION = 10;

const guard: MiddlewareHandler[] = [createSystemAuthMiddleware({ scope: DESK_TICKET_SCOPE, allowedSubs: DESK_TICKET_CALLERS })];

// ─── Refusals ────────────────────────────────────────────────────────────────

const invalid = (field: string): ProblemError =>
  new ProblemError({ status: 400, code: "validation_failed", detail: "The request is not valid", extras: { field } });

/** This router's own hook. `field` is the request's member at fault (`description`, `files`, …), never a value. */
const deskValidationHook = (
  result: { success: true } | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } },
  c: Context,
): Response | undefined =>
  result.success ? undefined : invalid(String(result.error.issues[0]?.path[0] ?? "")).toResponse(c.req.path);

const json = <T extends z.ZodTypeAny>(schema: T) => ({ content: { "application/json": { schema } } });

const errors = {
  400: { description: "`validation_failed`, with `field`" },
  401: { description: "Not a valid projects-api service credential (always the same body)" },
  404: { description: "`ticket_not_found`: not a ticket of this project" },
} as const;

// ─── Schemas ─────────────────────────────────────────────────────────────────

/** A string Postgres can store as it is: no NUL, no half of a surrogate pair. */
const storable = (value: string) => noNul(value) && value.isWellFormed();
const UNSTORABLE = "Must be well-formed text";

/** An id as projects-api sends it: the project's, the guest's, a user's. */
const Id = idText().refine(storable, UNSTORABLE);
const Title = requiredText(200).refine(storable, UNSTORABLE);

/** A new ticket's id is part of its files' object keys. */
const PutParams = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });

/** The webhook's plain text (`{ text }` and nothing else) becomes a document before the closed schema reads it. */
const textAsDoc = (value: unknown): unknown => {
  if (typeof value !== "object" || value === null || Object.keys(value).join() !== "text") return value;
  const { text } = value as { text: unknown };
  return typeof text === "string" ? textToDoc(text) : value;
};

const FileDeclSchema = z
  .object({
    fileId: z.uuidv4(),
    kind: z.enum(FILE_KINDS),
    name: z.string().min(1).max(255).refine(storable, UNSTORABLE),
    // Checked against the kind's list in the handler (422), which holds nothing unstorable.
    type: z.string().min(1).max(200),
    size: z.number().int().min(1),
  })
  .strict();

const PutBody = z
  .object({
    projectId: Id,
    // The project's name (at most 200 characters there, which is up to 400 UTF-16 units here): the notification clips it.
    projectLabel: z.string().min(1).max(400).refine(storable, UNSTORABLE),
    title: Title,
    description: z.preprocess(textAsDoc, EditorDocSchema).openapi({ type: "object" }).optional(),
    ownerGuestId: Id,
    assigneeUserId: Id,
    files: z
      .array(FileDeclSchema)
      .max(MAX_FILES_AT_CREATION)
      .refine((files) => new Set(files.map((file) => file.fileId)).size === files.length, "A file id is given twice")
      .default([]),
  })
  .strict();

const PatchBody = z
  .object({ projectId: Id, actingGuestId: Id, title: Title.optional(), description: EditorDocSchema.optional() })
  .strict();

// ─── Routes ──────────────────────────────────────────────────────────────────

const ProjectId = idText();
const Created = z.object({ ticket: SysTicketSchema, uploads: z.array(UploadSchema) });

const listRoute = createRoute({
  method: "get",
  path: "/system/v1/desk-tickets",
  tags: ["System"],
  summary: "A project's tickets, newest first; `state=open` is every ticket not done (projects-api only)",
  middleware: guard,
  request: {
    query: z.object({
      projectId: ProjectId,
      state: z.enum(["open", "done"]).optional(),
      cursor: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(MAX_PAGE),
    }),
  },
  responses: {
    200: { description: "A page", ...json(z.object({ items: z.array(SysTicketSummarySchema), nextCursor: z.string().nullable() })) },
    400: errors[400],
    401: errors[401],
  },
});

const getRoute = createRoute({
  method: "get",
  path: "/system/v1/desk-tickets/{id}",
  tags: ["System"],
  summary: "One ticket of a project, with its description and stored files (projects-api only)",
  middleware: guard,
  request: { params: IdParams, query: z.object({ projectId: ProjectId }) },
  responses: { 200: { description: "The ticket", ...json(SysTicketSchema) }, ...errors },
});

const putRoute = createRoute({
  method: "put",
  path: "/system/v1/desk-tickets/{id}",
  tags: ["System"],
  summary: "Open a ticket under the caller's id, or answer the same request again (projects-api only)",
  middleware: guard,
  request: { params: PutParams, body: { ...json(PutBody), required: true } },
  responses: {
    200: { description: "The same request again: nothing written, new links for the files still pending", ...json(Created) },
    201: { description: "Opened", ...json(Created) },
    400: errors[400],
    401: errors[401],
    409: { description: "`id_taken`: the id, or a file's, holds anything else" },
    413: { description: "Over 192 KiB" },
    422: { description: "`file_type_not_allowed`, `file_too_large`, `image_not_found`" },
    503: { description: "`storage_unconfigured`: files were declared and there is no bucket" },
  },
});

const patchRoute = createRoute({
  method: "patch",
  path: "/system/v1/desk-tickets/{id}",
  tags: ["System"],
  summary: "The owner edits an open ticket's title and description; the last save wins (projects-api only)",
  middleware: guard,
  request: { params: IdParams, body: { ...json(PatchBody), required: true } },
  responses: {
    200: { description: "The ticket", ...json(SysTicketSchema) },
    ...errors,
    403: { description: "`owner_only`" },
    409: { description: "`ticket_not_open`" },
    413: { description: "Over 192 KiB" },
    422: { description: "`image_not_found`" },
  },
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export const deskTicketsRouter = new OpenAPIHono<{ Variables: SystemAuthVariables }>({ defaultHook: deskValidationHook });

deskTicketsRouter.openapi(listRoute, async (c) => {
  const { projectId, state, cursor, limit } = c.req.valid("query");
  const after = cursor === undefined ? undefined : decodeCursor(cursor);
  if (after === null) throw invalid("cursor");
  return c.json(await listTickets(projectId, state, after, limit), 200);
});

deskTicketsRouter.openapi(getRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { projectId } = c.req.valid("query");
  return c.json(await readTicket(projectId, id), 200);
});

deskTicketsRouter.openapi(putRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { created, ticket, uploads } = await openTicket(id, c.req.valid("json"));
  return created ? c.json({ ticket, uploads }, 201) : c.json({ ticket, uploads }, 200);
});

deskTicketsRouter.openapi(patchRoute, async (c) => {
  const { id } = c.req.valid("param");
  return c.json(await editTicket(id, c.req.valid("json")), 200);
});
