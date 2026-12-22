import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { db } from "../lib/db";
import { recipientsOf, setNotifierForTests, type NotifyEvent } from "../lib/notify";
import { call, makeCompany, makeDeal, resetWorld } from "../test-support/world";

/** 2026-12-22 (owner): every deal of one owner (often a person who left) given to another at once. */
describe("POST /deals/reassign", () => {
  let events: (NotifyEvent & { to: string[] })[];

  beforeEach(async () => {
    await resetWorld();
    events = [];
    setNotifierForTests({
      async notify(event) {
        events.push({ ...event, to: recipientsOf(event) });
      },
    });
  });
  afterEach(() => setNotifierForTests(null));

  /** Deals owned by the deleted account `user-gone`: made by the admin, then handed over in the database. */
  const goneDeals = async (entities: ("welld_ch" | "welld_it")[]) => {
    const deals = [];
    for (const entity of entities) {
      const company = await makeCompany({ entity });
      deals.push(await makeDeal(company.id));
    }
    await db.deal.updateMany({ where: { id: { in: deals.map((d) => d.id) } }, data: { ownerUserId: "user-gone" } });
    // A closed deal is reassigned too.
    await db.deal.update({ where: { id: deals[0]!.id }, data: { stage: "won", closedAt: new Date() } });
    events.length = 0;
    return deals;
  };

  it("gives every deal of the caller's entities to the new owner, any stage, and counts the others", async () => {
    const [ch1, ch2, it1] = await goneDeals(["welld_ch", "welld_ch", "welld_it"]);
    const res = await call("POST", "/deals/reassign", {
      as: "salesCh",
      body: { fromUserId: "user-gone", toUserId: "user-sales-ch" },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ reassigned: 2, outOfScope: 1 });

    const rows = await db.deal.findMany({ where: { id: { in: [ch1.id, ch2.id, it1.id] } } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(ch1.id)!.ownerUserId).toBe("user-sales-ch");
    expect(byId.get(ch1.id)!.version).toBe(ch1.version + 1);
    expect(byId.get(ch2.id)!.ownerUserId).toBe("user-sales-ch");
    expect(byId.get(it1.id)!.ownerUserId).toBe("user-gone");

    // An edit from the picture before the reassignment is refused.
    const stale = await call("PATCH", `/deals/${ch1.id}`, { as: "salesCh", ifMatch: ch1.version, body: { title: "Late" } });
    expect(stale.status).toBe(409);
  });

  it("an admin reassigns across both entities, and the owner filter no longer lists the deleted account", async () => {
    await goneDeals(["welld_ch", "welld_it"]);
    const res = await call("POST", "/deals/reassign", {
      as: "admin",
      body: { fromUserId: "user-gone", toUserId: "user-sales-ch" },
    });
    expect(res.json).toEqual({ reassigned: 2, outOfScope: 0 });
    const owners = await call("GET", "/deals/owners", { as: "admin" });
    expect(owners.json.items.map((person: { id: string }) => person.id)).not.toContain("user-gone");
  });

  it("tells the new owner once, by email too, with a link to their pipeline", async () => {
    await goneDeals(["welld_ch", "welld_ch"]);
    await call("POST", "/deals/reassign", { as: "admin", body: { fromUserId: "user-gone", toUserId: "user-sales-ch" } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "deals_owner",
      dealId: null,
      to: ["user-sales-ch"],
      email: true,
      href: "/crm/pipeline?owner=user-sales-ch",
      title: "You own 2 deals",
    });

    // Nothing moved, nobody told.
    events.length = 0;
    const none = await call("POST", "/deals/reassign", { as: "admin", body: { fromUserId: "user-gone", toUserId: "user-sales-ch" } });
    expect(none.json).toEqual({ reassigned: 0, outOfScope: 0 });
    expect(events).toHaveLength(0);
  });

  it("refuses the same owner, a new owner who is not a CRM user, and a caller who does not manage deals", async () => {
    await goneDeals(["welld_ch"]);
    const same = await call("POST", "/deals/reassign", { as: "admin", body: { fromUserId: "user-gone", toUserId: "user-gone" } });
    expect(same.json).toMatchObject({ status: 422, code: "same_owner" });
    const gone = await call("POST", "/deals/reassign", { as: "admin", body: { fromUserId: "user-sales-ch", toUserId: "user-gone" } });
    expect(gone.status).toBe(422);
    const outsider = await call("POST", "/deals/reassign", { as: "outsider", body: { fromUserId: "user-gone", toUserId: "user-outsider" } });
    expect(outsider.status).toBe(403);
    const consultant = await call("POST", "/deals/reassign", { as: "consultant", body: { fromUserId: "user-gone", toUserId: "user-consultant" } });
    expect(consultant.status).toBe(403);
    const extra = await call("POST", "/deals/reassign", { as: "admin", body: { fromUserId: "user-gone", toUserId: "user-sales-ch", all: true } });
    expect(extra.status).toBe(422);
    expect((await db.deal.count({ where: { ownerUserId: "user-gone" } }))).toBe(1);
  });
});
