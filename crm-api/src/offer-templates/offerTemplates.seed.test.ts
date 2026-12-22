/**
 * The seven wizard seeds (specs/20261115-crm-offer-wizard T24; AC-9.1, AC-9.2): lazy, idempotent, welld_ch and, since
 * 2026-12-17, welld_it with Italian terms,
 * triggered only by `formats` including `wizard`, followed by supersession of the Italian legacy templates.
 */

import { beforeEach, describe, expect, it } from "bun:test";
import { parseTemplate } from "../offers/engine/syntax";
import { call, db, makeWizardTemplate, resetWorld } from "../test-support/world";
import { WELLD_CH_IT_V1, WELLD_CH_IT_V1_RENAMES } from "./wizardSeeds/welldChIt";
import { BEFORE_SLA_MODEL, SWISS, WELLD_IT_IT_V1 } from "./wizardSeeds/welldItIt";
import { PRODUCT_SEEDS } from "./wizardSeeds/products";

const product = (entity: "welld_ch" | "welld_it") => PRODUCT_SEEDS.filter((seed) => seed.entity === entity);

/** Name, description and uses as the mockup's `window.__WIZ__.templates` carries them (the mockup is not imported). */
const EXPECTED = [
  ["T1", "Progetto a corpo", "Progetti, MVP, PoC ed evolutive a prezzo fisso, con collaudo e garanzia di 6 mesi.", ["Sviluppo", "MVP e PoC", "Evolutive"]],
  ["T2", "Risorse a tempo", "Consulenza tecnica a giornate: T&M con tetto, accordo annuale FTE o pacchetto giornate prepagato.", ["T&M", "FTE", "Pacchetto giornate"]],
  ["T3", "Manutenzione e SLA", "Contratto di supporto e manutenzione secondo il modello SLA WellD: profili Micro, Base, Standard e Premium, ore a regia o in pacchetto.", ["Canone", "Pacchetto ore", "Allegato SLA"]],
  ["T4", "Formazione", "Corsi, masterclass e workshop, a corpo o per partecipante, con il programma in allegato.", ["Corsi", "Workshop"]],
  ["T5", "Consulenza e assessment", "Analisi, audit e design review a corpo, con un deliverable documentale.", ["Assessment", "Analisi"]],
  ["T6", "Servizi a canone", "SaaS, infrastruttura gestita e rivendita di licenze, con Allegato DPA facoltativo.", ["SaaS", "Hosting", "Licenze"]],
  ["T1+T3", "Progetto a corpo con SLA", "Un solo contratto per progetto, garanzia e manutenzione, con Allegato SLA.", ["Sviluppo", "Canone", "Allegato SLA"]],
] as const;

const wizardRows = (entity = "welld_ch") => db.offerTemplate.findMany({ where: { entity: entity as "welld_ch", format: "wizard" }, orderBy: { name: "asc" } });
const read = (query: string) => call("GET", `/offer-templates?${query}`, { as: "admin" });

describe("the wizard seeds (AC-9.1, AC-9.2)", () => {
  beforeEach(resetWorld);

  it("the first wizard read of welld_ch creates exactly seven active Italian wizard templates, named and described as the mockup, and the Koordy order form", async () => {
    const res = await read("entity=welld_ch&formats=wizard");
    expect(res.status).toBe(200);
    const items = res.json.items as { name: string; description: string; uses: string[]; language: string; format: string; seeded: boolean; archived: boolean; source: string }[];
    expect(items).toHaveLength(8);
    for (const [code, name, description, uses] of EXPECTED) {
      const found = items.find((item) => item.name === name);
      expect(found, code).toBeDefined();
      expect(found).toMatchObject({ description, uses, language: "it", format: "wizard", seeded: true, archived: false });
    }
    const rows = await wizardRows();
    expect(rows.map((row) => row.seedKey).sort()).toEqual([...EXPECTED.map(([code]) => `welld-ch-it-v2:${code}`), "welld_ch-product-v1:koordy"].sort());
    expect(items.find((item) => item.name === "Koordy — Modulo d'ordine SaaS")).toMatchObject({ language: "it", format: "wizard", seeded: true, archived: false });
    expect(rows.every((row) => row.createdBy === "system:crm-api" && row.updatedBy === "system:crm-api")).toBe(true);
  });

  it("archives the Italian legacy templates and leaves the English ones active (AC-9.2)", async () => {
    await read("entity=welld_ch&formats=wizard");
    const legacy = await db.offerTemplate.findMany({ where: { entity: "welld_ch", format: "sections" } });
    expect(legacy.length).toBeGreaterThan(0);
    for (const row of legacy) expect(row.archivedAt !== null, `${row.language} ${row.name}`).toBe(row.language === "it");
    expect(legacy.some((row) => row.language === "en" && row.archivedAt === null)).toBe(true);
  });

  it("five concurrent first reads still yield seven, and one Koordy", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => read("entity=welld_ch&formats=wizard")));
    for (const res of results) expect(res.status).toBe(200);
    expect(await wizardRows()).toHaveLength(8);
    const active = await db.offerTemplate.count({ where: { entity: "welld_ch", archivedAt: null, language: "it" } });
    expect(active).toBe(8);
  });

  it("is idempotent: a second read changes nothing", async () => {
    await read("entity=welld_ch&formats=wizard");
    const before = await db.offerTemplate.findMany({ orderBy: { id: "asc" }, select: { id: true, version: true, archivedAt: true } });
    await read("entity=welld_ch&formats=sections,wizard");
    const after = await db.offerTemplate.findMany({ orderBy: { id: "asc" }, select: { id: true, version: true, archivedAt: true } });
    expect(after).toEqual(before);
  });

  it("an archived seed is not re-created, and the others stay", async () => {
    const first = (await read("entity=welld_ch&formats=wizard")).json.items as { id: string; name: string; version: number }[];
    const target = first.find((item) => item.name === "Formazione")!;
    const archived = await call("POST", `/offer-templates/${target.id}/archive`, { as: "admin", ifMatch: target.version });
    expect(archived.status).toBe(200);
    const again = (await read("entity=welld_ch&formats=wizard")).json.items as { name: string }[];
    expect(again).toHaveLength(7);
    expect(again.some((item) => item.name === "Formazione")).toBe(false);
    expect(await wizardRows()).toHaveLength(8);
  });

  it("a read without `formats` seeds nothing and archives nothing", async () => {
    const res = await read("entity=welld_ch");
    expect(res.status).toBe(200);
    expect(await wizardRows()).toHaveLength(0);
    expect(await db.offerTemplate.count({ where: { entity: "welld_ch", archivedAt: { not: null } } })).toBe(0);
    expect((await read("entity=welld_ch&formats=sections")).status).toBe(200);
    expect(await wizardRows()).toHaveLength(0);
  });

  it("welld_it gets the same seven, made Italian, under its own keys, and its Italian legacy templates are archived (owner 2026-12-17)", async () => {
    const res = await read("entity=welld_it&formats=wizard");
    expect(res.status).toBe(200);
    const items = res.json.items as { name: string; description: string; uses: string[]; language: string; seeded: boolean }[];
    expect(items).toHaveLength(8);
    for (const [code, name, description, uses] of EXPECTED) {
      expect(items.find((item) => item.name === name), code).toMatchObject({ description, uses, language: "it", seeded: true });
    }
    const rows = await wizardRows("welld_it");
    expect(rows.map((row) => row.seedKey).sort()).toEqual([...EXPECTED.map(([code]) => `welld-it-it-v1:${code}`), "welld_it-product-v1:sparkle"].sort());
    for (const row of rows) {
      expect(row.source, row.name).not.toMatch(SWISS);
      expect(parseTemplate(row.source ?? "").problems.filter((problem) => problem.severity === "error"), row.name).toEqual([]);
    }
    const legacy = await db.offerTemplate.findMany({ where: { entity: "welld_it", format: "sections" } });
    expect(legacy.length).toBeGreaterThan(0);
    for (const row of legacy) expect(row.archivedAt !== null, `${row.language} ${row.name}`).toBe(row.language === "it");
    // welld_ch is untouched by welld_it's read
    expect(await wizardRows("welld_ch")).toHaveLength(0);
    // idempotent
    const before = await db.offerTemplate.findMany({ orderBy: { id: "asc" }, select: { id: true, version: true, archivedAt: true } });
    await read("entity=welld_it&formats=wizard");
    expect(await db.offerTemplate.findMany({ orderBy: { id: "asc" }, select: { id: true, version: true, archivedAt: true } })).toEqual(before);
  });

  it("welld_it's texts carry the owner's Italian terms in place of the Swiss ones, and nothing else differs in shape", () => {
    const all = WELLD_IT_IT_V1.map((seed) => seed.source).join("\n");
    expect(all).toContain("il foro competente è quello di Milano.");
    expect(all).toContain("Si applica il diritto italiano.");
    expect(all).toContain("le trasferte in Lombardia.");
    expect(all).toContain("giorni festivi nazionali italiani");
    expect(all).toContain("data center nell'Unione europea");
    expect(all).toContain("Garante per la protezione dei dati personali");
    expect(all).toContain("140 [VALUTA]/ora + IVA");
    expect(all).not.toMatch(SWISS);
    for (const [i, seed] of WELLD_IT_IT_V1.entries()) {
      const ch = BEFORE_SLA_MODEL[seed.code] ?? WELLD_CH_IT_V1[i]!.source;
      expect(seed.source.split("\n").length, seed.code).toBe(ch.split("\n").length);
    }
  });

  it("an active template that already has a seed's name does not fail the read: that seed waits, the rest are created", async () => {
    // a wizard template made by hand on a never-read entity (no legacy defaults were seeded beside it)
    await makeWizardTemplate({ name: "Formazione", language: "it" });
    const res = await read("entity=welld_ch&formats=wizard");
    expect(res.status).toBe(200);
    const names = (res.json.items as { name: string }[]).map((item) => item.name).sort();
    expect(names).toHaveLength(8);
    expect(names.filter((name) => name === "Formazione")).toHaveLength(1);
    expect(await db.offerTemplate.count({ where: { entity: "welld_ch", seedKey: "welld-ch-it-v2:T4" } })).toBe(0);
  });
});

describe("the catalog", () => {
  it("lists the seven codes with their seed keys, in the mockup's order", () => {
    expect(WELLD_CH_IT_V1.map((seed) => seed.code)).toEqual(EXPECTED.map(([code]) => code));
    for (const seed of WELLD_CH_IT_V1) {
      expect(seed.seedKey).toBe(`welld-ch-it-v2:${seed.code}`);
    }
    expect(WELLD_CH_IT_V1.find((seed) => seed.code === "T1+T3")?.mockupId).toBe("T13");
  });

  it("each seed parses with zero errors and fits the template columns", () => {
    for (const seed of WELLD_CH_IT_V1) {
      const errors = parseTemplate(seed.source).problems.filter((problem) => problem.severity === "error");
      expect(errors, seed.code).toEqual([]);
      expect(seed.source.length, seed.code).toBeLessThanOrEqual(150_000);
      expect(seed.name.length).toBeLessThanOrEqual(80);
      expect(seed.description.length).toBeLessThanOrEqual(160);
      expect(seed.uses.length).toBeLessThanOrEqual(6);
    }
  });

  it("the renames name only fields the seed declares (DD-48)", () => {
    expect(WELLD_CH_IT_V1_RENAMES.T4).toEqual([{ table: "MODULO", from: "ORE", to: "ORE_MODULO" }]);
    for (const [code, renames] of Object.entries(WELLD_CH_IT_V1_RENAMES)) {
      const seed = WELLD_CH_IT_V1.find((candidate) => candidate.code === code)!;
      const { ast } = parseTemplate(seed.source);
      for (const rename of renames) {
        const table = ast.tables.find((candidate) => candidate.name === rename.table);
        expect(table?.columns, `${code} ${rename.table}`).toContain(rename.to);
        expect(table?.columns).not.toContain(rename.from);
      }
    }
  });
});

describe("the product order forms (owner 2026-12-22)", () => {
  beforeEach(resetWorld);

  it("one per entity: Koordy for welld_ch, Sparkle for welld_it, each parsing with zero errors and fitting the template columns", () => {
    expect(PRODUCT_SEEDS.map((seed) => [seed.code, seed.entity, seed.seedKey])).toEqual([
      ["koordy", "welld_ch", "welld_ch-product-v1:koordy"],
      ["sparkle", "welld_it", "welld_it-product-v1:sparkle"],
    ]);
    for (const seed of PRODUCT_SEEDS) {
      const { ast, problems } = parseTemplate(seed.source);
      expect(problems, seed.code).toEqual([]);
      expect(seed.source.length, seed.code).toBeLessThanOrEqual(150_000);
      expect(seed.name.length).toBeLessThanOrEqual(80);
      expect(seed.description.length).toBeLessThanOrEqual(160);
      expect(seed.uses.length).toBeLessThanOrEqual(6);
      expect(seed.documentTitle.length).toBeLessThanOrEqual(60);
      // the order form, then the licence contract and its DPA, as the CRM's annexes
      expect(ast.annexes.map((annex) => annex.designation)).toEqual(["CG", "A"]);
      // "sezione 7" of the contract is its support section: the CRM numbers the annex's sections itself
      expect(ast.annexes[0]!.sections[6]!.heading).toBe("Supporto e livelli di servizio");
      // the issuer is the entity profile, never a written legal name (DD-59)
      expect(ast.fields.find((field) => field.name === "EMITTENTE")?.source).toBe("issuer");
      expect(seed.source).not.toContain("WellD Sagl");
      expect(seed.source).not.toContain("Via Pessina");
    }
  });

  it("each product's law and currency: Koordy Swiss, in francs, at Lugano; Sparkle Italian, in euro, at Genova", () => {
    const [koordy, sparkle] = PRODUCT_SEEDS;
    expect(koordy!.source).toContain("I canoni sono IVA esclusa e fatturati in franchi svizzeri.");
    expect(koordy!.source).toContain("Il presente Contratto è regolato dal diritto svizzero. Ogni controversia è soggetta alla giurisdizione esclusiva dei tribunali competenti di Lugano, Svizzera.");
    expect(sparkle!.source).toContain("I canoni sono IVA esclusa e fatturati in euro.");
    expect(sparkle!.source).toContain("Il presente Contratto è regolato dal diritto italiano. Ogni controversia è soggetta alla giurisdizione esclusiva dei tribunali competenti di Genova, Italia.");
    expect(sparkle!.source).toContain("Il presente DPA è regolato dal diritto italiano. Le controversie sono soggette alla giurisdizione esclusiva del tribunale di Genova, Italia.");
    expect(sparkle!.source).not.toContain("Lugano, Svizzera");
    // no Swiss reference survives in Sparkle's contract (owner 2026-12-22): the calendar, the data law, the transfers
    expect(sparkle!.source).not.toMatch(SWISS);
    expect(sparkle!.source).not.toMatch(/nLPD|IFPDT|SEE\b/);
    expect(sparkle!.source).toContain("esclusi i giorni festivi nazionali italiani");
    expect(sparkle!.source).toContain("in conformità con il Regolamento (UE) 2016/679 (GDPR) e la normativa italiana in materia di protezione dei dati personali.");
    expect(sparkle!.source).toContain("riconosciute dalla Commissione europea o dal Garante per la protezione dei dati personali.");
    // Koordy keeps the owner's Swiss text
    expect(koordy!.source).toContain("Calendario Ufficiale della Repubblica e Cantone Ticino");
    expect(koordy!.source).toContain("dall'IFPDT svizzero e dalla Commissione UE.");
  });

  it("is seeded once per entity with its document title, never into the other entity, and an archived one is not re-created", async () => {
    await read("entity=welld_ch&formats=wizard");
    await read("entity=welld_it&formats=wizard");
    const koordy = await db.offerTemplate.findMany({ where: { seedKey: "welld_ch-product-v1:koordy" } });
    const sparkle = await db.offerTemplate.findMany({ where: { seedKey: "welld_it-product-v1:sparkle" } });
    expect(koordy.map((row) => row.entity)).toEqual(["welld_ch"]);
    expect(sparkle.map((row) => row.entity)).toEqual(["welld_it"]);
    expect(koordy[0]).toMatchObject({ format: "wizard", language: "it", documentTitleIt: "MODULO D'ORDINE SAAS KOORDY", documentTitleEn: null, seedRevision: 1, createdBy: "system:crm-api" });
    expect(sparkle[0]).toMatchObject({ documentTitleIt: "MODULO D'ORDINE SAAS SPARKLE" });
    expect(koordy[0]!.source).toBe(product("welld_ch")[0]!.source);

    const archived = await call("POST", `/offer-templates/${koordy[0]!.id}/archive`, { as: "admin", ifMatch: koordy[0]!.version });
    expect(archived.status).toBe(200);
    await read("entity=welld_ch&formats=wizard");
    expect(await db.offerTemplate.count({ where: { seedKey: "welld_ch-product-v1:koordy" } })).toBe(1);
  });
});
