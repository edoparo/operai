import { beforeEach, describe, expect, it, spyOn } from "bun:test";
import { PDFDocument } from "pdf-lib";
import {
  bucket,
  call,
  db,
  generateWizardOffer,
  insertOfferRow,
  makeDraftTemplate,
  readyDealWithProfiles,
  resetWorld,
  storedPdfAttachment,
  wizardOfferSnapshot,
} from "../test-support/world";
import { deflatedRun, objStmBombPdf } from "../test-support/pdfBuild";

/**
 * The offer routes that remain (specs/20261101-crm-sales-flow US-4; specs/20261102-crm-offer-document US-7, US-8): list,
 * download, mark sent, delete, and the numbering they share with the wizard's generate. Offers are made by the wizard
 * (`generateWizardOffer`) or, for the origins no route makes any more, inserted as rows (`insertOfferRow`).
 */
const YEAR = new Date().getUTCFullYear();

beforeEach(resetWorld);

const markSent = (dealId: string, offerId: string) => call("POST", `/deals/${dealId}/offers/${offerId}/sent`);

/** One wizard template per test: the offers of every deal are made from it. */
async function world() {
  const template = await makeDraftTemplate();
  const generate = (dealId: string, options: Parameters<typeof generateWizardOffer>[1] = {}) =>
    generateWizardOffer(dealId, { templateId: template.id, ...options });
  const generateSent = async (dealId: string) => {
    const res = await generate(dealId);
    if (res.status === 201) await markSent(dealId, res.json.id);
    return res;
  };
  return { template, generate, generateSent };
}

/** A classic (018 dialog) contract offer, as the removed `POST /deals/{id}/offers` stored it: no `wizard` member. */
const classicSnapshot = (over: Record<string, unknown> = {}) => {
  const { wizard: _wizard, ...contract } = wizardOfferSnapshot({ template: { id: "template-classic", name: "Training" } });
  return { ...contract, ...over };
};

describe("the classic offer routes are gone (2026-12-18)", () => {
  it("draft, generate, form and edit answer 404, whatever the offer", async () => {
    const { deal } = await readyDealWithProfiles();
    const classic = await insertOfferRow(deal.id, classicSnapshot());
    const template = (await call("GET", "/offer-templates?entity=welld_ch")).json.items[0];
    const answers = [
      await call("GET", `/deals/${deal.id}/offers/draft?templateId=${template.id}`),
      await call("POST", `/deals/${deal.id}/offers`, { body: { templateId: template.id } }),
      await call("GET", `/deals/${deal.id}/offers/${classic.id}/form`),
      await call("PUT", `/deals/${deal.id}/offers/${classic.id}`, { body: { templateId: template.id }, ifMatch: 1 }),
    ];
    expect(answers.map((res) => res.status)).toEqual([404, 404, 404, 404]);
    expect(await db.dealOffer.count()).toBe(1);
    expect(await db.offerSequence.count()).toBe(0);
    expect((await db.dealOffer.findUniqueOrThrow({ where: { id: classic.id } })).version).toBe(classic.version);
  });
});

describe("offer numbering (D-5), through the wizard's generate", () => {
  it("takes the next number per entity and year; later versions of a deal add r1, r2…", async () => {
    const { generate, generateSent } = await world();
    const a = await readyDealWithProfiles();
    const b = await readyDealWithProfiles();
    expect((await generateSent(a.deal.id)).json.reference).toBe(`0001/${YEAR}`);
    expect((await generate(b.deal.id)).json.reference).toBe(`0002/${YEAR}`);
    const again = await generateSent(a.deal.id);
    expect(again.json).toMatchObject({ number: 2, reference: `0001/${YEAR}r1` });
    expect((await generate(a.deal.id)).json.reference).toBe(`0001/${YEAR}r2`);
    // a number is only taken by a deal's FIRST offer
    expect((await db.offerSequence.findFirstOrThrow()).last).toBe(2);
  });

  it("counts per entity", async () => {
    const ch = await readyDealWithProfiles();
    const it = await readyDealWithProfiles({ entity: "welld_it" });
    expect((await generateWizardOffer(ch.deal.id)).json.reference).toBe(`0001/${YEAR}`);
    expect((await generateWizardOffer(it.deal.id)).json.reference).toBe(`0001/${YEAR}`);
  });

  it("never hands out the same number twice when deals generate at once", async () => {
    const { generate } = await world();
    const deals = [await readyDealWithProfiles(), await readyDealWithProfiles(), await readyDealWithProfiles()];
    const results = await Promise.all(deals.map((d) => generate(d.deal.id)));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(results.map((r) => r.json.reference).sort()).toEqual([`0001/${YEAR}`, `0002/${YEAR}`, `0003/${YEAR}`]);
  });

  it("keeps a deal's number and year across a year change, and a deleted revision leaves its gap", async () => {
    const { generate, generateSent } = await world();
    const { deal } = await readyDealWithProfiles();
    const first = await generateSent(deal.id);
    await db.dealOffer.update({ where: { id: first.json.id }, data: { sequenceYear: YEAR - 1, sequenceNo: 17 } });
    const second = await generate(deal.id);
    expect(second.json.reference).toBe(`0017/${YEAR - 1}r1`);
    expect((await call("DELETE", `/deals/${deal.id}/offers/${second.json.id}`)).status).toBe(204);
    const third = await generate(deal.id);
    expect(third.json.reference).toBe(`0017/${YEAR - 1}r2`);
    // the counter of the current year was not touched by the revisions
    expect(await db.offerSequence.count({ where: { year: YEAR } })).toBe(1);
  });

  it("a deal whose earlier offers were all deleted unsent takes a new number, from the numbering setting", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    const first = await generate(deal.id);
    expect(first.json.reference).toBe(`0001/${YEAR}`);
    expect((await call("DELETE", `/deals/${deal.id}/offers/${first.json.id}`)).status).toBe(204);
    expect((await call("PUT", "/offer-sequences/welld_ch", { body: { year: YEAR, next: 42 } })).status).toBe(200);
    const second = await generate(deal.id);
    expect(second.json.reference).toBe(`0042/${YEAR}`);
    // a further version keeps the new number; the deleted 0001 stays a gap
    await markSent(deal.id, second.json.id);
    expect((await generate(deal.id)).json.reference).toBe(`0042/${YEAR}r1`);
  });

  it("a deleted offer the client received still holds the deal's number", async () => {
    const { generate, generateSent } = await world();
    const { deal } = await readyDealWithProfiles();
    const first = await generateSent(deal.id);
    expect((await call("DELETE", `/deals/${deal.id}/offers/${first.json.id}`)).status).toBe(204);
    expect((await generate(deal.id)).json.reference).toBe(`0001/${YEAR}r1`);
  });

  it("a new offer is refused while the newest one has not been sent (AC-7.1)", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    const first = await generate(deal.id);
    expect(first.json.sent).toBeNull();
    const refused = await generate(deal.id);
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("offer_not_sent");
    await markSent(deal.id, first.json.id);
    expect((await generate(deal.id)).json.reference).toBe(`0001/${YEAR}r1`);
  });
});

describe("a deal PDF is bounded before pdf-lib loads it (security M-7)", () => {
  it("422 attachment_unreadable naming the file for an object-stream bomb, with PDFDocument.load never called on it", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    const bomb = objStmBombPdf(await deflatedRun(16)); // about 16 KB, 16 MiB inflated: over the 8 MiB non-image cap
    const bad = await storedPdfAttachment(deal.id, "bomb.pdf", bomb);
    const load = spyOn(PDFDocument, "load");
    try {
      const res = await generate(deal.id, { change: (answers) => (answers.attachmentIds = [bad.id]) });
      expect(res.status).toBe(422);
      expect(res.json).toMatchObject({ code: "attachment_unreadable", fileName: "bomb.pdf" });
      expect(load.mock.calls.some(([bytes]) => bytes === bomb || (bytes as Uint8Array).byteLength === bomb.byteLength)).toBe(false);
    } finally {
      load.mockRestore();
    }
    expect(await db.dealOffer.count()).toBe(0);
  });
});

describe("offer list, download and delete", () => {
  it("downloads through a presigned link named after the reference; deleting keeps the number used", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    const offer = (await generate(deal.id)).json;
    const link = await call("GET", `/deals/${deal.id}/offers/${offer.id}/download`, { as: "admin" });
    expect(link.json.url).toContain("?signed");
    // The Drive convention: WellD_<entity>_<client>_<deal initials>_<reference without the slash>.pdf
    expect(bucket.downloads.at(-1)).toMatch(/^WellD_CH_ACME[0-9A-F]{6}_GA_\d{8}\.pdf$/);
    expect(bucket.downloads.at(-1)).toEndWith(`_${offer.reference.replace("/", "")}.pdf`);
    // A file code set on the deal replaces the initials, for offers already issued too (named at download).
    await db.deal.update({ where: { id: deal.id }, data: { fileCode: "PCS" } });
    await call("GET", `/deals/${deal.id}/offers/${offer.id}/download`, { as: "admin" });
    expect(bucket.downloads.at(-1)).toMatch(/^WellD_CH_ACME[0-9A-F]{6}_PCS_\d{8}\.pdf$/);

    expect((await call("DELETE", `/deals/${deal.id}/offers/${offer.id}`, { as: "managerNoMoney" })).status).toBe(403);
    expect((await call("DELETE", `/deals/${deal.id}/offers/${offer.id}`, { as: "admin" })).status).toBe(204);
    expect(bucket.deleted).toHaveLength(1);
    expect((await call("GET", `/deals/${deal.id}/offers/${offer.id}/download`, { as: "admin" })).status).toBe(404);
    const next = await generate(deal.id);
    expect(next.json.number).toBe(2);
    const list = await call("GET", `/deals/${deal.id}/offers`, { as: "admin" });
    expect(list.json.items.map((o: { number: number; deleted: boolean }) => [o.number, o.deleted])).toEqual([
      [2, false],
      [1, true],
    ]);
  });

  it("keeps listing and downloading specs/20261101-crm-sales-flow offers (OF-… reference, legacy snapshot)", async () => {
    const { deal } = await readyDealWithProfiles();
    const legacy = {
      language: "en",
      number: 1,
      reference: "OF-2026-ABC123-1",
      issuedOn: "2026-10-01",
      validUntil: "2026-10-31",
      issuer: { legalName: "wellD SA", addressLines: [], vatNumber: null, iban: null },
      client: { name: "Acme", addressLines: [], contact: null },
      title: "Grid analytics",
      scope: { aiAssisted: true, releases: [], manDaysTenths: 156 },
      priceCents: 8_500_050,
      currency: "CHF",
      terms: null,
      preparedBy: null,
    };
    const row = await db.dealOffer.create({
      data: {
        dealId: deal.id,
        number: 1,
        language: "en",
        priceCents: 8_500_050n,
        currency: "CHF",
        validityDays: 30,
        snapshot: legacy,
        objectKey: `offers/${deal.id}/legacy.pdf`,
        sizeBytes: 10,
        createdBy: "user-admin",
      },
    });
    const list = await call("GET", `/deals/${deal.id}/offers`);
    expect(list.json.items[0]).toMatchObject({
      reference: "OF-2026-ABC123-1",
      priceCents: 8_500_050,
      yearlyCents: 0,
      aiAssisted: true,
      manDaysTenths: 156,
      validUntil: "2026-10-31",
      templateName: null,
      origin: "summary",
    });
    expect((await call("GET", `/deals/${deal.id}/offers/${row.id}/download`)).status).toBe(200);
    // an offer issued before the convention is named by it too
    expect(bucket.downloads.at(-1)).toMatch(/^WellD_CH_ACME[0-9A-F]{6}_GA_OF-2026-ABC123-1\.pdf$/);
    // a new offer on the same deal starts the new numbering at the entity's counter, with no revision
    const fresh = await generateWizardOffer(deal.id);
    expect(fresh.json).toMatchObject({ number: 2, reference: `0001/${YEAR}` });
  });

  it("an offer made with the classic dialog still lists, downloads, is marked sent and is deleted; nothing renders it again", async () => {
    const { deal } = await readyDealWithProfiles();
    const row = await insertOfferRow(deal.id, classicSnapshot({ reference: `0007/${YEAR}` }));
    const puts = bucket.objects.size;

    const list = await call("GET", `/deals/${deal.id}/offers`);
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({ id: row.id, reference: `0007/${YEAR}`, origin: "sections", templateName: "Training", sent: null });

    expect((await call("GET", `/deals/${deal.id}/offers/${row.id}/download`)).json.url).toContain("?signed");
    expect(bucket.downloads.at(-1)).toEndWith(`_0007${YEAR}.pdf`);

    const sent = await markSent(deal.id, row.id);
    expect(sent.status).toBe(200);
    expect(sent.json).toMatchObject({ id: row.id, origin: "sections", version: row.version + 1, sent: { by: { id: "user-admin" } } });

    expect((await call("DELETE", `/deals/${deal.id}/offers/${row.id}`)).status).toBe(204);
    expect(bucket.deleted).toEqual([row.objectKey]);
    expect((await call("GET", `/deals/${deal.id}/offers`)).json.items[0]).toMatchObject({ id: row.id, deleted: true });
    // the stored snapshot is as it was, and no PDF was drawn for it
    expect((await db.dealOffer.findUniqueOrThrow({ where: { id: row.id } })).snapshot).toEqual(row.snapshot as object);
    expect(bucket.objects.size).toBe(puts);
  });
});

describe("entity profiles", () => {
  it("are written by deal:manage over that entity only, with the place of issue", async () => {
    const profile = { offerTermsEn: "Payment within 30 days.", offerTermsIt: "Pagamento a 30 giorni." };
    expect((await call("PUT", "/entity-profiles/welld_it", { as: "salesCh", body: profile })).json.code).toBe("out_of_scope");
    const saved = await call("PUT", "/entity-profiles/welld_ch", { as: "salesCh", body: { ...profile, placeOfIssue: " Lugano " } });
    expect(saved.json).toMatchObject({ entity: "welld_ch", placeOfIssue: "Lugano", letterhead: null });
    const list = await call("GET", "/entity-profiles", { as: "salesCh" });
    expect(list.json.items).toHaveLength(1);
  });
});

describe("marking an offer sent (specs/20261102-crm-offer-document US-7)", () => {
  it("freezes the offer, moves the deal to Offer sent, and is idempotent (AC-7.2–7.4)", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    await call("POST", `/deals/${deal.id}/stage`, { ifMatch: (await call("GET", `/deals/${deal.id}`)).json.version, body: { stage: "proposal" } });
    const created = await generate(deal.id);
    const sent = await markSent(deal.id, created.json.id);
    expect(sent.json.sent).toMatchObject({ by: { id: "user-admin" } });
    expect(sent.headers.get("ETag")).toBe(`"${sent.json.version}"`);
    expect((await call("GET", `/deals/${deal.id}`)).json.stage).toBe("negotiation");
    // idempotent: the first moment stays
    expect((await markSent(deal.id, created.json.id)).json.sent.at).toBe(sent.json.sent.at);
    // a sent wizard offer is no longer edited: a draft that would edit it is refused
    const edit = await call("POST", `/deals/${deal.id}/offer-draft`, {
      body: { target: { kind: "edit", offerId: created.json.id } },
      headers: { "If-None-Match": "*" },
    });
    expect(edit.json.code).toBe("offer_sent");
  });

  it("a deal already past Offer sent keeps its stage", async () => {
    const { generate } = await world();
    const { deal } = await readyDealWithProfiles();
    const created = await generate(deal.id);
    const won = await call("POST", `/deals/${deal.id}/stage`, { ifMatch: (await call("GET", `/deals/${deal.id}`)).json.version, body: { stage: "won" } });
    expect(won.status).toBe(200);
    await markSent(deal.id, created.json.id);
    expect((await call("GET", `/deals/${deal.id}`)).json.stage).toBe("won");
  });

  it("needs deal:manage in scope, for an offer from before offer documents too", async () => {
    const { deal } = await readyDealWithProfiles();
    const legacy = await insertOfferRow(deal.id, { reference: "OF-2026-ABC123-1", validUntil: "2026-10-31", scope: { aiAssisted: false, manDaysTenths: 0 } });
    expect((await call("POST", `/deals/${deal.id}/offers/${legacy.id}/sent`, { as: "consultant" })).status).toBe(403);
    expect((await call("POST", `/deals/${deal.id}/offers/${legacy.id}/sent`)).status).toBe(200);
  });
});

describe("offer numbering setting (specs/20261102-crm-offer-document US-8)", () => {
  const seq = (entity = "welld_ch", as: "admin" | "salesCh" | "consultant" = "admin") => call("GET", `/offer-sequences/${entity}`, { as });
  const setSeq = (next: number, year = YEAR, entity = "welld_ch", as: "admin" | "salesCh" | "consultant" = "admin") =>
    call("PUT", `/offer-sequences/${entity}`, { as, body: { year, next } });

  it("starts at 1; setting the next number makes the next new offer take it (AC-8.1)", async () => {
    expect((await seq()).json).toEqual({ entity: "welld_ch", year: YEAR, next: 1, lowestAllowed: 1 });
    expect((await setSeq(19)).json).toMatchObject({ next: 19, lowestAllowed: 1 });
    const { deal } = await readyDealWithProfiles();
    expect((await generateWizardOffer(deal.id)).json.reference).toBe(`0019/${YEAR}`);
    expect((await seq()).json).toMatchObject({ next: 20, lowestAllowed: 20 });
    // the other entity is untouched
    expect((await seq("welld_it")).json.next).toBe(1);
  });

  it("never goes back to a number an offer already carries, deleted ones included (AC-8.2)", async () => {
    const { deal } = await readyDealWithProfiles();
    const first = await generateWizardOffer(deal.id);
    expect(first.json.reference).toBe(`0001/${YEAR}`);
    await call("DELETE", `/deals/${deal.id}/offers/${first.json.id}`);
    const refused = await setSeq(1);
    expect(refused.status).toBe(409);
    expect(refused.json).toMatchObject({ code: "offer_number_used", lowestAllowed: 2 });
    // lowering to an unused number is fine: 50 was never printed
    expect((await setSeq(50)).status).toBe(200);
    expect((await setSeq(2)).json.next).toBe(2);
  });

  it("this year or the next only; deal:manage over the entity and the financials (AC-8.3)", async () => {
    expect((await setSeq(5, YEAR - 1)).json.code).toBe("year_out_of_range");
    expect((await setSeq(5, YEAR + 1)).json).toMatchObject({ year: YEAR + 1, next: 5 });
    expect((await setSeq(10_000)).status).toBe(422);
    expect((await seq("welld_ch", "consultant")).status).toBe(403);
    expect((await setSeq(5, YEAR, "welld_it", "salesCh")).json.code).toBe("out_of_scope");
  });
});
