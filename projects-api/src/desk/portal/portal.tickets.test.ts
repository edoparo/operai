/**
 * A guest reads their desk's tickets (specs/20261221-service-desk-portal T11; AC-4.1..4.5, AC-5.9, AC-6.8; plan § "portal
 * API", R-A1, R-G2, R-G3): the list, one ticket and a download link, against a fake activities-api that answers as the real
 * routes do (test-support/activitiesFake.ts), with the real database for the guest, the desk and the list. Made-up data only.
 */

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { activities, authSystem, fakeFile, seedTicket } from "../../test-support/world";
import {
  captureLogs,
  db,
  listGuest,
  portal,
  removeEntry,
  resetPortalWorld,
  seedDesk,
  sessionFor,
} from "../../test-support/portal";

const { openDeskTicket, setDeskTicketSettingsForTests } = await import("../deskTickets");

const TESS = "tess@client.test";
const UGO = "ugo@client.test";

beforeEach(async () => {
  await resetPortalWorld();
  setDeskTicketSettingsForTests({ timeoutMs: 60 });
});
afterEach(() => setDeskTicketSettingsForTests(null));

/** A desk with Tess (named "Tess Client" on it) and Ugo (no name), and Tess signed in. */
async function world() {
  const { project, desk } = await seedDesk();
  const tess = await listGuest(desk.id, TESS);
  const ugo = await listGuest(desk.id, UGO);
  await db.serviceDeskEntry.update({ where: { deskId_guestId: { deskId: desk.id, guestId: tess.id } }, data: { name: "Tess Client" } });
  return { project, desk, tess, ugo, cookie: await sessionFor(tess.id) };
}

const TESS_OWNER = { kind: "guest", name: "Tess Client", email: TESS };
const UGO_OWNER = { kind: "guest", name: null, email: UGO };

const tickets = (deskId: string) => `/portal/v1/desks/${deskId}/tickets`;
const list = (deskId: string, cookie: string | null, query = "") => portal("GET", `${tickets(deskId)}${query}`, { cookie });
const read = (deskId: string, ticketId: string, cookie: string | null) => portal("GET", `${tickets(deskId)}/${ticketId}`, { cookie });
const link = (deskId: string, ticketId: string, fileId: string, cookie: string | null) =>
  portal("GET", `${tickets(deskId)}/${ticketId}/files/${fileId}/url`, { cookie });

const titles = (res: { json: { items: { title: string }[] } }) => res.json.items.map((item) => item.title);
const at = (minute: number) => `2026-12-23T10:${String(minute).padStart(2, "0")}:00.000Z`;

const DOC = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "It does not open." }] }] };

/** A refusal without what differs by nature: the path asked. */
const body = (res: { status: number; json: Record<string, unknown> }) => {
  const { instance: _instance, ...rest } = res.json;
  return { status: res.status, ...rest };
};

describe("the list of a desk's tickets (AC-4.1)", () => {
  it("holds every ticket of the desk, whoever opened it, and none of another project", async () => {
    const { project, desk, tess, ugo, cookie } = await world();
    const mine = seedTicket({ projectId: project.id, ownerGuestId: tess.id, title: "Mine", createdAt: at(1), byService: true });
    const theirs = seedTicket({ projectId: project.id, ownerGuestId: ugo.id, title: "Another guest's", createdAt: at(2), byService: true, state: "in_progress" });
    const colleagues = seedTicket({ projectId: project.id, ownerGuestId: ugo.id, title: "Opened by wellD", createdAt: at(3), state: "done" });
    // As the webhook does: no session, the same path.
    const webhook = await openDeskTicket(desk, { ownerGuestId: tess.id, title: "Opened by an application" });
    const other = await seedDesk({ name: "Somebody else's" });
    seedTicket({ projectId: other.project.id, ownerGuestId: tess.id, title: "Not of this desk" });

    const res = await list(desk.id, cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json).toEqual({
      items: [
        { id: colleagues.id, title: "Opened by wellD", state: "done", openedAt: at(3), owner: UGO_OWNER },
        { id: theirs.id, title: "Another guest's", state: "in_progress", openedAt: at(2), owner: UGO_OWNER },
        { id: mine.id, title: "Mine", state: "open", openedAt: at(1), owner: TESS_OWNER },
        { id: webhook.ticket.id, title: "Opened by an application", state: "open", openedAt: "2026-12-23T10:00:00.000Z", owner: TESS_OWNER },
      ],
      nextCursor: null,
    });
  });

  it("asks activities-api for the desk's own project, as the service, once", async () => {
    const { project, desk, cookie } = await world();
    // Nothing the request names chooses the project.
    expect((await list(desk.id, cookie, "?projectId=another-project&hostId=x")).json).toEqual({ items: [], nextCursor: null });
    expect(activities.requests).toHaveLength(1);
    const sent = activities.requests[0]!;
    expect([sent.method, sent.path, sent.redirect]).toEqual(["GET", "/system/v1/desk-tickets", "manual"]);
    expect(sent.authorization).toStartWith("Bearer ");
    expect(sent.query).toEqual({ projectId: project.id, limit: "50" });
  });

  it("`state=open` is what is not done, `state=done` what is (AC-4.2)", async () => {
    const { project, desk, tess, cookie } = await world();
    for (const [minute, state] of [[1, "open"], [2, "in_progress"], [3, "done"]] as const) {
      seedTicket({ projectId: project.id, ownerGuestId: tess.id, title: state, state, createdAt: at(minute) });
    }
    expect(titles(await list(desk.id, cookie, "?state=open"))).toEqual(["in_progress", "open"]);
    expect(titles(await list(desk.id, cookie, "?state=done"))).toEqual(["done"]);
    expect(activities.requests.map((r) => r.query["state"])).toEqual(["open", "done"]);
  });

  it("pages by the cursor and the limit", async () => {
    const { project, desk, tess, cookie } = await world();
    for (const minute of [1, 2, 3]) seedTicket({ projectId: project.id, ownerGuestId: tess.id, title: `t${minute}`, createdAt: at(minute) });
    const first = await list(desk.id, cookie, "?state=open&limit=2");
    expect(titles(first)).toEqual(["t3", "t2"]);
    expect(typeof first.json.nextCursor).toBe("string");
    const second = await list(desk.id, cookie, `?state=open&limit=2&cursor=${first.json.nextCursor}`);
    expect(titles(second)).toEqual(["t1"]);
    expect(second.json.nextCursor).toBeNull();
  });

  it.each(["state=closed", "state=", "limit=0", "limit=51", "limit=x", "cursor=", `cursor=${"a".repeat(201)}`])(
    "refuses `%s` without asking activities-api",
    async (query) => {
      const { desk, cookie } = await world();
      const res = await list(desk.id, cookie, `?${query}`);
      expect([res.status, res.json.code]).toEqual([400, "validation_failed"]);
      expect(activities.requests).toHaveLength(0);
    },
  );

  it("passes on activities-api's refusal of a cursor it did not write", async () => {
    const { desk, cookie } = await world();
    const res = await list(desk.id, cookie, "?cursor=nonsense");
    expect([res.status, res.json.code, res.json.field]).toEqual([400, "validation_failed", "cursor"]);
    expect(res.text).not.toContain("activities-api's own words");
  });
});

describe("the owner of a ticket (AC-4.3, R-A1)", () => {
  async function ownerOf(ownerGuestId: (w: Awaited<ReturnType<typeof world>>) => Promise<string> | string) {
    const w = await world();
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: await ownerGuestId(w) });
    const one = await read(w.desk.id, ticket.id, w.cookie);
    const all = await list(w.desk.id, w.cookie);
    expect([one.status, all.status]).toEqual([200, 200]);
    expect(all.json.items[0].owner).toEqual(one.json.owner);
    return { owner: one.json.owner, text: one.text + all.text };
  }

  it("is the entry's name on this desk with the address", async () => {
    expect((await ownerOf((w) => w.tess.id)).owner).toEqual(TESS_OWNER);
  });

  it("is the address alone for an entry without a name", async () => {
    expect((await ownerOf((w) => w.ugo.id)).owner).toEqual(UGO_OWNER);
  });

  it("keeps the name of an owner since removed from the desk", async () => {
    const { owner } = await ownerOf(async (w) => {
      await removeEntry(w.desk.id, w.ugo.id);
      return w.ugo.id;
    });
    expect(owner).toEqual(UGO_OWNER);
  });

  it("takes the name from this desk, never from another desk that lists the same guest", async () => {
    const { owner, text } = await ownerOf(async (w) => {
      const other = await seedDesk({ name: "Other" });
      await listGuest(other.desk.id, UGO);
      await db.serviceDeskEntry.update({ where: { deskId_guestId: { deskId: other.desk.id, guestId: w.ugo.id } }, data: { name: "Ugo elsewhere" } });
      return w.ugo.id;
    });
    expect(owner).toEqual(UGO_OWNER);
    expect(text).not.toContain("Ugo elsewhere");
  });

  it("is `former` for an erased guest, with nothing of theirs, even where a name was left behind", async () => {
    const { owner, text } = await ownerOf(async (w) => {
      await db.serviceDeskEntry.update({ where: { deskId_guestId: { deskId: w.desk.id, guestId: w.ugo.id } }, data: { name: "Left behind" } });
      await db.deskGuest.update({ where: { id: w.ugo.id }, data: { email: null, erasedAt: new Date() } });
      return w.ugo.id;
    });
    expect(owner).toEqual({ kind: "former" });
    expect(text).not.toContain("Left behind");
  });

  it("is `unknown`, never `former` and never an address read elsewhere, where this desk has no entry", async () => {
    const { owner, text } = await ownerOf(async () => {
      const other = await seedDesk({ name: "Other" });
      const stranger = await listGuest(other.desk.id, "stranger@client.test");
      return stranger.id;
    });
    expect(owner).toEqual({ kind: "unknown" });
    expect(text).not.toContain("stranger@client.test");
  });

  it("is `unknown` for an id that is no guest at all", async () => {
    expect((await ownerOf(() => "guest-nowhere")).owner).toEqual({ kind: "unknown" });
  });

  it("is never made up when the list cannot be read: 500, and nothing of the database's own words in the log", async () => {
    const w = await world();
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: w.ugo.id });
    // The owner's read alone selects the entry's name: without the column it fails and the gate's read does not.
    await db.$executeRawUnsafe(`ALTER TABLE service_desk_entry RENAME COLUMN name TO name_away`);
    try {
      for (const ask of [() => list(w.desk.id, w.cookie), () => read(w.desk.id, ticket.id, w.cookie)]) {
        const { result, lines } = await captureLogs(ask);
        expect(result.status).toBe(500);
        expect(result.headers.get("cache-control")).toBe("no-store");
        expect(result.text).not.toContain("unknown");
        expect(lines).toContain("A guest read or write failed (P2022)");
        expect(lines).not.toContain("service_desk_entry");
        expect(lines + result.text).not.toContain(UGO);
      }
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE service_desk_entry RENAME COLUMN name_away TO name`);
    }
  });
});

const TICKET_KEYS = ["description", "editable", "files", "id", "mine", "openedAt", "owner", "state", "title"];
const FILE_KEYS = ["id", "kind", "name", "removable", "size", "type", "uploadedAt"];

describe("one ticket (AC-4.3, AC-4.4)", () => {
  it("holds its title, description, stored files, state, owner and date", async () => {
    const { project, desk, tess, cookie } = await world();
    const guests = fakeFile({ kind: "image", name: "screen.png", type: "image/png", size: 1200 });
    const colleagues = fakeFile({ uploadedByGuest: false, name: "answer.pdf" });
    const pending = fakeFile({ status: "pending", name: "never-arrived.pdf" });
    const ticket = seedTicket({ projectId: project.id, ownerGuestId: tess.id, title: "Broken", description: DOC, files: [guests, colleagues, pending] });

    const res = await read(desk.id, ticket.id, cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.json).toEqual({
      id: ticket.id,
      title: "Broken",
      state: "open",
      openedAt: ticket.createdAt,
      owner: TESS_OWNER,
      description: DOC,
      files: [
        { id: guests.id, kind: "image", name: "screen.png", type: "image/png", size: 1200, uploadedAt: guests.uploadedAt, removable: true },
        { id: colleagues.id, kind: "attachment", name: "answer.pdf", type: "application/pdf", size: 3, uploadedAt: colleagues.uploadedAt, removable: false },
      ],
      mine: true,
      editable: true,
    });
    expect(activities.requests[0]!.path).toBe(`/system/v1/desk-tickets/${ticket.id}`);
    expect(activities.requests[0]!.query).toEqual({ projectId: project.id });
  });

  it("carries no member of the inside of Operai, whatever activities-api sends (the key sets)", async () => {
    const { desk, tess, cookie } = await world();
    const inside = { assigneeUserId: "user-inside", participants: ["user-inside"], dueDate: "2027-01-01", blockedBy: ["task-inside"], startedBy: "user-inside", projectId: "project-inside" };
    const file = { id: "f-1", kind: "attachment", name: "a.pdf", type: "application/pdf", size: 3, uploadedAt: at(1), uploadedByGuest: true };
    const ticket = { id: "t-1", title: "x", state: "open", createdAt: at(1), ownerGuestId: tess.id, description: null };
    activities.script.push({ reply: { status: 200, body: { ...ticket, ...inside, files: [{ ...file, uploadedBy: { id: "user-inside" } }] } } });
    const one = await read(desk.id, "t-1", cookie);
    expect(Object.keys(one.json).sort()).toEqual(TICKET_KEYS);
    expect(Object.keys(one.json.files[0]).sort()).toEqual(FILE_KEYS);

    const { description: _description, ...summary } = ticket;
    activities.script.push({ reply: { status: 200, body: { items: [{ ...summary, ...inside }], nextCursor: null, total: 9 } } });
    const all = await list(desk.id, cookie);
    expect(Object.keys(all.json).sort()).toEqual(["items", "nextCursor"]);
    expect(Object.keys(all.json.items[0]).sort()).toEqual(["id", "openedAt", "owner", "state", "title"]);
    expect(one.text + all.text).not.toContain("inside");
  });

  /** What Tess may do with a ticket of her desk: own or Ugo's, in a state, on a project in a state. */
  async function offered(owner: "tess" | "ugo", state: "open" | "in_progress" | "done", project: "active" | "on_hold" | "closed" | "cancelled" = "active") {
    const w = await world();
    if (project !== "active") {
      await db.project.update({ where: { id: w.project.id }, data: { state: project, ...(project === "on_hold" ? { stateBeforeHold: "active" } : {}) } });
    }
    const files = [fakeFile(), fakeFile({ uploadedByGuest: false })];
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: w[owner].id, state, files });
    const res = await read(w.desk.id, ticket.id, w.cookie);
    expect(res.status).toBe(200);
    return { mine: res.json.mine, editable: res.json.editable, removable: res.json.files.map((f: { removable: boolean }) => f.removable) };
  }

  it("is editable, and a guest's file removable, only on the caller's own open ticket of an open project (R-G3)", async () => {
    expect(await offered("tess", "open")).toEqual({ mine: true, editable: true, removable: [true, false] });
  });

  it.each([
    ["tess", "in_progress", "active"],
    ["tess", "done", "active"],
    ["tess", "open", "closed"],
    ["tess", "open", "cancelled"],
  ] as const)("is read-only for its owner: %s, %s, project %s", async (owner, state, project) => {
    expect(await offered(owner, state, project)).toEqual({ mine: true, editable: false, removable: [false, false] });
  });

  it("stays editable while the project is on hold", async () => {
    expect(await offered("tess", "open", "on_hold")).toEqual({ mine: true, editable: true, removable: [true, false] });
  });

  it("is read-only for a guest who does not own it", async () => {
    expect(await offered("ugo", "open")).toEqual({ mine: false, editable: false, removable: [false, false] });
  });
});

describe("what a guest asks for and may not see (AC-4.5, AC-6.8)", () => {
  it("another desk's ticket and no ticket at all are the same 404, byte for byte", async () => {
    const { desk, tess, cookie } = await world();
    const other = await seedDesk({ name: "Somebody else's" });
    const foreign = seedTicket({ projectId: other.project.id, ownerGuestId: tess.id, files: [fakeFile()] });
    const fileId = foreign.files[0]!.id;
    const nothing = crypto.randomUUID();

    const theirs = await read(desk.id, foreign.id, cookie);
    const none = await read(desk.id, nothing, cookie);
    expect(theirs.status).toBe(404);
    expect(theirs.json).toMatchObject({ code: "ticket_not_found", detail: "Ticket not found" });
    expect(theirs.text.replaceAll(foreign.id, nothing)).toBe(none.text);
    expect([...theirs.headers]).toEqual([...none.headers]);

    const theirFile = await link(desk.id, foreign.id, fileId, cookie);
    const noFile = await link(desk.id, nothing, fileId, cookie);
    expect(theirFile.json.code).toBe("ticket_not_found");
    expect(theirFile.text.replaceAll(foreign.id, nothing)).toBe(noFile.text);
  });

  /** Ids activities-api refuses by their shape, and ones that would change the address it is asked at. */
  const BAD_IDS = ["a".repeat(65), "%00", "a%00b", "a.b", "a%20b", "a%2Fb", "%252E%252E", "a%3FprojectId%3Dx", "a%23b"];

  it.each(BAD_IDS)("an id of the shape `%s` is the same 404 as an unknown one, and is not asked about", async (bad) => {
    const { project, desk, tess, cookie } = await world();
    const ticket = seedTicket({ projectId: project.id, ownerGuestId: tess.id });
    const unknown = await read(desk.id, "unknown", cookie);
    const unknownFile = await link(desk.id, ticket.id, "unknown", cookie);
    activities.requests = [];

    expect(body(await read(desk.id, bad, cookie))).toEqual(body(unknown));
    expect(body(await link(desk.id, bad, "unknown", cookie))).toEqual(body(unknown));
    expect(body(await link(desk.id, ticket.id, bad, cookie))).toEqual(body(unknownFile));
    expect(activities.requests).toHaveLength(0);
    expect(unknownFile.json).toMatchObject({ status: 404, code: "file_not_found", detail: "File not found" });
  });

  it("a ticket wellD deleted is gone from the list and from its address", async () => {
    const { project, desk, tess, cookie } = await world();
    const ticket = seedTicket({ projectId: project.id, ownerGuestId: tess.id, title: "Deleted soon" });
    expect(titles(await list(desk.id, cookie))).toEqual(["Deleted soon"]);
    const never = await read(desk.id, "never-was", cookie);
    activities.tickets.delete(ticket.id);
    expect(titles(await list(desk.id, cookie))).toEqual([]);
    expect(body(await read(desk.id, ticket.id, cookie))).toEqual(body(never));
  });

  const everyRead = (deskId: string, ticketId: string, fileId: string, cookie: string | null) => [
    list(deskId, cookie),
    read(deskId, ticketId, cookie),
    link(deskId, ticketId, fileId, cookie),
  ];

  async function withTicket() {
    const w = await world();
    const file = fakeFile();
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: w.tess.id, files: [file] });
    return { ...w, ask: (deskId = w.desk.id, cookie: string | null = w.cookie) => Promise.all(everyRead(deskId, ticket.id, file.id, cookie)) };
  }

  const refused = (answers: { status: number; json: { code: string } }[]) => answers.map((a) => [a.status, a.json.code]);
  const all = (status: number, code: string) => [[status, code], [status, code], [status, code]];

  it("without a session: 401 on every read, and activities-api is not asked", async () => {
    const { ask } = await withTicket();
    expect(refused(await ask(undefined, null))).toEqual(all(401, "sign_in_required"));
    expect(activities.requests).toHaveLength(0);
  });

  it("removed from the desk, or the desk deactivated: 404 `desk_not_found` from the next request (AC-1.7, AC-2.5)", async () => {
    const removed = await withTicket();
    expect((await removed.ask()).map((a) => a.status)).toEqual([200, 200, 200]);
    activities.requests = [];
    await removeEntry(removed.desk.id, removed.tess.id);
    expect(refused(await removed.ask())).toEqual(all(404, "desk_not_found"));
    await db.serviceDeskEntry.update({ where: { deskId_guestId: { deskId: removed.desk.id, guestId: removed.tess.id } }, data: { removedAt: null } });
    await db.serviceDesk.update({ where: { id: removed.desk.id }, data: { active: false } });
    expect(refused(await removed.ask())).toEqual(all(404, "desk_not_found"));
    expect(activities.requests).toHaveLength(0);
  });

  it("a desk the guest is not on is the same 404 as one that does not exist, and nothing is asked", async () => {
    const { ask } = await withTicket();
    const other = await seedDesk({ name: "Somebody else's" });
    await listGuest(other.desk.id, "vera@client.test");
    const theirs = await ask(other.desk.id);
    const none = await ask("no-such-desk");
    expect(refused(theirs)).toEqual(all(404, "desk_not_found"));
    expect(theirs.map(body)).toEqual(none.map(body));
    expect(activities.requests).toHaveLength(0);
  });

  it("an erased guest: 401", async () => {
    const { ask, tess } = await withTicket();
    await db.deskGuest.update({ where: { id: tess.id }, data: { email: null, erasedAt: new Date() } });
    expect(refused(await ask())).toEqual(all(401, "sign_in_required"));
    expect(activities.requests).toHaveLength(0);
  });
});

describe("a closed or cancelled project (AC-5.9, R-G2)", () => {
  it("is still read, and says no more than that it takes no new ticket, the same for both", async () => {
    const answers = [];
    for (const state of ["closed", "cancelled"] as const) {
      await resetPortalWorld();
      const { project, desk, tess, cookie } = await world();
      await db.project.update({ where: { id: project.id }, data: { state } });
      const file = fakeFile();
      seedTicket({ id: "ticket-1", projectId: project.id, ownerGuestId: tess.id, files: [{ ...file, id: "file-1" }] });
      const me = await portal("GET", "/portal/v1/me", { cookie });
      const all = await list(desk.id, cookie);
      const one = await read(desk.id, "ticket-1", cookie);
      const url = await link(desk.id, "ticket-1", "file-1", cookie);
      expect([me.status, all.status, one.status, url.status]).toEqual([200, 200, 200, 200]);
      expect(me.json.desks).toEqual([{ id: desk.id, name: "Acme portal", acceptsTickets: false }]);
      answers.push([me.text.replaceAll(desk.id, "desk"), all.text, one.text, url.text]);
    }
    expect(answers[0]).toEqual(answers[1]!);
  });
});

describe("a download link", () => {
  async function withFiles() {
    const w = await world();
    const stored = fakeFile();
    const colleagues = fakeFile({ uploadedByGuest: false });
    const pending = fakeFile({ status: "pending" });
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: w.ugo.id, files: [stored, colleagues, pending] });
    return { ...w, ticket, stored, colleagues, pending };
  }

  it("is a url and its expiry, for any stored file of a ticket of the desk", async () => {
    const { project, desk, cookie, ticket, stored, colleagues } = await withFiles();
    for (const file of [stored, colleagues]) {
      const res = await link(desk.id, ticket.id, file.id, cookie);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.json).toEqual({
        url: `http://bucket.test/activities/activities/${ticket.id}/${file.id}?X-Amz-Signature=fake`,
        expiresAt: "2026-12-23T10:01:00.000Z",
      });
    }
    expect(activities.requests[0]!.path).toBe(`/system/v1/desk-tickets/${ticket.id}/files/${stored.id}/url`);
    expect(activities.requests[0]!.query).toEqual({ projectId: project.id });
  });

  it("is 404 `file_not_found` for a file that is not stored or not this ticket's", async () => {
    const { project, desk, cookie, ticket, pending, tess } = await withFiles();
    const elsewhere = seedTicket({ projectId: project.id, ownerGuestId: tess.id, files: [fakeFile()] });
    for (const id of [pending.id, elsewhere.files[0]!.id, "no-such-file"]) {
      const res = await link(desk.id, ticket.id, id, cookie);
      expect([res.status, res.json.code]).toEqual([404, "file_not_found"]);
    }
  });

  it.each(["storage_unconfigured", "storage_unavailable"])("says files cannot be read now on %s", async (code) => {
    const { desk, cookie, ticket, stored } = await withFiles();
    activities.script.push({ reply: { status: 503, body: { code } } });
    const res = await link(desk.id, ticket.id, stored.id, cookie);
    expect([res.status, res.json.code]).toEqual([503, "storage_unavailable"]);
  });
});

describe("a read that fails is never an empty list, an empty ticket or a 404", () => {
  async function asks() {
    const w = await world();
    const file = fakeFile();
    const ticket = seedTicket({ projectId: w.project.id, ownerGuestId: w.tess.id, files: [file] });
    return [
      () => list(w.desk.id, w.cookie),
      () => read(w.desk.id, ticket.id, w.cookie),
      () => link(w.desk.id, ticket.id, file.id, w.cookie),
    ];
  }

  const FAILURES = [
    ["a 500", { reply: { status: 500 } }],
    ["a maintenance 503", { reply: { status: 503, body: { code: "maintenance" } } }],
    ["a 404 without a code, as from a route that is not there", { reply: { status: 404 } }],
    ["a redirect", { reply: { status: 302 } }],
    ["a 200 that is not JSON", { reply: { status: 200, raw: "<html></html>" } }],
    ["a 200 of another shape", { reply: { status: 200, body: { items: "none" } } }],
    ["no answer before the deadline", { lost: "hang", written: false }],
    ["a broken connection", { lost: "broken", written: false }],
    ["an answer cut in the middle", { lost: "cut", written: false }],
  ] as const;

  it.each(FAILURES)("%s: 503 `tickets_unavailable` after one send", async (_name, step) => {
    for (const ask of await asks()) {
      activities.requests = [];
      activities.script.push(step);
      const res = await ask();
      expect([res.status, res.json.code]).toEqual([503, "tickets_unavailable"]);
      expect(res.json).not.toHaveProperty("items");
      expect(res.text).not.toContain("activities-api");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(activities.requests).toHaveLength(1);
    }
  });

  it("a refused service token is `desk_unconfigured`", async () => {
    for (const ask of await asks()) {
      activities.script.push({ reply: { status: 401 } });
      const res = await ask();
      expect([res.status, res.json.code]).toEqual([503, "desk_unconfigured"]);
    }
  });

  it.each([{ baseUrl: undefined }, { tokens: null }])("without a setting (%o) is `desk_unconfigured`, before any call", async (over) => {
    const prepared = await asks();
    setDeskTicketSettingsForTests(over);
    for (const ask of prepared) {
      const res = await ask();
      expect([res.status, res.json.code]).toEqual([503, "desk_unconfigured"]);
    }
    expect(activities.requests).toHaveLength(0);
  });

  it("a token that cannot be minted is `tickets_unavailable`", async () => {
    const prepared = await asks();
    setDeskTicketSettingsForTests({ tokens: { getToken: () => Promise.reject(new TypeError("auth down")), invalidate: () => {} } });
    authSystem.tokenCalls = 0;
    for (const ask of prepared) {
      const res = await ask();
      expect([res.status, res.json.code]).toEqual([503, "tickets_unavailable"]);
    }
    expect(activities.requests).toHaveLength(0);
  });
});
