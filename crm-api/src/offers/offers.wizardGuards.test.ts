/**
 * Offers of every origin beside the wizard (specs/20261115-crm-offer-wizard T28; AC-7.3, AC-9.4): the offers list says where
 * each offer came from. The classic routes that refused the wizard's records (prefill, generate, form, edit) were removed
 * on 2026-12-18; what remains is that every origin still lists and downloads.
 */

import { beforeEach, describe, expect, it } from "bun:test";
import { call, insertOfferRow, makeReadyDeal, resetWorld, wizardOfferSnapshot } from "../test-support/world";

const SUMMARY_SNAPSHOT = { reference: "OF-2026-ABC123-1", validUntil: "2026-10-31", scope: { aiAssisted: false, manDaysTenths: 0 } };

/** A deal with a classic contract offer, a 018-summary offer and a wizard offer, each as its route stored it. */
async function world() {
  const { deal } = await makeReadyDeal();
  const { wizard: _wizard, ...classic } = wizardOfferSnapshot({ template: { id: "template-classic", name: "Training" } });
  const contract = await insertOfferRow(deal.id, classic, { number: 1, sent: true });
  const summary = await insertOfferRow(deal.id, SUMMARY_SNAPSHOT, { number: 2, language: "en" });
  const wizard = await insertOfferRow(deal.id, wizardOfferSnapshot({ reference: "0001/2026r1" }), { number: 3, sent: true });
  return { deal, contract, summary, wizard };
}

describe("the offers list reports where each offer came from (AC-7.3)", () => {
  beforeEach(resetWorld);

  it("a 018-summary offer is `summary`, a classic contract offer `sections`, a wizard offer `wizard`", async () => {
    const { deal, contract, summary, wizard } = await world();
    const items = (await call("GET", `/deals/${deal.id}/offers`)).json.items as { id: string; origin: string }[];
    expect(Object.fromEntries(items.map((item) => [item.id, item.origin]))).toEqual({
      [contract.id]: "sections",
      [summary.id]: "summary",
      [wizard.id]: "wizard",
    });
  });

  it("a read-only holder sees the same origins", async () => {
    const { deal } = await world();
    const res = await call("GET", `/deals/${deal.id}/offers`, { as: "salesCh" });
    expect(res.status).toBe(200);
    expect((res.json.items as { origin: string }[]).map((item) => item.origin).sort()).toEqual(["sections", "summary", "wizard"]);
  });
});

describe("every origin keeps downloading (AC-9.4)", () => {
  beforeEach(resetWorld);

  it("a classic contract offer and a wizard offer download through their stored objects", async () => {
    const { deal, contract, wizard } = await world();
    for (const offer of [contract, wizard]) {
      const link = await call("GET", `/deals/${deal.id}/offers/${offer.id}/download`);
      expect(link.status).toBe(200);
      expect(link.json.url).toContain(offer.objectKey);
    }
  });
});

describe("a stored 018 summary-kind offer survives the removal of its renderer (QE round 9)", () => {
  beforeEach(resetWorld);

  it("is listed and downloaded through its stored object; nothing re-renders it", async () => {
    const { deal, summary } = await world();
    const link = await call("GET", `/deals/${deal.id}/offers/${summary.id}/download`, { as: "admin" });
    expect(link.status).toBe(200);
    expect(link.json.url).toContain(summary.objectKey);
    const list = await call("GET", `/deals/${deal.id}/offers`, { as: "admin" });
    expect(list.status).toBe(200);
    expect(list.json.items.some((o: { id: string }) => o.id === summary.id)).toBe(true);
  });
});
