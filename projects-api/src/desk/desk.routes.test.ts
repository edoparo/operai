/**
 * A project's service desk: read and activation (specs/20261221-service-desk T6; AC-1.1, AC-1.3, AC-1.4, AC-1.6, P9, P10).
 * Runs the ASSEMBLED app against the `*_test` database; auth, the teams read and the CRM are the fakes of
 * test-support/world.ts. Projects and desks are seeded straight in the database.
 */
import { beforeEach, describe, expect, it } from "bun:test";
import { attachTeam, call, db, makeTeam, resetWorld, teamsAuth, type PersonaName } from "../test-support/world";
import type { Prisma } from "../lib/generated/prisma/client";

beforeEach(async () => {
  await resetWorld();
});

/** A client project of wellD CH, straight in the database. */
const seed = (over: Partial<Prisma.ProjectUncheckedCreateInput> = {}) =>
  db.project.create({
    data: {
      name: "Client project",
      type: "fixed_price",
      entity: "welld_ch",
      companyId: "co-acme",
      projectManagerId: "user-pm-ch",
      createdById: "user-pm-ch",
      ...over,
    },
  });

const seedDesk = (projectId: string, over: Partial<Prisma.ServiceDeskUncheckedCreateInput> = {}) =>
  db.serviceDesk.create({ data: { projectId, defaultAssigneeId: "user-pm-ch", createdById: "user-pm-ch", ...over } });

const activate = (projectId: string, body: unknown = { defaultAssigneeId: "user-pm-ch" }, as: PersonaName | null = "pmCh") =>
  call("POST", `/projects/${projectId}/desk`, { as, body });
const read = (projectId: string, as: PersonaName | null = "viewer") => call("GET", `/projects/${projectId}/desk`, { as });
const deskCount = () => db.serviceDesk.count();

describe("POST /projects/{id}/desk (AC-1.1)", () => {
  it("activates a desk on a client project: 201 active, the assignee stored, ETag \"1\", the view's shape", async () => {
    const project = await seed();
    const res = await activate(project.id);
    expect(res.status).toBe(201);
    expect(res.headers.get("ETag")).toBe('"1"');
    expect(res.json).toMatchObject({
      projectId: project.id,
      active: true,
      deactivatedAt: null,
      defaultAssignee: { id: "user-pm-ch", name: "Name of user-pm-ch", onProject: true },
      guests: [],
      version: 1,
      may: { manage: true },
    });
    expect(typeof res.json.id).toBe("string");
    expect(typeof res.json.activatedAt).toBe("string");
    const row = await db.serviceDesk.findUniqueOrThrow({ where: { projectId: project.id } });
    expect(row).toMatchObject({ active: true, defaultAssigneeId: "user-pm-ch", createdById: "user-pm-ch", version: 1 });
  });

  it("takes a listed member, and a counted member of an attached team, as the default assignee", async () => {
    const project = await seed();
    await db.projectMember.create({ data: { projectId: project.id, userId: "user-viewer" } });
    expect((await activate(project.id, { defaultAssigneeId: "user-viewer" })).status).toBe(201);

    const other = await seed({ name: "With a team" });
    const team = makeTeam({ members: [{ id: "user-tm", name: "Tina", appAccess: true }] });
    await attachTeam(other.id, team.id);
    const res = await activate(other.id, { defaultAssigneeId: "user-tm" });
    expect(res.status).toBe(201);
    expect(res.json.defaultAssignee).toMatchObject({ id: "user-tm", onProject: true });
  });

  it.each(["closed", "cancelled"] as const)("refuses a %s project: 409 `project_not_open` with the state, no desk row", async (state) => {
    const project = await seed({ state });
    const res = await activate(project.id);
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ status: 409, code: "project_not_open", state });
    expect(await deskCount()).toBe(0);
  });

  it("refuses when the project is closed between the check and the insert (409 `project_not_open`, no row)", async () => {
    const project = await seed({ state: "active" });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));
    const close = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "project" WHERE "id" = ${project.id} FOR UPDATE`;
        await tx.project.update({ where: { id: project.id }, data: { state: "closed" } });
        locked();
        await held;
      },
      { timeout: 10_000 },
    );
    await lockTaken;
    const pending = activate(project.id);
    await Bun.sleep(200);
    release();
    await close;
    const res = await pending;
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ code: "project_not_open", state: "closed" });
    expect(await deskCount()).toBe(0);
  });

  it("two concurrent activations: one 201, one 409 `desk_exists`, one desk", async () => {
    const project = await seed();
    const answers = await Promise.all([activate(project.id), activate(project.id)]);
    expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(answers.find((res) => res.status === 409)?.json).toMatchObject({ code: "desk_exists" });
    expect(await deskCount()).toBe(1);
  });
});

describe("POST /projects/{id}/desk: the refusals, in the plan's order (R-N2)", () => {
  it("a desk that exists: 409 `desk_exists`, before every later check", async () => {
    const project = await seed({ state: "closed" });
    await seedDesk(project.id);
    const res = await activate(project.id, { defaultAssigneeId: "user-nobody" });
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ code: "desk_exists" });
  });

  it("an internal project (AC-1.4): 422 `internal_project`, before `project_not_open`, nothing written", async () => {
    const project = await seed({ type: "internal", companyId: null, state: "closed" });
    const res = await activate(project.id);
    expect(res.status).toBe(422);
    expect(res.json).toMatchObject({ status: 422, code: "internal_project" });
    expect(await deskCount()).toBe(0);
  });

  it("a person not on the project: 422 `assignee_not_on_project`, nothing written", async () => {
    const project = await seed();
    const res = await activate(project.id, { defaultAssigneeId: "user-stranger" });
    expect(res.status).toBe(422);
    expect(res.json).toMatchObject({ code: "assignee_not_on_project" });
    expect(await deskCount()).toBe(0);
  });

  it("an attached team that cannot be read: 503 `teams_unavailable`, never `assignee_not_on_project`", async () => {
    const project = await seed();
    await attachTeam(project.id, makeTeam({ members: [{ id: "user-tm", appAccess: true }] }).id);
    teamsAuth.down = true;
    const res = await activate(project.id, { defaultAssigneeId: "user-tm" });
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ code: "teams_unavailable" });
    expect(await deskCount()).toBe(0);
  });

  it("without `project:manage` for any entity, an invalid body is 403 `forbidden`, not 400", async () => {
    const project = await seed();
    for (const body of [{}, { defaultAssigneeId: 3 }, { defaultAssigneeId: "user-pm-ch", extra: 1 }]) {
      const res = await activate(project.id, body, "viewer");
      expect({ body, status: res.status, code: res.json.code }).toEqual({ body, status: 403, code: "forbidden" });
    }
    expect(await deskCount()).toBe(0);
  });

  it("with `project:manage` for the other entity only: an invalid body is 400, a valid one 403 `out_of_scope`", async () => {
    const project = await seed({ entity: "welld_it" });
    const invalid = await activate(project.id, {}, "pmCh");
    expect(invalid.status).toBe(400);
    expect(invalid.json).toMatchObject({ code: "validation_failed" });
    const valid = await activate(project.id, { defaultAssigneeId: "user-pm-ch" }, "pmCh");
    expect(valid.status).toBe(403);
    expect(valid.json).toMatchObject({ code: "out_of_scope" });
    expect(await deskCount()).toBe(0);
  });

  it("an unknown project: 404 carrying `project_not_found`, after the body and before the scope", async () => {
    const res = await activate("no-such-project");
    expect(res.status).toBe(404);
    expect(res.json).toMatchObject({ status: 404, code: "project_not_found" });
    expect((await activate("no-such-project", {})).status).toBe(400);
  });

  it("is refused 401 without a token and 403 `forbidden` without `projects:access`", async () => {
    const project = await seed();
    expect((await activate(project.id, undefined, null)).status).toBe(401);
    const res = await activate(project.id, { defaultAssigneeId: "user-pm-ch" }, "outsider");
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ code: "forbidden" });
  });
});

describe("GET /projects/{id}/desk", () => {
  it("reads the desk with its ETag, to any holder of `projects:access`; `may.manage` follows the caller's scope", async () => {
    const project = await seed();
    const desk = await seedDesk(project.id);
    for (const [persona, manage] of [
      ["viewer", false],
      ["pmCh", true],
      ["salesIt", false],
      ["admin", true],
    ] as const) {
      const res = await read(project.id, persona);
      expect({ persona, status: res.status }).toEqual({ persona, status: 200 });
      expect(res.headers.get("ETag")).toBe('"1"');
      expect(res.json).toMatchObject({ id: desk.id, projectId: project.id, active: true, version: 1, may: { manage } });
    }
    expect((await read(project.id, "outsider")).status).toBe(403);
  });

  it("lists the current guests only, by label, with their address and name", async () => {
    const project = await seed();
    const desk = await seedDesk(project.id);
    const g = (email: string) => db.deskGuest.create({ data: { email } });
    const [b, a, gone] = [await g("b@client.test"), await g("a@client.test"), await g("gone@client.test")];
    await db.serviceDeskEntry.createMany({
      data: [
        { deskId: desk.id, guestId: b.id, addedById: "user-pm-ch" },
        { deskId: desk.id, guestId: a.id, name: "Zed", addedById: "user-pm-ch" },
        { deskId: desk.id, guestId: gone.id, addedById: "user-pm-ch", removedAt: new Date() },
      ],
    });
    const res = await read(project.id);
    expect(res.json.guests.map((entry: { email: string }) => entry.email)).toEqual(["b@client.test", "a@client.test"]);
    expect(res.json.guests[1]).toMatchObject({ guestId: a.id, email: "a@client.test", name: "Zed" });
    expect(res.json.guests[0]).toMatchObject({ name: null });
  });

  it("a desk that is not there: 404 `desk_not_found`; a project that is not: 404 `project_not_found`", async () => {
    const project = await seed();
    const none = await read(project.id);
    expect(none.status).toBe(404);
    expect(none.json).toMatchObject({ code: "desk_not_found" });
    const missing = await read("no-such-project");
    expect(missing.status).toBe(404);
    expect(missing.json).toMatchObject({ code: "project_not_found" });
  });

  it("keeps a default assignee who left the project (AC-1.6): `onProject: false`, the stored id kept", async () => {
    const project = await seed({ projectManagerId: "user-pm-ch" });
    await db.projectMember.create({ data: { projectId: project.id, userId: "user-viewer" } });
    await seedDesk(project.id, { defaultAssigneeId: "user-viewer" });
    expect((await read(project.id)).json.defaultAssignee).toMatchObject({ id: "user-viewer", onProject: true });
    await db.projectMember.deleteMany({ where: { projectId: project.id } });
    const res = await read(project.id);
    expect(res.status).toBe(200);
    expect(res.json.defaultAssignee).toEqual({ id: "user-viewer", name: "Name of user-viewer", onProject: false });
  });

  it("says `onProject: null` when an attached team cannot be read, and `true` for who is known to be on it", async () => {
    const project = await seed();
    await attachTeam(project.id, makeTeam({ members: [{ id: "user-tm", appAccess: true }] }).id);
    await seedDesk(project.id, { defaultAssigneeId: "user-tm" });
    teamsAuth.down = true;
    const res = await read(project.id);
    expect(res.status).toBe(200);
    expect(res.json.defaultAssignee).toMatchObject({ id: "user-tm", onProject: null });
    await db.serviceDesk.update({ where: { projectId: project.id }, data: { defaultAssigneeId: "user-pm-ch" } });
    expect((await read(project.id)).json.defaultAssignee).toMatchObject({ onProject: true });
  });

  it("is a read on a closed project too", async () => {
    const project = await seed({ state: "cancelled" });
    await seedDesk(project.id, { active: false, deactivatedAt: new Date() });
    const res = await read(project.id);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ active: false });
    expect(typeof res.json.deactivatedAt).toBe("string");
  });
});
