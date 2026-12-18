import { beforeEach, describe, expect, it } from "bun:test";
import { call, db, resetWorld, wizardBody } from "../test-support/world";
import { DEFAULT_TEMPLATES_IT } from "../offers/defaultTemplates";
import { DEFAULT_TEMPLATES_EN } from "../offers/defaultTemplates.en";
import { TemplateContentSchema } from "../offers/offerSchemas";

const PLACEHOLDER = /\{([A-Za-z]+)\}/g;
const KNOWN = new Set(["deal", "issuer", "client", "currency", "epics", "phases", "timeline", "manDays", "validityDays", "release"]);
const placeholdersOf = (value: unknown): string[] =>
  [...JSON.stringify(value).matchAll(PLACEHOLDER)].map((m) => m[1]!).sort();

describe("the seeded defaults (specs/20261102-crm-offer-document AC-2.3)", () => {
  it("are seven Italian and seven English templates, each valid under the template schema", () => {
    expect(DEFAULT_TEMPLATES_IT).toHaveLength(7);
    expect(DEFAULT_TEMPLATES_EN).toHaveLength(7);
    for (const template of [...DEFAULT_TEMPLATES_IT, ...DEFAULT_TEMPLATES_EN]) {
      const parsed = TemplateContentSchema.safeParse(template);
      expect(parsed.success, `${template.name}: ${parsed.success ? "" : parsed.error.message}`).toBe(true);
    }
    expect(DEFAULT_TEMPLATES_EN.map((t) => t.name)).toEqual([
      "Fixed-price project",
      "One-off + prepaid SLA",
      "Training",
      "MVP without maintenance",
      "Change request with maintenance package",
      "Phased fixed price",
      "Consulting by the day",
    ]);
    expect(DEFAULT_TEMPLATES_EN.every((t) => t.language === "en" && t.salutation === "To")).toBe(true);
  });

  it("use only known placeholders, and each translation keeps its original's placeholders and structure", () => {
    DEFAULT_TEMPLATES_IT.forEach((it, index) => {
      const en = DEFAULT_TEMPLATES_EN[index]!;
      expect(new Set(placeholdersOf(it)).size).toBeGreaterThan(0);
      for (const name of placeholdersOf(it)) expect(KNOWN.has(name)).toBe(true);
      expect(new Set(placeholdersOf(en))).toEqual(new Set(placeholdersOf(it)));
      expect(en.sections.map((s) => s.costs)).toEqual(it.sections.map((s) => s.costs));
      expect(en.costLines.map((l) => [l.kind, l.amount, l.quantity])).toEqual(it.costLines.map((l) => [l.kind, l.amount, l.quantity]));
      expect(en.costColumns).toEqual(it.costColumns);
      expect([en.showTotal, en.annex, en.acceptanceLabel === null]).toEqual([it.showTotal, it.annex, it.acceptanceLabel === null]);
      // no Italian heading left behind
      expect(en.sections.map((s) => s.heading)).not.toContain("Costi");
    });
  });
});

describe("offer templates (specs/20261102-crm-offer-document US-2)", () => {
  beforeEach(resetWorld);

  const list = async (entity = "welld_ch", extra = "", as: "admin" | "salesCh" = "admin") =>
    call("GET", `/offer-templates?entity=${entity}${extra}`, { as });
  const first = async (name: string, entity = "welld_ch") =>
    (await list(entity, "&includeArchived=true")).json.items.find((t: { name: string }) => t.name === name);
  const content = (over: Record<string, unknown> = {}) => ({
    name: "Custom",
    language: "en",
    salutation: "To",
    opening: "Dear client",
    sections: [{ heading: "Costs", body: "Notes", costs: true }],
    costLines: [{ description: "Work", kind: "one_off", amount: "deal", quantity: 1 }],
    costColumns: { position: true, unit: false },
    showTotal: false,
    acceptanceLabel: null,
    annex: false,
    ...over,
  });
  // specs/20261115-crm-offer-wizard DD-9: a new template is always a wizard template, so `create` posts a wizard
  // body. A legacy (seeded) row can no longer be changed (409 template_legacy, since 2026-12-18).
  const create = (over: Record<string, unknown> = {}, as: "admin" | "salesCh" | "managerNoMoney" = "admin", entity = "welld_ch") =>
    call("POST", "/offer-templates", { as, body: wizardBody({ entity, name: "Custom", ...over }) });
  /** The `PUT` body of a wizard template: its create body without the entity. */
  const wizardPut = (over: Record<string, unknown> = {}) => {
    const { entity: _entity, ...body } = wizardBody({ name: "Custom", ...over });
    return body;
  };

  it("seeds fourteen on the first read of an entity, once, even with concurrent first reads", async () => {
    const reads = await Promise.all(Array.from({ length: 6 }, () => list()));
    expect(reads.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await db.offerTemplate.count({ where: { entity: "welld_ch" } })).toBe(14);
    const items = reads[0]!.json.items;
    expect(items).toHaveLength(14);
    expect(items.filter((t: { language: string }) => t.language === "it")).toHaveLength(7);
    expect(items[0]).toMatchObject({ entity: "welld_ch", version: 1, archived: false, updatedBy: { id: "system:crm-api", status: "system" } });
    // the other entity is untouched until it is read
    expect(await db.offerTemplate.count({ where: { entity: "welld_it" } })).toBe(0);
    expect((await list("welld_it")).json.items).toHaveLength(14);
    // reading again inserts nothing
    await list();
    expect(await db.offerTemplate.count({ where: { entity: "welld_ch" } })).toBe(14);
  });

  it("does not seed again once the entity has templates, even when all are archived", async () => {
    // straight in the database: the API refuses to archive the last template of an entity and language (T17)
    await list();
    await db.offerTemplate.updateMany({ where: { entity: "welld_ch" }, data: { archivedAt: new Date() } });
    expect((await list()).json.items).toHaveLength(0);
    expect((await list("welld_ch", "&includeArchived=true")).json.items).toHaveLength(14);
  });

  it("is readable by deal:financials holders of either entity, and by no one else", async () => {
    expect((await list("welld_it", "", "salesCh")).status).toBe(200);
    const id = (await list()).json.items[0].id;
    expect((await call("GET", `/offer-templates/${id}`, { as: "salesCh" })).headers.get("ETag")).toBe('"1"');
    expect((await call("GET", "/offer-templates?entity=welld_ch", { as: "consultant" })).status).toBe(403);
    expect((await call("GET", "/offer-templates?entity=welld_ch", { as: "managerNoMoney" })).status).toBe(403);
    expect((await call("GET", "/offer-templates?entity=nope")).status).toBe(422);
    expect((await call("GET", "/offer-templates/missing")).status).toBe(404);
  });

  it("creates a template; names are unique among the active ones of an entity, case-insensitively", async () => {
    const created = await create();
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ entity: "welld_ch", name: "Custom", version: 1, archived: false });
    expect(created.headers.get("ETag")).toBe('"1"');
    await create({ name: "Keeper" }); // the last template of an entity and language cannot be archived (T17)
    expect((await create({ name: "custom" })).json).toMatchObject({ status: 409, code: "template_name_taken" });
    // another entity may use it; an archived template frees its name
    expect((await create({}, "admin", "welld_it")).status).toBe(201);
    await call("POST", `/offer-templates/${created.json.id}/archive`, { ifMatch: 1 });
    expect((await create()).status).toBe(201);
    // ...and then restoring the old one would collide
    const restore = await call("POST", `/offer-templates/${created.json.id}/restore`, { ifMatch: 2 });
    expect(restore.json.code).toBe("template_name_taken");
  });

  it("writes need deal:manage over the entity (403 out_of_scope, the template being readable) and deal:financials", async () => {
    expect((await create({}, "salesCh", "welld_it")).json.code).toBe("out_of_scope");
    expect((await create({}, "salesCh")).status).toBe(201);
    expect((await create({ name: "x" }, "managerNoMoney")).status).toBe(403);
    const itTemplate = (await list("welld_it")).json.items[0];
    const body = content({ name: "Edited" });
    expect((await call("PUT", `/offer-templates/${itTemplate.id}`, { as: "salesCh", body, ifMatch: 1 })).json.code).toBe("out_of_scope");
    expect((await call("POST", `/offer-templates/${itTemplate.id}/archive`, { as: "salesCh", ifMatch: 1 })).json.code).toBe("out_of_scope");
    expect((await call("POST", `/offer-templates/${itTemplate.id}/duplicate`, { as: "salesCh" })).json.code).toBe("out_of_scope");
    expect((await call("PUT", `/offer-templates/${itTemplate.id}`, { as: "consultant", body, ifMatch: 1 })).status).toBe(403);
  });

  it("PUT replaces a wizard template's content and needs If-Match: 428 without, 409 when stale, a bumped version when current", async () => {
    const t = (await create()).json;
    const edit = wizardPut({ name: "Custom v2", description: "Edited" });
    expect((await call("PUT", `/offer-templates/${t.id}`, { body: edit })).status).toBe(428);
    expect((await call("PUT", `/offer-templates/${t.id}`, { body: edit, ifMatch: 7 })).json).toMatchObject({ status: 409, code: "version_conflict", currentVersion: 1 });
    const saved = await call("PUT", `/offer-templates/${t.id}`, { body: edit, ifMatch: 1 });
    expect(saved.status).toBe(200);
    expect(saved.json).toMatchObject({ name: "Custom v2", description: "Edited", version: 2 });
    expect(saved.headers.get("ETag")).toBe('"2"');
    expect((await call("PUT", `/offer-templates/${t.id}`, { body: edit, ifMatch: 1 })).status).toBe(409);
    expect((await call("PUT", "/offer-templates/missing", { body: edit, ifMatch: 1 })).status).toBe(404);
    // renaming onto another active template's name
    await create({ name: "Other" });
    expect((await call("PUT", `/offer-templates/${t.id}`, { body: wizardPut({ name: "other" }), ifMatch: 2 })).json.code).toBe("template_name_taken");
  });

  it("a stale write loses against a concurrent one (one winner)", async () => {
    const t = (await create()).json;
    const results = await Promise.all([
      call("PUT", `/offer-templates/${t.id}`, { body: wizardPut({ name: "A" }), ifMatch: 1 }),
      call("PUT", `/offer-templates/${t.id}`, { body: wizardPut({ name: "B" }), ifMatch: 1 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("duplicates a wizard template under a fresh name, again and again", async () => {
    const training = (await create({ name: "Training", language: "en" })).json;
    const one = await call("POST", `/offer-templates/${training.id}/duplicate`);
    expect(one.status).toBe(201);
    expect(one.json).toMatchObject({ name: "Training (copy)", format: "wizard", version: 1, source: training.source, uses: training.uses });
    const two = await call("POST", `/offer-templates/${training.id}/duplicate`);
    expect(two.json.name).toBe("Training (copy) 2");
    const it = (await create({ name: "Formazione", language: "it" })).json;
    expect((await call("POST", `/offer-templates/${it.id}/duplicate`)).json.name).toBe("Formazione (copia)");
  });

  it("archived templates leave the list (unless asked for) and a wizard one can be restored; If-Match is required", async () => {
    const t = (await create({ name: "Training", language: "en" })).json;
    await create({ name: "Keeper", language: "en" }); // the last template of an entity and language cannot be archived (T17)
    expect((await call("POST", `/offer-templates/${t.id}/archive`)).status).toBe(428);
    const archived = await call("POST", `/offer-templates/${t.id}/archive`, { ifMatch: 1 });
    expect(archived.json).toMatchObject({ archived: true, version: 2 });
    const names = async (extra = "") => (await list("welld_ch", `&formats=wizard${extra}`)).json.items.map((x: { name: string }) => x.name);
    expect(await names()).not.toContain("Training");
    expect(await names("&includeArchived=true")).toContain("Training");
    const restored = await call("POST", `/offer-templates/${t.id}/restore`, { ifMatch: 2 });
    expect(restored.json).toMatchObject({ archived: false, version: 3 });
    expect(await names()).toContain("Training");
  });

  it("an archived template is hidden from the dialog and refused by generate; offers keep their snapshot", async () => {
    // exercised end to end in offers.test.ts ("template_archived"); here: the list the dialog reads
    const t = await first("Training");
    await call("POST", `/offer-templates/${t.id}/archive`, { ifMatch: 1 });
    expect((await list()).json.items.some((x: { id: string }) => x.id === t.id)).toBe(false);
  });

  it("refuses U+0000 in a path id, a legacy body member and a wizard body member with 422, never a 500 (QE D7)", async () => {
    const NUL = "\u0000";
    const enc = encodeURIComponent(`x${NUL}`);
    const wizard = (await create({ name: "Wiz" })).json;
    expect(wizard.version).toBe(1);
    // control: the same body without a NUL is accepted, so a 422 below is the NUL and nothing else
    expect((await call("PUT", `/offer-templates/${wizard.id}`, { ifMatch: 1, body: wizardPut({ name: "Wiz" }) })).status).toBe(200);
    const cases: [string, Promise<{ status: number; json: any }>][] = [
      ["GET :id", call("GET", `/offer-templates/${enc}`)],
      ["PUT :id", call("PUT", `/offer-templates/${enc}`, { ifMatch: 2, body: wizardPut() })],
      ["POST :id/duplicate", call("POST", `/offer-templates/${enc}/duplicate`, { body: {} })],
      ["POST :id/archive", call("POST", `/offer-templates/${enc}/archive`, { ifMatch: 2 })],
      ["POST :id/restore", call("POST", `/offer-templates/${enc}/restore`, { ifMatch: 2 })],
      ["wizard name", call("PUT", `/offer-templates/${wizard.id}`, { ifMatch: 2, body: wizardPut({ name: `a${NUL}` }) })],
      ["wizard source", call("PUT", `/offer-templates/${wizard.id}`, { ifMatch: 2, body: wizardPut({ source: `@@salutation S${NUL}` }) })],
      ["create name", create({ name: `a${NUL}` })],
      ["list entity", call("GET", `/offer-templates?entity=welld_ch${encodeURIComponent(NUL)}`)],
      ["list formats", call("GET", `/offer-templates?entity=welld_ch&formats=${enc}`)],
      ["list includeArchived", call("GET", `/offer-templates?entity=welld_ch&includeArchived=${enc}`)],
    ];
    const wrong: string[] = [];
    for (const [name, pending] of cases) {
      const res = await pending;
      if (res.status !== 422 || JSON.stringify(res.json).includes(NUL)) wrong.push(`${name}: ${res.status}`);
    }
    expect(wrong).toEqual([]);
    const after = await db.offerTemplate.findUniqueOrThrow({ where: { id: wizard.id } });
    expect([after.version, after.name]).toEqual([2, "Wiz"]);
  });

  it("answers a deeply nested body with a 4xx in bounded time and still finds a NUL where a body is legitimately deep (QE D10)", async () => {
    const t = (await create()).json;
    const base = JSON.stringify(wizardPut({ name: "Deep" })).slice(0, -1);
    const withExtra = (extra: string) => `${base},"zz":${extra}}`;
    // controls: a NUL in a nest of ordinary depth is still a 422 naming its path; the same body without it is not refused for depth
    const nested = (depth: number, leaf: string) => "[".repeat(depth) + leaf + "]".repeat(depth);
    const ok = await call("PUT", `/offer-templates/${t.id}`, { ifMatch: 1, rawBody: withExtra(nested(3, '"x"')) });
    expect(ok.status).not.toBe(500);
    expect(ok.json?.detail ?? "").not.toContain("deep");
    const nul = await call("PUT", `/offer-templates/${t.id}`, { ifMatch: 1, rawBody: withExtra(nested(3, '"x\\u0000"')) });
    expect([nul.status, nul.json.field]).toEqual([422, "zz.0.0.0"]);
    // the defect: depth beyond what the stack allows was a RangeError (a 500) and, below it, quadratic path copying
    for (const depth of [1_000, 20_000, 200_000]) {
      const started = performance.now();
      const res = await call("PUT", `/offer-templates/${t.id}`, { ifMatch: 1, rawBody: withExtra(nested(depth, "")) });
      const ms = performance.now() - started;
      expect([depth, res.status >= 400 && res.status < 500]).toEqual([depth, true]);
      expect(res.json.status).toBe(res.status);
      expect(ms).toBeLessThan(2_000);
    }
    const after = await db.offerTemplate.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.version).toBe(1);
  });
});

describe("a classic (sections) template can no longer be changed (2026-12-18)", () => {
  beforeEach(resetWorld);

  const seeded = async (name: string) => {
    const items = (await call("GET", "/offer-templates?entity=welld_ch&includeArchived=true")).json.items;
    return items.find((t: { name: string }) => t.name === name) as { id: string; version: number; format: string };
  };
  const rowOf = (id: string) => db.offerTemplate.findUniqueOrThrow({ where: { id } });
  const legacyEdit = {
    name: "Training v2",
    language: "en",
    salutation: "To",
    opening: "Dear client",
    sections: [{ heading: "Costs", body: "Notes", costs: true }],
    costLines: [{ description: "Work", kind: "one_off", amount: "deal", quantity: 1 }],
    costColumns: { position: true, unit: false },
    showTotal: false,
    acceptanceLabel: null,
    annex: false,
  };

  it("PUT, duplicate and restore answer 409 template_legacy and write nothing", async () => {
    const training = await seeded("Training");
    expect(training.format).toBe("sections");
    const before = await rowOf(training.id);
    const count = await db.offerTemplate.count();

    const put = await call("PUT", `/offer-templates/${training.id}`, { body: legacyEdit, ifMatch: 1 });
    expect([put.status, put.json.code]).toEqual([409, "template_legacy"]);
    expect(put.json.detail).toBe("Classic templates can no longer be changed; use a wizard template");
    // a wizard body on a classic row is no way around it
    const { entity: _entity, ...wizardPutBody } = wizardBody({ name: "Training v3", language: "en" });
    expect((await call("PUT", `/offer-templates/${training.id}`, { body: wizardPutBody, ifMatch: 1 })).json.code).toBe("template_legacy");

    const duplicate = await call("POST", `/offer-templates/${training.id}/duplicate`);
    expect([duplicate.status, duplicate.json.code]).toEqual([409, "template_legacy"]);
    expect(await db.offerTemplate.count()).toBe(count);
    expect(await rowOf(training.id)).toEqual(before);

    // archived (straight in the database, as a supersession leaves it), it cannot come back either
    await db.offerTemplate.update({ where: { id: training.id }, data: { archivedAt: new Date() } });
    const archived = await rowOf(training.id);
    const restore = await call("POST", `/offer-templates/${training.id}/restore`, { ifMatch: archived.version });
    expect([restore.status, restore.json.code]).toEqual([409, "template_legacy"]);
    expect(await rowOf(training.id)).toEqual(archived);
  });

  it("archive still takes a classic template", async () => {
    const training = await seeded("Training");
    const archived = await call("POST", `/offer-templates/${training.id}/archive`, { ifMatch: training.version });
    expect(archived.status).toBe(200);
    expect(archived.json).toMatchObject({ id: training.id, format: "sections", archived: true, version: training.version + 1 });
    // reads are unchanged: the classic row is still listed (with includeArchived) and read with its content
    const read = await call("GET", `/offer-templates/${training.id}`);
    expect(read.json).toMatchObject({ format: "sections", archived: true, name: "Training" });
    expect(read.json.sections.length).toBeGreaterThan(0);
  });

  it("a wizard template behaves as before", async () => {
    const wizard = (await call("POST", "/offer-templates", { body: wizardBody({ name: "Wiz", language: "en" }) })).json;
    const { entity: _entity, ...body } = wizardBody({ name: "Wiz 2", language: "en" });
    expect((await call("PUT", `/offer-templates/${wizard.id}`, { body, ifMatch: 1 })).status).toBe(200);
    expect((await call("POST", `/offer-templates/${wizard.id}/duplicate`)).status).toBe(201);
    expect((await call("POST", `/offer-templates/${wizard.id}/archive`, { ifMatch: 2 })).status).toBe(200);
    expect((await call("POST", `/offer-templates/${wizard.id}/restore`, { ifMatch: 3 })).status).toBe(200);
  });
});
