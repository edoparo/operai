/**
 * The desk-ticket routes (specs/20261221-service-desk-portal T5; plan § API contracts, § Test strategy): what
 * projects-api calls, as itself, for a guest of a service desk or an application. Real Postgres (`activities_test`)
 * and the ASSEMBLED app, so the body cap of `src/index.ts` is the real one; the service JWTs are signed with a key
 * whose JWKS is injected into the middleware, and the bucket is a fake.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { TEST_ISSUER } from "../test-support/testAuth";
import { app, bearerOf, call, db, env, hosts, makeProject, resetWorld } from "../test-support/world";
import { useFakeStorage, type FakeStorage } from "../test-support/storage";
import { __setDefaultJwksForTests } from "../auth/systemAuth.middleware";
import { setNotifierForTests, type NotifyEvent } from "../lib/notify";
import { renderNotification } from "../lib/notificationCopy";
import { setStorageForTests } from "../lib/storage";

if (!new URL(env.DATABASE_URL).pathname.endsWith("_test")) throw new Error("this file empties tables: the database name must end in _test");

const SERVICE_AUD = "operai-system-desk";
const KID = "svc-desk-kid";
const SCOPE = "desk-tickets.write";
const CALLER = "system:projects-api";
const BASE = "/system/v1/desk-tickets";

let signingKey: CryptoKey;
let previousJwks: ReturnType<typeof __setDefaultJwksForTests>;
let previousAudience: string | undefined;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  signingKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: KID, alg: "RS256", use: "sig" };
  previousJwks = __setDefaultJwksForTests(createLocalJWKSet({ keys: [jwk] }));
  previousAudience = env.SERVICE_AUDIENCE;
  env.SERVICE_AUDIENCE = SERVICE_AUD;
});
afterAll(() => {
  __setDefaultJwksForTests(previousJwks);
  if (previousAudience === undefined) delete env.SERVICE_AUDIENCE;
  else env.SERVICE_AUDIENCE = previousAudience;
});

let storage: FakeStorage;
const events: NotifyEvent[] = [];
beforeEach(async () => {
  await resetWorld();
  storage = useFakeStorage();
  events.length = 0;
  setNotifierForTests({ notify: async (e) => void events.push(e) });
});

const serviceJwt = (o: { sub?: string; scope?: string; aud?: string } = {}) =>
  new SignJWT({ scope: o.scope ?? SCOPE })
    .setProtectedHeader({ alg: "RS256", kid: KID })
    .setIssuedAt()
    .setIssuer(TEST_ISSUER)
    .setSubject(o.sub ?? CALLER)
    .setAudience(o.aud ?? SERVICE_AUD)
    .setExpirationTime("5m")
    .sign(signingKey);

/** A system request; `authorization` defaults to a valid projects-api credential, `null` sends none. */
async function sys(method: string, path: string, opts: { body?: unknown; raw?: string; authorization?: string | null } = {}) {
  const headers: Record<string, string> = {};
  const authorization = opts.authorization === undefined ? `Bearer ${await serviceJwt()}` : opts.authorization;
  if (authorization !== null) headers["Authorization"] = authorization;
  const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await app.request(path, { method, headers, ...(body !== undefined ? { body } : {}) });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, text, json: (text ? JSON.parse(text) : undefined) as any };
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

const PROJECT = "pr-desk";
const GUEST = "guest-1";

const doc = (...content: unknown[]) => ({ type: "doc", content });
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const image = (fileId: string) => ({ type: "image", attrs: { fileId, alt: null } });
/** Many short paragraphs: far longer as Postgres prints it than as JSON. */
const textDoc = (lines: number) => doc(...Array.from({ length: lines }, () => para("a line")));

let n = 0;
async function seedTicket(over: Record<string, unknown> = {}) {
  n++;
  return db.activity.create({
    data: {
      id: `ticket-${Date.now().toString(36)}-${n}`,
      kind: "operational",
      type: "task",
      hostApp: "projects",
      hostType: "project",
      hostId: PROJECT,
      subject: "Printer is offline",
      occurredAt: new Date("2026-12-01T09:00:00Z"),
      createdAt: new Date(Date.UTC(2026, 11, 1, 9, 0, n)),
      authorUserId: null,
      ticketGuestId: GUEST,
      assigneeUserId: "user-pm",
      ...over,
    } as never,
  });
}

const seedFile = (activityId: string, over: Record<string, unknown> = {}) => {
  const id = (over["id"] as string | undefined) ?? crypto.randomUUID();
  return db.activityFile.create({
    data: {
      id,
      activityId,
      kind: "attachment",
      status: "stored",
      fileName: "log.pdf",
      contentType: "application/pdf",
      sizeBytes: 2048,
      objectKey: `activities/${activityId}/${id}`,
      uploadedByGuestId: GUEST,
      storedAt: new Date("2026-12-01T09:05:00Z"),
      ...over,
    } as never,
  });
};

const get = (id: string, projectId = PROJECT) => sys("GET", `${BASE}/${id}?projectId=${projectId}`);
const list = (query = "") => sys("GET", `${BASE}?projectId=${PROJECT}${query}`);

// ─── The credential ──────────────────────────────────────────────────────────

describe("the credential", () => {
  const routes: Array<[string, string]> = [
    ["GET", `${BASE}?projectId=${PROJECT}`],
    ["GET", `${BASE}/t1?projectId=${PROJECT}`],
    ["PUT", `${BASE}/t1`],
    ["PATCH", `${BASE}/t1`],
  ];

  it("is one identical 401 for a user JWT, a wrong scope and another sub, on every route", async () => {
    const wrong = [
      await bearerOf("admin"),
      `Bearer ${await serviceJwt({ scope: "activities.write" })}`,
      `Bearer ${await serviceJwt({ sub: "system:crm-api" })}`,
    ];
    for (const [method, path] of routes) {
      const answers = new Set<string>();
      for (const authorization of wrong) {
        const res = await sys(method, path, { authorization, ...(method === "GET" ? {} : { body: {} }) });
        expect(res.status).toBe(401);
        answers.add(res.text);
      }
      expect(answers.size).toBe(1);
    }
  });
});

// ─── Reading ─────────────────────────────────────────────────────────────────

describe("GET one ticket (AC-4.4)", () => {
  it("answers exactly the ticket's members and its stored files, a colleague's uploader never named", async () => {
    const ticket = await seedTicket({ description: doc(para("It blinks red")), dueDate: new Date("2026-12-31") });
    await db.activityParticipant.create({ data: { activityId: ticket.id, userId: "user-member", createdBy: "user-pm" } });
    const mine = await seedFile(ticket.id, { createdAt: new Date("2026-12-01T09:01:00Z") });
    const theirs = await seedFile(ticket.id, { uploadedByGuestId: null, uploadedByUserId: "user-pm", createdAt: new Date("2026-12-01T09:02:00Z") });
    await seedFile(ticket.id, { status: "pending", storedAt: null });

    const res = await get(ticket.id);

    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(["createdAt", "description", "files", "id", "ownerGuestId", "state", "title"]);
    expect(res.json).toMatchObject({
      id: ticket.id,
      title: "Printer is offline",
      state: "open",
      ownerGuestId: GUEST,
      createdAt: ticket.createdAt.toISOString(),
      description: doc(para("It blinks red")),
    });
    expect(res.json.files.map((f: { id: string }) => f.id)).toEqual([mine.id, theirs.id]);
    for (const file of res.json.files) {
      expect(Object.keys(file).sort()).toEqual(["id", "kind", "name", "size", "type", "uploadedAt", "uploadedByGuest"]);
    }
    expect(res.json.files[0]).toEqual({
      id: mine.id,
      kind: "attachment",
      name: "log.pdf",
      type: "application/pdf",
      size: 2048,
      uploadedAt: "2026-12-01T09:05:00.000Z",
      uploadedByGuest: true,
    });
    expect(res.json.files[1].uploadedByGuest).toBe(false);
  });

  it("is 404 ticket_not_found for an internal task, another project's ticket and nothing at all, identically", async () => {
    const internal = await seedTicket({ ticketGuestId: null, authorUserId: "user-pm" });
    const elsewhere = await seedTicket({ hostId: "pr-other" });
    const answers = [];
    for (const id of [internal.id, elsewhere.id, "no-such-ticket"]) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(res.json.code).toBe("ticket_not_found");
      answers.push(res.text.replaceAll(id, "ID"));
    }
    expect(new Set(answers).size).toBe(1);
  });

  it("derives the state: started is in progress, completed is done even when started (AC-6.7)", async () => {
    const started = await seedTicket({ startedAt: new Date(), startedByUserId: "user-pm" });
    const done = await seedTicket({ startedAt: new Date(), startedByUserId: "user-pm", completedAt: new Date(), completedByUserId: "user-pm" });
    expect((await get(started.id)).json.state).toBe("in_progress");
    expect((await get(done.id)).json.state).toBe("done");
  });
});

describe("GET the list (AC-4.2)", () => {
  it("lists the project's tickets newest first, state=open with those in progress and state=done alone", async () => {
    const open = await seedTicket();
    const started = await seedTicket({ startedAt: new Date(), startedByUserId: "user-pm", ticketGuestId: "guest-2" });
    const done = await seedTicket({ completedAt: new Date(), completedByUserId: "user-pm", authorUserId: "user-pm" });
    await seedTicket({ ticketGuestId: null, authorUserId: "user-pm" });
    await seedTicket({ hostId: "pr-other" });

    const all = await list();
    expect(all.status).toBe(200);
    expect(all.json.nextCursor).toBeNull();
    expect(all.json.items.map((t: { id: string }) => t.id)).toEqual([done.id, started.id, open.id]);
    for (const item of all.json.items) expect(Object.keys(item).sort()).toEqual(["createdAt", "id", "ownerGuestId", "state", "title"]);
    expect((await list("&state=open")).json.items.map((t: { id: string }) => t.id)).toEqual([started.id, open.id]);
    expect((await list("&state=done")).json.items.map((t: { id: string }) => t.id)).toEqual([done.id]);
  });

  it("pages by cursor, ties on the creation time included, without a gap or a repeat", async () => {
    const at = new Date("2026-12-02T10:00:00.000Z");
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await seedTicket({ createdAt: i < 3 ? at : new Date(at.getTime() + i * 1000) })).id);

    const seen: string[] = [];
    let cursor: string | null = "";
    let pages = 0;
    while (cursor !== null && pages++ < 10) {
      const res: Awaited<ReturnType<typeof sys>> = await list(`&limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      expect(res.status).toBe(200);
      seen.push(...res.json.items.map((t: { id: string }) => t.id));
      cursor = res.json.nextCursor;
    }
    expect(pages).toBe(3);
    expect(seen.sort()).toEqual(ids.sort());
  });

  it("refuses a bad query with 400 validation_failed naming the member", async () => {
    const cursorOf = (text: string) => Buffer.from(text, "utf8").toString("base64url");
    const cases: Array<[string, string]> = [
      [`${BASE}`, "projectId"],
      [`${BASE}?projectId=a%00b`, "projectId"],
      [`${BASE}?projectId=${PROJECT}&state=all`, "state"],
      [`${BASE}?projectId=${PROJECT}&limit=51`, "limit"],
      [`${BASE}?projectId=${PROJECT}&limit=0`, "limit"],
      [`${BASE}?projectId=${PROJECT}&cursor=nonsense`, "cursor"],
      [`${BASE}?projectId=${PROJECT}&cursor=${cursorOf("+275760-09-13T00:00:00.000Z|x")}`, "cursor"],
      [`${BASE}?projectId=${PROJECT}&cursor=${cursorOf("2026-13-45T00:00:00.000Z|x")}`, "cursor"],
      [`${BASE}?projectId=${PROJECT}&cursor=${cursorOf("2026-12-01T00:00:00.000Z|a\u0000b")}`, "cursor"],
    ];
    for (const [path, field] of cases) {
      const res = await sys("GET", path);
      expect({ path, status: res.status, code: res.json.code, field: res.json.field }).toEqual({ path, status: 400, code: "validation_failed", field });
    }
  });
});

// ─── Opening a ticket ────────────────────────────────────────────────────────

const ASSIGNEE = "user-pm";
const newId = () => crypto.randomUUID();

const decl = (over: Record<string, unknown> = {}) => ({
  fileId: crypto.randomUUID(),
  kind: "attachment",
  name: "log.pdf",
  type: "application/pdf",
  size: 2048,
  ...over,
});
const shot = (over: Record<string, unknown> = {}) => decl({ kind: "image", name: "shot.png", type: "image/png", ...over });

const body = (over: Record<string, unknown> = {}) => ({
  projectId: PROJECT,
  projectLabel: "Smart meter rollout",
  title: "Printer is offline",
  ownerGuestId: GUEST,
  assigneeUserId: ASSIGNEE,
  ...over,
});

const put = (id: string, content: unknown) => sys("PUT", `${BASE}/${id}`, { body: content });
const counts = async () => [await db.activity.count(), await db.activityFile.count(), events.length, storage.posts.length];
const fieldOf = (upload: { fields: Record<string, string> }) => upload.fields["key"];

describe("PUT a new ticket (AC-5.1, AC-5.4)", () => {
  it("writes an open ticket of the guest with no author, assigned as asked, and its declared files", async () => {
    const id = newId();
    const picture = shot();
    const attachment = decl({ name: "../outside/log.pdf" });
    const description = doc(para("See the picture"), image(picture.fileId));

    const res = await put(id, body({ title: "  Printer is offline  ", description, files: [picture, attachment] }));

    expect(res.status).toBe(201);
    expect(Object.keys(res.json).sort()).toEqual(["ticket", "uploads"]);
    expect(Object.keys(res.json.ticket).sort()).toEqual(["createdAt", "description", "files", "id", "ownerGuestId", "state", "title"]);
    // Declared files are not there until confirmed.
    expect(res.json.ticket).toMatchObject({ id, title: "Printer is offline", state: "open", ownerGuestId: GUEST, description, files: [] });
    expect(res.json.uploads.map((u: { fileId: string }) => u.fileId)).toEqual([picture.fileId, attachment.fileId]);
    for (const upload of res.json.uploads) {
      expect(Object.keys(upload).sort()).toEqual(["expiresAt", "fields", "fileId", "url"]);
      expect(fieldOf(upload)).toBe(`activities/${id}/${upload.fileId}`);
      expect(Date.parse(upload.expiresAt)).toBeGreaterThan(Date.now());
    }
    expect(storage.posts.map((p) => [p.contentType, p.maxBytes])).toEqual([
      ["image/png", 10 * 1024 * 1024],
      ["application/pdf", 20 * 1024 * 1024],
    ]);

    const row = await db.activity.findUniqueOrThrow({ where: { id }, include: { files: { orderBy: { createdAt: "asc" } } } });
    expect(row).toMatchObject({
      kind: "operational",
      type: "task",
      hostApp: "projects",
      hostType: "project",
      hostId: PROJECT,
      subject: "Printer is offline",
      ticketGuestId: GUEST,
      authorUserId: null,
      assigneeUserId: ASSIGNEE,
      startedAt: null,
      completedAt: null,
      dueDate: null,
    });
    expect(row.files).toMatchObject([
      { id: picture.fileId, kind: "image", status: "pending", declaredAtCreate: true, uploadedByGuestId: GUEST, uploadedByUserId: null, sizeBytes: 2048 },
      { id: attachment.fileId, status: "pending", declaredAtCreate: true, fileName: "log.pdf", objectKey: `activities/${id}/${attachment.fileId}` },
    ]);
    // The system call asks no host: the caller decided who.
    expect(hosts.projects.resolves).toHaveLength(0);
  });

  it("tells the assignee, as the service desk in both languages, with nothing of the guest", async () => {
    await put(newId(), body());

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event).toMatchObject({ kind: "task_assigned", actorId: null, recipientIds: [ASSIGNEE] });
    const text = renderNotification(event.kind, event, event.actorName);
    expect(text.body).toBe("The service desk assigned you a task. Project: Smart meter rollout.");
    expect(text.it.body).toBe("Il service desk ti ha assegnato un'attività. Progetto: Smart meter rollout.");
    expect(text.href).toBe(`/projects/${PROJECT}`);
    expect(JSON.stringify([event, text])).not.toContain(GUEST);
  });

  it("takes a plain { text } as paragraphs, and keeps an empty description as none", async () => {
    const plain = await put(newId(), body({ description: { text: "First\r\n\r\nThird" } }));
    expect(plain.status).toBe(201);
    expect(plain.json.ticket.description).toEqual(doc(para("First"), { type: "paragraph" }, para("Third")));
    for (const description of [{ text: "" }, doc({ type: "paragraph" }), undefined]) {
      const res = await put(newId(), body({ description }));
      expect([res.status, res.json.ticket.description]).toEqual([201, null]);
    }
  });

  it("accepts an owner and a project name at their limits", async () => {
    const res = await put(newId(), body({ ownerGuestId: "g".repeat(64), projectLabel: "\u{1F600}".repeat(200) }));
    expect(res.status).toBe(201);
  });
});

describe("PUT refused: nothing is written and nobody is told", () => {
  const lone = "a\ud800b";

  it("answers 400 validation_failed with the member at fault", async () => {
    const same = shot();
    const cases: Array<[string, unknown]> = [
      ["title", body({ title: undefined })],
      ["title", body({ title: "   " })],
      ["title", body({ title: "x".repeat(201) })],
      ["title", body({ title: lone })],
      ["title", body({ title: "a\u0000b" })],
      ["description", body({ description: { text: lone } })],
      ["description", body({ description: { text: "a\u0000b" } })],
      ["description", body({ description: { text: 5 } })],
      ["description", body({ description: { text: "x", type: "doc" } })],
      ["description", body({ description: null })],
      ["description", body({ description: "plain" })],
      ["description", body({ description: doc({ type: "script", content: [] }) })],
      ["description", body({ description: doc(para(lone)) })],
      ["description", body({ description: { text: "x".repeat(130 * 1024) } })],
      ["description", body({ description: { text: "\n".repeat(90_000) } })],
      ["projectId", body({ projectId: lone })],
      ["projectLabel", body({ projectLabel: lone })],
      ["projectLabel", body({ projectLabel: "" })],
      ["ownerGuestId", body({ ownerGuestId: lone })],
      ["ownerGuestId", body({ ownerGuestId: "g".repeat(65) })],
      ["assigneeUserId", body({ assigneeUserId: lone })],
      ["assigneeUserId", body({ assigneeUserId: undefined })],
      ["files", body({ files: Array.from({ length: 11 }, () => decl()) })],
      ["files", body({ files: [same, { ...same }] })],
      ["files", body({ files: [decl({ fileId: "not-a-uuid" })] })],
      ["files", body({ files: [decl({ name: lone })] })],
      ["files", body({ files: [decl({ name: "" })] })],
      ["files", body({ files: [decl({ size: 0 })] })],
      ["files", body({ files: [decl({ declaredAtCreate: true })] })],
      ["", body({ dueDate: "2026-12-31" })],
    ];
    for (const [field, content] of cases) {
      const res = await put(newId(), content);
      expect({ field, status: res.status, code: res.json.code, got: res.json.field }).toEqual({ field, status: 400, code: "validation_failed", got: field });
      expect(res.text).not.toContain("plain");
    }
    const badId = await put("a%20b", body());
    expect([badId.status, badId.json.field]).toEqual([400, "id"]);
    expect(await counts()).toEqual([0, 0, 0, 0]);
  });

  it("refuses a file of a type or size a task does not take, and a picture the request does not declare", async () => {
    const attachment = decl();
    const cases: Array<[number, string, Record<string, unknown>]> = [
      [422, "file_type_not_allowed", { files: [shot({ type: "image/svg+xml" })] }],
      [422, "file_type_not_allowed", { files: [shot({ type: "application/pdf" })] }],
      [422, "file_type_not_allowed", { files: [decl({ type: "application/zip" })] }],
      [422, "file_too_large", { files: [shot({ size: 10 * 1024 * 1024 + 1 })] }],
      [422, "file_too_large", { files: [decl({ size: 20 * 1024 * 1024 + 1 })] }],
      [422, "image_not_found", { description: doc(image(crypto.randomUUID())) }],
      [422, "image_not_found", { description: doc(image(attachment.fileId)), files: [attachment] }],
    ];
    for (const [status, code, over] of cases) {
      const res = await put(newId(), body(over));
      expect({ status: res.status, code: res.json.code }).toEqual({ status, code });
    }
    expect((await put(newId(), body({ files: [shot({ type: "image/svg+xml" })] }))).json).toMatchObject({
      field: "type",
      allowed: ["image/png", "image/jpeg", "image/gif", "image/webp"],
    });
    expect((await put(newId(), body({ files: [decl({ size: 20 * 1024 * 1024 + 1 })] }))).json).toMatchObject({ field: "size", maxBytes: 20 * 1024 * 1024 });
    expect(await counts()).toEqual([0, 0, 0, 0]);
  });

  it("is 503 storage_unconfigured when files are declared and there is no bucket; without files it opens", async () => {
    setStorageForTests(null);
    const res = await put(newId(), body({ files: [decl()] }));
    expect([res.status, res.json.code]).toEqual([503, "storage_unconfigured"]);
    expect(await counts()).toEqual([0, 0, 0, 0]);
    expect((await put(newId(), body())).status).toBe(201);
  });
});

describe("PUT again (R-N2, R-G4)", () => {
  const content = () => {
    const picture = shot();
    const attachment = decl();
    return { picture, attachment, request: body({ description: doc(para("See"), image(picture.fileId)), files: [picture, attachment] }) };
  };
  const linked = (res: { json: { uploads: { fileId: string }[] } }) => res.json.uploads.map((u) => u.fileId);

  it("answers 200 with the same shape and new links for what is still pending, writes nothing, tells nobody", async () => {
    const id = newId();
    const { picture, attachment, request } = content();
    const first = await put(id, request);
    await db.activityFile.update({ where: { id: picture.fileId }, data: { status: "stored", storedAt: new Date() } });
    const before = await db.activity.findUniqueOrThrow({ where: { id } });

    // Neither the assignee nor the project's label is part of the comparison.
    const res = await put(id, { ...request, assigneeUserId: "user-member", projectLabel: "Renamed", title: " Printer is offline " });

    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(["ticket", "uploads"]);
    expect(res.json.ticket).toMatchObject({ id, title: "Printer is offline", description: first.json.ticket.description });
    expect(res.json.ticket.files.map((f: { id: string }) => f.id)).toEqual([picture.fileId]);
    expect(linked(res)).toEqual([attachment.fileId]);
    expect(await db.activity.findUniqueOrThrow({ where: { id } })).toEqual(before);
    expect(await db.activity.count()).toBe(1);
    expect(events).toHaveLength(1);
  });

  it("gives no link once the ticket is an hour old, and none for a file added later", async () => {
    const id = newId();
    const { picture, attachment, request } = content();
    await put(id, request);
    const later = await seedFile(id, { status: "pending", storedAt: null });
    const laterToo = await put(id, { ...request, files: [picture, attachment, decl({ fileId: later.id })] });
    expect(laterToo.status).toBe(200);
    expect(linked(laterToo)).toHaveLength(2);
    expect(linked(laterToo)).not.toContain(later.id);

    await db.activity.update({ where: { id }, data: { createdAt: new Date(Date.now() - 61 * 60 * 1000) } });
    const res = await put(id, request);
    expect([res.status, res.json.uploads]).toEqual([200, []]);
  });

  it("answers one identical 409 id_taken for other content and for an id that is anything else, changing nothing", async () => {
    const id = newId();
    const request = body({ description: doc(para("See")) });
    await put(id, request);
    const internal = await seedTicket({ ticketGuestId: null, authorUserId: "user-pm" });
    const anothers = await seedTicket({ ticketGuestId: "guest-2" });
    const colleagues = await seedTicket({ authorUserId: "user-pm" });
    const elsewhere = await seedTicket({ hostId: "pr-other" });
    const inUse = await seedFile(anothers.id);
    events.length = 0;
    const before = [await db.activity.findMany({ orderBy: { id: "asc" } }), await db.activityFile.count()];

    const attempts: Array<[string, unknown]> = [
      [id, { ...request, title: "Another title" }],
      [id, { ...request, description: doc(para("Other")) }],
      [id, { ...request, description: undefined }],
      [id, { ...request, ownerGuestId: "guest-2" }],
      [id, { ...request, projectId: "pr-other" }],
      [id, { ...request, files: [decl()] }],
      [internal.id, body()],
      [anothers.id, body()],
      [colleagues.id, body()],
      [elsewhere.id, body()],
      [newId(), body({ files: [decl({ fileId: inUse.id })] })],
    ];
    const answers = new Set<string>();
    for (const [target, attempt] of attempts) {
      const res = await put(target, attempt);
      expect([res.status, res.json.code]).toEqual([409, "id_taken"]);
      answers.add(res.text.replaceAll(target, "ID"));
    }
    expect(answers.size).toBe(1);
    expect([await db.activity.findMany({ orderBy: { id: "asc" } }), await db.activityFile.count()]).toEqual(before);
    expect(events).toHaveLength(0);
  });

  it("two at once make one ticket, one creation, one replay and one notification", async () => {
    for (let round = 0; round < 5; round++) {
      events.length = 0;
      const id = newId();
      const { request } = content();
      const both = await Promise.all([put(id, request), put(id, request)]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(await db.activity.count({ where: { id } })).toBe(1);
      expect(await db.activityFile.count({ where: { activityId: id } })).toBe(2);
      expect(events).toHaveLength(1);
    }
  });

  it("two different tickets declaring one file id at once make one ticket and one 409", async () => {
    for (let round = 0; round < 5; round++) {
      const file = decl();
      const both = await Promise.all([put(newId(), body({ files: [file] })), put(newId(), body({ files: [file] }))]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.activityFile.count({ where: { id: file.fileId } })).toBe(1);
    }
    expect(await db.activity.count()).toBe(5);
  });
});

// ─── Editing ─────────────────────────────────────────────────────────────────

const patch = (id: string, over: Record<string, unknown>) =>
  sys("PATCH", `${BASE}/${id}`, { body: { projectId: PROJECT, actingGuestId: GUEST, ...over } });
const rowOf = (id: string) => db.activity.findUniqueOrThrow({ where: { id } });
const asImage = { kind: "image", contentType: "image/png" };
const colleagues = { uploadedByGuestId: null, uploadedByUserId: "user-pm" };

describe("PATCH (AC-5.5, AC-5.6, AC-5.7)", () => {
  it("saves the owner's title and description while open, and the last save stands (D47)", async () => {
    const ticket = await seedTicket();
    const first = await patch(ticket.id, { title: "  First  ", description: doc(para("one")) });
    expect([first.status, first.json.title, first.json.description]).toEqual([200, "First", doc(para("one"))]);
    expect(Object.keys(first.json).sort()).toEqual(["createdAt", "description", "files", "id", "ownerGuestId", "state", "title"]);
    const second = await patch(ticket.id, { title: "Second" });
    expect([second.json.title, second.json.description]).toEqual(["Second", doc(para("one"))]);
    const cleared = await patch(ticket.id, { description: doc({ type: "paragraph" }) });
    expect(cleared.json.description).toBeNull();
    expect((await patch(ticket.id, {})).status).toBe(200);
    expect(events).toHaveLength(0);
  });

  it("is 403 owner_only for another guest and 404 outside the project's tickets, unchanged", async () => {
    const ticket = await seedTicket();
    const internal = await seedTicket({ ticketGuestId: null, authorUserId: "user-pm" });
    const before = await rowOf(ticket.id);
    const other = await patch(ticket.id, { actingGuestId: "guest-2", title: "Hijacked" });
    expect([other.status, other.json.code]).toEqual([403, "owner_only"]);
    for (const [id, over] of [[ticket.id, { projectId: "pr-other" }], [internal.id, {}], ["no-such-ticket", {}]] as const) {
      const res = await patch(id, { ...over, title: "Hijacked" });
      expect([res.status, res.json.code]).toEqual([404, "ticket_not_found"]);
    }
    expect(await rowOf(ticket.id)).toEqual(before);
  });

  it("is 409 ticket_not_open once started or done, unchanged, whatever the description says", async () => {
    const started = await seedTicket({ startedAt: new Date(), startedByUserId: "user-pm" });
    const done = await seedTicket({ completedAt: new Date(), completedByUserId: "user-pm" });
    for (const ticket of [started, done]) {
      const before = await rowOf(ticket.id);
      const res = await patch(ticket.id, { title: "Too late", description: doc(image(crypto.randomUUID())) });
      expect([res.status, res.json.code]).toEqual([409, "ticket_not_open"]);
      expect(await rowOf(ticket.id)).toEqual(before);
    }
  });

  it("is 409 when a colleague starts the ticket between the read and the save", async () => {
    const ticket = await seedTicket();
    let res: Promise<Awaited<ReturnType<typeof sys>>> | undefined;
    // The start holds the row: the save reads the ticket as open, then waits for it, then finds it started.
    await db.$transaction(async (tx) => {
      await tx.activity.update({ where: { id: ticket.id }, data: { startedAt: new Date(), startedByUserId: "user-pm" } });
      res = patch(ticket.id, { title: "Too late" });
      await Bun.sleep(300);
    });
    const answer = await res!;
    expect([answer.status, answer.json.code]).toEqual([409, "ticket_not_open"]);
    expect(await rowOf(ticket.id)).toMatchObject({ subject: "Printer is offline" });
  });

  it("refuses a bad body with 400 and a picture the ticket does not have with 422", async () => {
    const ticket = await seedTicket();
    const before = await rowOf(ticket.id);
    for (const [field, over] of [
      ["title", { title: "" }],
      ["title", { title: "a\ud800" }],
      ["description", { description: { text: "plain" } }],
      ["description", { description: null }],
      ["actingGuestId", { actingGuestId: undefined }],
      ["", { state: "done" }],
      ["", { assigneeUserId: "user-member" }],
    ] as const) {
      const res = await patch(ticket.id, over);
      expect({ over, status: res.status, code: res.json.code, field: res.json.field }).toEqual({ over, status: 400, code: "validation_failed", field });
    }
    const pending = await seedFile(ticket.id, { ...asImage, status: "pending", storedAt: null });
    const missing = await patch(ticket.id, { description: doc(image(pending.id)) });
    expect([missing.status, missing.json.code]).toEqual([422, "image_not_found"]);
    expect(await rowOf(ticket.id)).toEqual(before);
  });

  it("removes a guest's picture that left the text, and never a colleague's (R-G3)", async () => {
    const ticket = await seedTicket();
    const mine = await seedFile(ticket.id, asImage);
    const theirs = await seedFile(ticket.id, { ...asImage, ...colleagues });
    const theirsNeverShown = await seedFile(ticket.id, { ...asImage, ...colleagues, createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) });
    for (const file of [mine, theirs, theirsNeverShown]) storage.upload(file.objectKey, 2048, "image/png");
    expect((await patch(ticket.id, { description: doc(image(mine.id), image(theirs.id)) })).status).toBe(200);
    expect(storage.deletes).toEqual([]);

    expect((await patch(ticket.id, { description: doc(para("no pictures")) })).status).toBe(200);

    expect(storage.deletes).toEqual([mine.objectKey]);
    expect((await db.activityFile.findMany()).map((f) => f.id).sort()).toEqual([theirs.id, theirsNeverShown.id].sort());
  });
});

// ─── Body size (R-B2) ────────────────────────────────────────────────────────

describe("the size of a request", () => {
  /** A description of exactly `bytes` bytes of JSON. */
  const sized = (bytes: number) => doc(para("x".repeat(bytes - JSON.stringify(doc(para(""))).length)));

  it("saves a description of just under 128 KiB, on PUT and on PATCH", async () => {
    const id = newId();
    expect((await put(id, body({ description: sized(128 * 1024 - 64) }))).status).toBe(201);
    const res = await patch(id, { description: sized(128 * 1024 - 32) });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.json.description).length).toBe(128 * 1024 - 32);
  });

  it("is a 400 on the description, not a 500, when only the database finds it over 128 KiB", async () => {
    // Postgres counts the document as it prints it, with a space after every `:` and `,`.
    // Under the schema's limit as JSON, so only the database can refuse it.
    expect(JSON.stringify(textDoc(1900)).length).toBeLessThan(128 * 1024);
    const description = { text: "a line\n".repeat(1899) + "a line" };
    const res = await put(newId(), body({ description }));
    expect([res.status, res.json.code, res.json.field]).toEqual([400, "validation_failed", "description"]);
    expect(await counts()).toEqual([0, 0, 0, 0]);

    const id = newId();
    await put(id, body());
    const edited = await patch(id, { description: textDoc(1900) });
    expect([edited.status, edited.json.code, edited.json.field]).toEqual([400, "validation_failed", "description"]);
    expect((await rowOf(id)).description).toBeNull();
  });

  it("is 413 over 192 KiB, on PUT and on PATCH, nothing written", async () => {
    const raw = JSON.stringify(body({ description: sized(192 * 1024) }));
    for (const method of ["PUT", "PATCH"]) {
      expect((await sys(method, `${BASE}/${newId()}`, { raw })).status).toBe(413);
    }
    expect(await db.activity.count()).toBe(0);
  });
});

// ─── The user side and the document ──────────────────────────────────────────

describe("the user side and the document", () => {
  it("a colleague reads a ticket opened here: no author, the guest its owner", async () => {
    const project = makeProject();
    hosts.projects.setRelated({
      type: "guest",
      id: GUEST,
      parentId: project.id,
      label: "Gina",
      href: null,
      guest: { state: "listed", name: "Gina", email: "gina@guest.example" },
    });
    const id = newId();
    await put(id, body({ projectId: project.id }));
    const listed = await call("GET", `/activities?projectId=${project.id}`, { as: "pm" });
    expect(listed.json.items[0]).toMatchObject({ id, author: null, ticket: { owner: { guestId: GUEST } } });
  });

  it("is in the OpenAPI document with all its routes", async () => {
    const res = await app.request("/openapi.json");
    expect(res.status).toBe(200);
    const paths = ((await res.json()) as { paths: Record<string, object> }).paths;
    expect(Object.keys(paths["/system/v1/desk-tickets"]!)).toEqual(["get"]);
    expect(Object.keys(paths["/system/v1/desk-tickets/{id}"]!).sort()).toEqual(["get", "patch", "put"]);
  });
});
