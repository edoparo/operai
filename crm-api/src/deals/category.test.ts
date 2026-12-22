import { beforeEach, describe, expect, it } from "bun:test";
import { call, makeCompany, makeDeal, resetWorld } from "../test-support/world";

/** 2026-12-22 (owner): consulting, training and licence deals; only consulting is estimated. */
describe("deal category", () => {
  beforeEach(resetWorld);

  const move = (dealId: string, stage: string, ifMatch: number) =>
    call("POST", `/deals/${dealId}/stage`, { as: "salesCh", ifMatch, body: { stage } });

  it("is consulting by default, and is listed and filtered by", async () => {
    const company = await makeCompany();
    const consulting = await makeDeal(company.id, {}, "salesCh");
    const training = await makeDeal(company.id, { category: "training", title: "Kotlin course" }, "salesCh");
    expect(consulting.category).toBe("consulting");
    expect(training.category).toBe("training");

    const listed = await call("GET", "/deals?category=training", { as: "salesCh" });
    expect(listed.json.items.map((deal: { id: string }) => deal.id)).toEqual([training.id]);
    expect((await call("GET", "/deals?category=other", { as: "salesCh" })).status).toBe(422);
  });

  it("narrows the pipeline's figures to one category", async () => {
    const company = await makeCompany();
    await makeDeal(company.id, {}, "salesCh");
    await makeDeal(company.id, { category: "training" }, "salesCh");
    await makeDeal(company.id, { category: "training" }, "salesCh");
    const count = (json: { stages: { count: number }[] }) => json.stages.reduce((sum, stage) => sum + stage.count, 0);
    expect(count((await call("GET", "/pipeline", { as: "salesCh" })).json)).toBe(3);
    expect(count((await call("GET", "/pipeline?category=training", { as: "salesCh" })).json)).toBe(2);
    expect(count((await call("GET", "/pipeline?category=licence", { as: "salesCh" })).json)).toBe(0);
    expect((await call("GET", "/pipeline?category=other", { as: "salesCh" })).status).toBe(422);
  });

  it("lets a training or licence deal reach proposal and won without an estimate", async () => {
    const company = await makeCompany();
    for (const category of ["training", "licence", "sla"]) {
      const deal = await makeDeal(company.id, { category, stage: "qualified" }, "salesCh");
      expect((await move(deal.id, "proposal", 1)).json).toMatchObject({ stage: "proposal" });
      expect((await move(deal.id, "won", 2)).json).toMatchObject({ stage: "won" });
    }
    // A consulting or fixed-price deal is still gated.
    for (const category of ["consulting", "fixed_price"]) {
      const estimated = await makeDeal(company.id, { category, stage: "qualified" }, "salesCh");
      expect((await move(estimated.id, "proposal", 1)).json.code).toBe("estimate_not_ready");
    }
  });

  it("refuses an estimate request or an override on a training or licence deal", async () => {
    const company = await makeCompany();
    const deal = await makeDeal(company.id, { category: "licence", stage: "qualified" }, "salesCh");
    const requested = await call("POST", `/deals/${deal.id}/estimate`, { as: "salesCh", body: { technicalUserId: "user-tech" } });
    expect(requested.json).toMatchObject({ status: 409, code: "estimate_not_needed" });
    const overridden = await call("POST", `/deals/${deal.id}/estimate/override`, { as: "salesCh", body: { reason: "No time" } });
    expect(overridden.json).toMatchObject({ status: 409, code: "estimate_not_needed" });
  });

  it("keeps a deal with a linked estimate consulting until the estimate is unlinked", async () => {
    const company = await makeCompany();
    const deal = await makeDeal(company.id, { stage: "qualified" }, "salesCh");
    const requested = await call("POST", `/deals/${deal.id}/estimate`, { as: "salesCh", body: { technicalUserId: "user-tech" } });
    expect(requested.status).toBe(201);
    const refused = await call("PATCH", `/deals/${deal.id}`, { as: "salesCh", ifMatch: 1, body: { category: "training" } });
    expect(refused.json).toMatchObject({ status: 409, code: "estimate_linked" });

    expect((await call("DELETE", `/deals/${deal.id}/estimate`, { as: "salesCh" })).status).toBe(200);
    const changed = await call("PATCH", `/deals/${deal.id}`, { as: "salesCh", ifMatch: 1, body: { category: "training" } });
    expect(changed.json).toMatchObject({ category: "training" });
    expect((await move(deal.id, "proposal", 2)).json).toMatchObject({ stage: "proposal" });
  });

  it("opens the offer wizard of a training deal without an estimate", async () => {
    const company = await makeCompany();
    const deal = await makeDeal(company.id, { category: "training", stage: "qualified" }, "salesCh");
    const context = await call("GET", `/deals/${deal.id}/offer-wizard/context`, { as: "salesCh" });
    expect(context.status).toBe(200);
    expect(context.json.estimate).toMatchObject({ state: "not_needed" });
  });
});
