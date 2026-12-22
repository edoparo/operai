/**
 * A project's service desk: read it and activate it (specs/20261221-service-desk T6; AC-1.1, AC-1.3, AC-1.4, AC-1.6;
 * plan P9, P10, § API contracts, R-N2).
 *
 * Reading needs `projects:access`; writing needs `project:manage` for the project's entity, as every write on a project.
 * Each write is declared as the terms routes are (`requireCapability` before the body, the entity check in the handler), so
 * the refusals come in the order of the plan's table: 401, 503 `authz_unavailable`, 403 `forbidden`, 400, 404
 * `project_not_found`, 403 `out_of_scope`, then the route's own checks. The desk routes give their 404 a code.
 *
 * Activation puts the project row under `FOR UPDATE` and re-checks its state there, before the desk row exists, so a close
 * that committed first refuses it and one that comes later waits (P10). The teams read for the default assignee is outside
 * the transaction. Nothing here names a guest in a log line or an error body (ADR 20261221-a-guests-identity-…).
 */

import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { PROJECT_MANAGE, assertCanManage, authorized, manageScope, requireCapability } from "../auth/guards";
import type { AuthzVariables } from "../auth/authz.middleware";
import { db } from "../lib/db";
import { IdParams, IdSchema, commonErrors, etag } from "../lib/http";
import { loadPeople } from "../lib/people";
import { ProblemError, conflict, unprocessable, validationHook } from "../lib/problem";
import { assertProjectOpen, lockProjectOpen } from "../projects/projectState";
import { DeskViewSchema, deskInclude, onProjectSelect, standingOnProject, toDeskView } from "./deskView";

const ACTIVATE = "a desk";

const ActivateDeskSchema = z.object({ defaultAssigneeId: IdSchema }).strict();

const projectNotFound = () => new ProblemError({ status: 404, code: "project_not_found", detail: "Project not found" });
const deskNotFound = () => new ProblemError({ status: 404, code: "desk_not_found", detail: "This project has no service desk" });
const deskExists = () => conflict("desk_exists", "This project already has a service desk");
const teamsUnavailable = () =>
  new ProblemError({ status: 503, code: "teams_unavailable", detail: "Teams are unavailable; try again shortly" });

/** Postgres' unique index on `service_desk.projectId` refused a second desk for the project. */
const isUniqueViolation = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

const json = (schema: z.ZodTypeAny) => ({ content: { "application/json": { schema } } });

const readDeskRoute = createRoute({
  method: "get",
  path: "/projects/{id}/desk",
  tags: ["Service desk"],
  summary: "A project's service desk, with its default assignee and its current guests (projects:access)",
  middleware: authorized,
  request: { params: IdParams },
  responses: {
    200: { description: "The desk, with its version as ETag", ...json(DeskViewSchema) },
    404: { description: "project_not_found, or desk_not_found" },
    ...commonErrors,
  },
});

const activateDeskRoute = createRoute({
  method: "post",
  path: "/projects/{id}/desk",
  tags: ["Service desk"],
  summary: "Activate a desk on a client project (project:manage for the project's entity)",
  middleware: [...authorized, requireCapability(PROJECT_MANAGE)],
  request: {
    params: IdParams,
    body: { content: { "application/json": { schema: ActivateDeskSchema } }, required: true },
  },
  responses: {
    201: { description: "The active desk, with its version as ETag", ...json(DeskViewSchema) },
    404: { description: "project_not_found" },
    409: { description: "desk_exists, or project_not_open (closed / cancelled, with `state`)" },
    422: { description: "internal_project, or assignee_not_on_project" },
    // 503 `teams_unavailable` rides with `commonErrors`.
    ...commonErrors,
  },
});

export const deskRouter = new OpenAPIHono<{ Variables: AuthzVariables }>({ defaultHook: validationHook });

deskRouter.openapi(readDeskRoute, async (c) => {
  const { id } = c.req.valid("param");
  const project = await db.project.findUnique({
    where: { id },
    select: { entity: true, ...onProjectSelect, serviceDesk: { include: deskInclude } },
  });
  if (!project) throw projectNotFound();
  const desk = project.serviceDesk;
  if (!desk) throw deskNotFound();
  const [onProject, { person }] = await Promise.all([
    standingOnProject(project, desk.defaultAssigneeId),
    loadPeople(c, [desk.defaultAssigneeId]),
  ]);
  c.header("ETag", etag(desk.version));
  return c.json(
    toDeskView(desk, {
      assignee: person(desk.defaultAssigneeId),
      onProject,
      canManage: manageScope(c).includes(project.entity),
    }),
    200,
  );
});

deskRouter.openapi(activateDeskRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { defaultAssigneeId } = c.req.valid("json");
  const project = await db.project.findUnique({
    where: { id },
    select: { type: true, state: true, entity: true, ...onProjectSelect, serviceDesk: { select: { id: true } } },
  });
  if (!project) throw projectNotFound();
  assertCanManage(c, project.entity);
  if (project.serviceDesk) throw deskExists();
  if (project.type === "internal") {
    throw unprocessable("An internal project has no client and takes no service desk", {}, "internal_project");
  }
  assertProjectOpen(project.state, ACTIVATE);
  const onProject = await standingOnProject(project, defaultAssigneeId);
  if (onProject === null) throw teamsUnavailable();
  if (!onProject) {
    throw unprocessable("The default assignee must be on the project", {}, "assignee_not_on_project");
  }

  const row = await db
    .$transaction(async (tx) => {
      // The checks above read the project without a lock: re-read its state under the row lock, before the desk exists.
      await lockProjectOpen(tx, id, ACTIVATE);
      return tx.serviceDesk.create({
        data: { projectId: id, defaultAssigneeId, createdById: c.get("userId") },
        include: deskInclude,
      });
    })
    .catch((error: unknown) => {
      throw isUniqueViolation(error) ? deskExists() : error;
    });
  const { person } = await loadPeople(c, [defaultAssigneeId]);
  c.header("ETag", etag(row.version));
  return c.json(toDeskView(row, { assignee: person(defaultAssigneeId), onProject: true, canManage: true }), 201);
});
