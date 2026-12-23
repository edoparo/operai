/**
 * What a signed-in guest may write in an hour (specs/20261221-service-desk-portal T12; D46, R-B6; plan § "portal API"):
 * 20 ticket creations, and 60 file declarations and renewed links together, per guest over all their desks. Against the fake
 * activities-api and the real database. Made-up data only.
 */

import { beforeEach, describe, expect, it } from "bun:test";
import { activities, fakeFile, seedTicket } from "../../test-support/world";
import {
  TEST_DESK_PORTAL_URL,
  captureLogs,
  db,
  listGuest,
  portal,
  resetPortalWorld,
  seedDesk,
  sessionFor,
} from "../../test-support/portal";

const { advanceGuestWriteLimitersForTests } = await import("../../lib/rateLimiter");

const HOUR_MS = 3_600_000;

beforeEach(resetPortalWorld);

async function world() {
  const { project, desk } = await seedDesk();
  const tess = await listGuest(desk.id, "tess@client.test");
  return { project, desk, tess, cookie: await sessionFor(tess.id) };
}

const decl = () => ({ fileId: crypto.randomUUID(), kind: "attachment", name: "a.pdf", type: "application/pdf", size: 3 });
const decls = (n: number) => Array.from({ length: n }, decl);

const tickets = (deskId: string) => `/portal/v1/desks/${deskId}/tickets`;
const create = (deskId: string, cookie: string, files = 0, over: Record<string, unknown> = {}) =>
  portal("POST", tickets(deskId), {
    cookie,
    body: { ticketId: crypto.randomUUID(), title: "t", ...(files > 0 ? { files: decls(files) } : {}), ...over },
  });
const addFile = (deskId: string, ticketId: string, cookie: string) =>
  portal("POST", `${tickets(deskId)}/${ticketId}/files`, { cookie, body: decl() });

/** `n` creations one after the other; their statuses. */
async function createMany(deskId: string, cookie: string, n: number, files = 0): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < n; i++) statuses.push((await create(deskId, cookie, files)).status);
  return statuses;
}
const times = (n: number, status: number) => Array.from({ length: n }, () => status);

/** The guest's one open ticket, with a declared file still pending. */
function pendingTicket(projectId: string, ownerGuestId: string) {
  const file = fakeFile({ status: "pending", declaredAtCreate: true });
  const ticket = seedTicket({ projectId, ownerGuestId, files: [file] });
  return { ticket, file };
}

describe("ticket creations (R-B6)", () => {
  it("20 in an hour; the 21st is 429 with its wait, and nothing is asked of activities-api", async () => {
    const { desk, cookie } = await world();
    expect(await createMany(desk.id, cookie, 20)).toEqual(times(20, 201));
    const asked = activities.requests.length;

    const { result: res, lines } = await captureLogs(() => create(desk.id, cookie));
    expect([res.status, res.json.code]).toEqual([429, "too_many_requests"]);
    const wait = Number(res.headers.get("retry-after"));
    expect(Number.isInteger(wait) && wait > 3500 && wait <= 3600).toBe(true);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(activities.requests).toHaveLength(asked);
    expect(activities.tickets.size).toBe(20);
    expect(lines).toContain("desk.write_limited scope=creations");
  });

  it("lets the portal read how long to wait", async () => {
    const { desk, cookie } = await world();
    await createMany(desk.id, cookie, 20);
    const res = await portal("POST", tickets(desk.id), {
      cookie,
      origin: TEST_DESK_PORTAL_URL,
      body: { ticketId: crypto.randomUUID(), title: "t" },
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("access-control-allow-origin")).toBe(TEST_DESK_PORTAL_URL);
    expect(res.headers.get("access-control-expose-headers")).toContain("Retry-After");
  });

  it("counts a retry of the same ticket too", async () => {
    const { desk, cookie } = await world();
    const ticketId = crypto.randomUUID();
    const answers = [];
    for (let i = 0; i < 21; i++) answers.push((await create(desk.id, cookie, 0, { ticketId })).status);
    expect(answers).toEqual([201, ...times(19, 200), 429]);
  });

  it("holds when they arrive together: 20 of 30, no more", async () => {
    const { desk, cookie } = await world();
    const statuses = (await Promise.all(Array.from({ length: 30 }, () => create(desk.id, cookie)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10);
    expect(activities.tickets.size).toBe(20);
  });

  it("is per guest over all their desks, and another guest is not affected", async () => {
    const { desk, tess, cookie } = await world();
    const other = await seedDesk({ name: "Second" });
    await listGuest(other.desk.id, "tess@client.test");
    const ugo = await listGuest(desk.id, "ugo@client.test");

    expect(await createMany(desk.id, cookie, 12)).toEqual(times(12, 201));
    expect(await createMany(other.desk.id, cookie, 9)).toEqual([...times(8, 201), 429]);
    expect((await create(desk.id, await sessionFor(ugo.id))).status).toBe(201);
    // And a second session of the same guest is the same guest.
    expect((await create(desk.id, await sessionFor(tess.id))).status).toBe(429);
  });

  it("opens again as the hour passes", async () => {
    const { desk, cookie } = await world();
    await createMany(desk.id, cookie, 20);
    advanceGuestWriteLimitersForTests(HOUR_MS - 60_000);
    const early = await create(desk.id, cookie);
    expect([early.status, Number(early.headers.get("retry-after")) <= 60]).toEqual([429, true]);
    advanceGuestWriteLimitersForTests(60_000);
    expect((await create(desk.id, cookie)).status).toBe(201);
  });
});

describe("file declarations and renewed links (R-B6)", () => {
  it("6 creations of 10 files, then not one file more, by any route", async () => {
    const { project, desk, tess, cookie } = await world();
    const { ticket, file } = pendingTicket(project.id, tess.id);
    expect(await createMany(desk.id, cookie, 6, 10)).toEqual(times(6, 201));
    const asked = activities.requests.length;

    const added = await addFile(desk.id, ticket.id, cookie);
    const renewed = await portal("POST", `${tickets(desk.id)}/${ticket.id}/files/${file.id}/upload`, { cookie });
    const created = await create(desk.id, cookie, 1);
    for (const res of [added, renewed, created]) {
      expect([res.status, res.json.code]).toEqual([429, "too_many_requests"]);
      expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(3500);
    }
    expect(activities.requests).toHaveLength(asked);
    // A creation with no file is still taken.
    expect((await create(desk.id, cookie)).status).toBe(201);
  });

  it("counts an added file and a renewed link against the same 60", async () => {
    const { project, desk, tess, cookie } = await world();
    const { ticket, file } = pendingTicket(project.id, tess.id);
    await createMany(desk.id, cookie, 5, 10);
    for (let i = 0; i < 5; i++) {
      expect((await portal("POST", `${tickets(desk.id)}/${ticket.id}/files/${file.id}/upload`, { cookie })).status).toBe(200);
    }
    for (let i = 0; i < 5; i++) expect((await addFile(desk.id, ticket.id, cookie)).status).toBe(201);
    expect((await addFile(desk.id, ticket.id, cookie)).status).toBe(429);
  });

  it("a creation that does not fit spends neither window", async () => {
    const { project, desk, tess, cookie } = await world();
    const { ticket } = pendingTicket(project.id, tess.id);
    await createMany(desk.id, cookie, 5, 10);
    await createMany(desk.id, cookie, 1, 5);
    // 55 files and 6 creations: ten more files do not fit.
    for (let i = 0; i < 3; i++) expect((await create(desk.id, cookie, 10)).status).toBe(429);
    // Exactly 14 creations and 5 files are left.
    for (let i = 0; i < 5; i++) expect((await addFile(desk.id, ticket.id, cookie)).status).toBe(201);
    expect(await createMany(desk.id, cookie, 15)).toEqual([...times(14, 201), 429]);
    // Refused by the creations' window: its files are not spent either.
    advanceGuestWriteLimitersForTests(HOUR_MS);
    await createMany(desk.id, cookie, 20);
    for (let i = 0; i < 3; i++) expect((await create(desk.id, cookie, 10)).status).toBe(429);
    expect(await Promise.all(Array.from({ length: 61 }, () => addFile(desk.id, ticket.id, cookie))).then((all) => all.filter((r) => r.status === 429).length)).toBe(1);
  });

  it("waits for both windows when both are full", async () => {
    const { desk, cookie } = await world();
    await createMany(desk.id, cookie, 14);
    advanceGuestWriteLimitersForTests(HOUR_MS / 2);
    await createMany(desk.id, cookie, 6, 10);
    // The creations free up in half an hour, the files only in a whole one.
    expect(Number((await create(desk.id, cookie, 1)).headers.get("retry-after"))).toBeGreaterThan(3500);
    expect(Number((await create(desk.id, cookie)).headers.get("retry-after"))).toBeLessThanOrEqual(1800);
  });

  it("does not count editing, confirming, removing or reading", async () => {
    const { project, desk, tess, cookie } = await world();
    const { ticket, file } = pendingTicket(project.id, tess.id);
    await createMany(desk.id, cookie, 6, 10);
    await createMany(desk.id, cookie, 14);
    activities.arrived.add(file.id);
    const base = `${tickets(desk.id)}/${ticket.id}`;
    expect((await portal("PATCH", base, { cookie, body: { title: "x" } })).status).toBe(200);
    expect((await portal("POST", `${base}/files/${file.id}/confirm`, { cookie })).status).toBe(200);
    expect((await portal("DELETE", `${base}/files/${file.id}`, { cookie })).status).toBe(204);
    expect((await portal("GET", base, { cookie })).status).toBe(200);
  });
});

describe("a refusal before the limits spends nothing", () => {
  it("a bad body, an unreadable id, another desk and a closed project", async () => {
    const { project, desk, tess, cookie } = await world();
    const { ticket } = pendingTicket(project.id, tess.id);
    const other = await seedDesk({ name: "Somebody else's" });
    for (let i = 0; i < 25; i++) {
      expect((await create(desk.id, cookie, 0, { title: "" })).status).toBe(400);
      expect((await create(other.desk.id, cookie)).status).toBe(404);
      expect((await portal("POST", `${tickets(desk.id)}/a.b/files`, { cookie, body: decl() })).status).toBe(404);
      expect((await portal("POST", `${tickets(desk.id)}/${ticket.id}/files/a.b/upload`, { cookie })).status).toBe(404);
    }
    await db.project.update({ where: { id: project.id }, data: { state: "closed" } });
    for (let i = 0; i < 25; i++) {
      expect((await create(desk.id, cookie, 10)).status).toBe(409);
      expect((await addFile(desk.id, ticket.id, cookie)).status).toBe(409);
    }
    await db.project.update({ where: { id: project.id }, data: { state: "active" } });
    expect(await createMany(desk.id, cookie, 6, 10)).toEqual(times(6, 201));
    expect(await createMany(desk.id, cookie, 14)).toEqual(times(14, 201));
  });

  it("a service that cannot be asked for want of a setting", async () => {
    const { desk, cookie } = await world();
    const { setDeskTicketSettingsForTests } = await import("../deskTickets");
    setDeskTicketSettingsForTests({ baseUrl: undefined });
    for (let i = 0; i < 25; i++) expect((await create(desk.id, cookie, 10)).json.code).toBe("desk_unconfigured");
    setDeskTicketSettingsForTests(null);
    expect(await createMany(desk.id, cookie, 6, 10)).toEqual(times(6, 201));
  });
});
