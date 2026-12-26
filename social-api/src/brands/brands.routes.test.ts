/**
 * The brand routes (specs/20261222-postforge T6; AC-1.1, AC-1.2, AC-8.6, AC-8.7, AC-8.11) over the assembled app, the real database
 * and the fake `auth`.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, makeAccount, makeBrand, resetWorld } from "../../test-support/world";
import { ACCOUNT_MANAGE, CONTENT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { hashTables } from "../accounts/testRowHash";

const auth = startFakeAuth();
afterAll(() => auth.stop());
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS, ACCOUNT_MANAGE]);
  auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS]);
});

const create = (name: unknown) => call("POST", "/v1/brands", { body: { name } });
const patch = (id: string, body: unknown, version: string | null = '"1"') =>
  call("PATCH", `/v1/brands/${id}`, { body, headers: version === null ? {} : { "If-Match": version } });
const list = async () => (await call("GET", "/v1/brands")).json.brands as Array<{ id: string; name: string; archived: boolean }>;

const BRAND_KEYS = ["archived", "archivedAt", "createdAt", "id", "name", "updatedAt", "version"];

describe("POST /v1/brands (AC-1.1)", () => {
  it("creates a brand and lists it", async () => {
    const res = await create("Acme");
    expect(res.status).toBe(201);
    expect(Object.keys(res.json).sort()).toEqual(BRAND_KEYS);
    expect(res.json).toMatchObject({ name: "Acme", archived: false, archivedAt: null, version: 1 });
    expect((await list()).map((b) => b.name)).toEqual(["Acme"]);
  });

  it("trims the name, and records who created it", async () => {
    const res = await create("  Acme Corp \n");
    expect(res.json.name).toBe("Acme Corp");
    expect((await db.brand.findUniqueOrThrow({ where: { id: res.json.id } })).createdBy).toBe(PERSONAS.alice.sub);
  });

  it("refuses a name used by a non-archived brand, ignoring case and surrounding spaces, and creates nothing", async () => {
    await create("Acme");
    for (const again of ["acme", "ACME", "  Acme  ", "aCmE"]) {
      const res = await create(again);
      expect([again, res.status, res.json.code]).toEqual([again, 409, "brand_name_taken"]);
    }
    expect(await db.brand.count()).toBe(1);
  });

  it("two creates of one name at the same moment make exactly one row (the unique index decides)", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => create(i % 2 ? "Race Brand" : " race brand ")));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).every((r) => r.json.code === "brand_name_taken")).toBe(true);
    expect(await db.brand.count({ where: { nameKey: "race brand" } })).toBe(1);
  });

  it("lets an archived brand's name be used again", async () => {
    const first = (await create("Acme")).json;
    expect((await patch(first.id, { archived: true })).status).toBe(200);
    const second = await create("acme");
    expect(second.status).toBe(201);
    expect(await db.brand.count()).toBe(2);
  });

  it("compares names the way the database lowers them, so a non-ASCII name never trips the CHECK", async () => {
    expect((await create("Éclair")).status).toBe(201);
    expect((await create("éCLAIR")).status).toBe(409);
    expect((await create("İstanbul")).status).toBe(201);
  });

  it("refuses a bad body with a 400 invalid_request and creates nothing", async () => {
    const bodies: unknown[] = [{}, { name: "" }, { name: "   " }, { name: "x".repeat(81) }, { name: 7 }, { name: null }, { name: "ok", extra: 1 }, { name: "a\u0000b" }];
    for (const body of bodies) {
      const res = await call("POST", "/v1/brands", { body });
      expect([JSON.stringify(body).slice(0, 30), res.status, res.json.code]).toEqual([JSON.stringify(body).slice(0, 30), 400, "invalid_request"]);
    }
    expect((await call("POST", "/v1/brands", { rawBody: "{not json" })).status).toBe(400);
    expect(await db.brand.count()).toBe(0);
  });

  it("takes exactly 80 characters", async () => {
    expect((await create("x".repeat(80))).status).toBe(201);
  });
});

describe("GET /v1/brands (AC-1.2, R-D19)", () => {
  it("lists active brands before archived ones, each group by name ignoring case, equal names by id", async () => {
    await makeBrand({ name: "BWB" });
    await makeBrand({ name: "acme" });
    await makeBrand({ name: "Zed", archived: true });
    await makeBrand({ name: "alpha", archived: true });
    // Two archived brands with one name: the id decides.
    for (const id of ["brand-b", "brand-a"]) {
      await db.brand.create({ data: { id, name: "Dup", nameKey: "dup", archivedAt: new Date(), createdBy: "x" } });
    }
    const first = await list();
    expect(first.map((b) => [b.name, b.archived])).toEqual([["acme", false], ["BWB", false], ["alpha", true], ["Dup", true], ["Dup", true], ["Zed", true]]);
    expect(first.filter((b) => b.name === "Dup").map((b) => b.id)).toEqual(["brand-a", "brand-b"]);
    expect(await list()).toEqual(first);
  });

  it("is open to every social:access holder, content:manage changing nothing (AC-8.7, AC-8.11)", async () => {
    await makeBrand({ name: "One" });
    auth.holds(PERSONAS.bob.sub, [SOCIAL_ACCESS, CONTENT_MANAGE]);
    const reader = await call("GET", "/v1/brands", { as: "bob" });
    expect(reader.status).toBe(200);
    expect(reader.json.brands).toHaveLength(1);
  });

  it("shows archived brands flagged, with the time they were archived", async () => {
    const made = await makeBrand({ name: "Old", archived: true });
    const [brand] = await list();
    expect(brand).toMatchObject({ id: made.id, archived: true });
    expect(((await call("GET", "/v1/brands")).json.brands[0].archivedAt as string).endsWith("Z")).toBe(true);
  });
});

describe("PATCH /v1/brands/{id} (AC-1.2)", () => {
  it("renames: the new name shows in the list and in every account's brand", async () => {
    const brand = await makeBrand({ name: "Old name" });
    const account = await makeAccount({ brandId: brand.id });
    const res = await patch(brand.id, { name: "  New name " });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: brand.id, name: "New name", version: 2, archived: false });
    expect((await list()).map((b) => b.name)).toEqual(["New name"]);
    expect((await call("GET", `/v1/accounts/${account.id}`)).json.brand).toEqual({ id: brand.id, name: "New name", archived: false });
    expect((await call("GET", "/v1/accounts")).json.accounts[0].brand.name).toBe("New name");
  });

  it("archives: flagged in the list and in the account's brand, its account still readable, never deleted", async () => {
    const brand = await makeBrand({ name: "Acme" });
    const account = await makeAccount({ brandId: brand.id, username: "acme_official" });
    const res = await patch(brand.id, { archived: true });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ archived: true, version: 2 });
    expect(typeof res.json.archivedAt).toBe("string");
    expect((await list())[0]).toMatchObject({ id: brand.id, archived: true });
    const view = await call("GET", `/v1/accounts/${account.id}`);
    expect(view.status).toBe(200);
    expect(view.json).toMatchObject({ username: "acme_official", brand: { id: brand.id, archived: true } });
    expect(await db.brand.count()).toBe(1);
  });

  it("renames an archived brand: 200", async () => {
    const brand = await makeBrand({ name: "Gone", archived: true });
    const res = await patch(brand.id, { name: "Gone for good" });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ name: "Gone for good", archived: true });
  });

  it("renames and archives in one write", async () => {
    const brand = await makeBrand({ name: "A" });
    const res = await patch(brand.id, { name: "B", archived: true });
    expect(res.json).toMatchObject({ name: "B", archived: true, version: 2 });
  });

  it("refuses a name another non-archived brand uses (409 brand_name_taken), changing nothing", async () => {
    await makeBrand({ name: "Taken" });
    const mine = await makeBrand({ name: "Mine" });
    const before = await hashTables();
    const res = await patch(mine.id, { name: " TAKEN " });
    expect([res.status, res.json.code]).toEqual([409, "brand_name_taken"]);
    expect(await hashTables()).toEqual(before);
  });

  it("lets an archived brand take the name of a live one (only live names are unique)", async () => {
    await makeBrand({ name: "Taken" });
    const gone = await makeBrand({ name: "Other", archived: true });
    expect((await patch(gone.id, { name: "taken" })).status).toBe(200);
  });

  it("a rename that only changes the case of its own name is allowed", async () => {
    const brand = await makeBrand({ name: "acme" });
    expect((await patch(brand.id, { name: "ACME" })).json.name).toBe("ACME");
  });

  it("archiving twice or renaming to the same name changes nothing and keeps the version", async () => {
    const brand = await makeBrand({ name: "Same" });
    const first = await patch(brand.id, { archived: true });
    const again = await patch(brand.id, { archived: true }, '"2"');
    expect(again.status).toBe(200);
    expect(again.json).toEqual(first.json);
    const same = await patch(brand.id, { name: "Same" }, '"2"');
    expect(same.json.version).toBe(2);
  });

  it("refuses a body that changes nothing, un-archiving and unknown members: 400", async () => {
    const brand = await makeBrand();
    for (const body of [{}, { archived: false }, { archived: "yes" }, { name: "" }, { name: "x".repeat(81) }, { name: "ok", brandId: "x" }, { version: 3 }]) {
      const res = await patch(brand.id, body);
      expect([JSON.stringify(body), res.status, res.json.code]).toEqual([JSON.stringify(body), 400, "invalid_request"]);
    }
  });

  it("needs If-Match: absent or malformed is 428 precondition_required", async () => {
    const brand = await makeBrand();
    for (const header of [null, "1", '"x"', 'W/"1"', '"1", "2"', '""', '"-1"']) {
      const res = await patch(brand.id, { name: "New" }, header);
      expect([header, res.status, res.json.code]).toEqual([header, 428, "precondition_required"]);
    }
    expect((await db.brand.findUniqueOrThrow({ where: { id: brand.id } })).version).toBe(1);
  });

  it("a stale If-Match is 409 version_conflict carrying currentVersion, and changes nothing", async () => {
    const brand = await makeBrand({ name: "V" });
    await patch(brand.id, { name: "V2" });
    const before = await hashTables();
    const res = await patch(brand.id, { name: "V3" }, '"1"');
    expect([res.status, res.json.code, res.json.currentVersion]).toEqual([409, "version_conflict", 2]);
    expect(await hashTables()).toEqual(before);
  });

  it("an unknown brand is 404 brand_not_found", async () => {
    const res = await patch("no-such-brand", { name: "X" });
    expect([res.status, res.json.code]).toEqual([404, "brand_not_found"]);
  });

  it("two writes of one version at the same moment: one wins, the other is a 409 with the new version", async () => {
    const brand = await makeBrand({ name: "Race" });
    const results = await Promise.all([patch(brand.id, { name: "One" }), patch(brand.id, { name: "Two" }), patch(brand.id, { archived: true })]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    for (const lost of results.filter((r) => r.status !== 200)) expect([lost.status, lost.json.code, lost.json.currentVersion]).toEqual([409, "version_conflict", 2]);
    expect((await db.brand.findUniqueOrThrow({ where: { id: brand.id } })).version).toBe(2);
  });

  it("never touches an account row", async () => {
    const brand = await makeBrand();
    await makeAccount({ brandId: brand.id });
    const before = await hashTables(["social_account", "social_credential", "media", "media_snapshot", "account_snapshot", "sync_run"]);
    await patch(brand.id, { name: "Renamed" });
    await patch(brand.id, { archived: true }, '"2"');
    expect(await hashTables(["social_account", "social_credential", "media", "media_snapshot", "account_snapshot", "sync_run"])).toEqual(before);
  });
});

describe("brands are never deleted, and writes need account:manage (AC-1.2, AC-8.6)", () => {
  it("has no DELETE or PUT on a brand: a 404 for a holder", async () => {
    const brand = await makeBrand();
    for (const method of ["DELETE", "PUT"]) expect((await call(method, `/v1/brands/${brand.id}`)).status).toBe(404);
    expect(await db.brand.count()).toBe(1);
  });

  it("a reader is refused every write with 403 account_manage_required and nothing changes, before the body is read", async () => {
    const brand = await makeBrand({ name: "Safe" });
    const before = await hashTables();
    const creates = await call("POST", "/v1/brands", { as: "bob", body: { name: "New" } });
    const invalid = await call("POST", "/v1/brands", { as: "bob", rawBody: "{not json" });
    const patched = await call("PATCH", `/v1/brands/${brand.id}`, { as: "bob", body: { name: "X" }, headers: { "If-Match": '"1"' } });
    const noHeader = await call("PATCH", `/v1/brands/${brand.id}`, { as: "bob", body: {} });
    for (const res of [creates, invalid, patched, noHeader]) expect([res.status, res.json.code]).toEqual([403, "account_manage_required"]);
    expect(await hashTables()).toEqual(before);
  });
});
