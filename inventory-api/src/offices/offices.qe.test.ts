/**
 * QE round, 2026-12-22 (specs/20261006-hardware-inventory US-14): the two clauses no existing test named.
 * AC-14.3 — disposing an asset held by an office clears the office like a person (return/lost/repair are in offices.test.ts).
 * AC-14.4 — the fiscal-year table shows the office's name as the holder.
 * Real routers + middleware over the harness, real Postgres.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, spyOn } from "bun:test";
import { OpenAPIHono } from "@hono/zod-openapi";
import { setupTestAuth } from "../test-support/testAuth";
import type { ResolvedPermission } from "../authz/resolveClient";
import { SEEDED_OFFICES, truncateInventoryTables } from "../test-support/dbCleanup";

const harness = setupTestAuth();
await harness.init();

const { db } = await import("../lib/db");
const { handleProblemError } = await import("../lib/problem");
const { officesRouter } = await import("./offices.routes");
const { disposeRouter } = await import("../ledger/dispose.routes");
const { fiscalYearReadRouter } = await import("../fiscal-years/read.routes");
const { __resetAuthzCacheForTests } = await import("../auth/authz.middleware");
const { __resetIdentityCacheForTests } = await import("../lib/identities");
const { eventChanges } = await import("../history/record");

const app = new OpenAPIHono();
app.route("/", officesRouter);
app.route("/", disposeRouter);
app.route("/", fiscalYearReadRouter);
app.onError((err, c) => handleProblemError(err, c.req.path) ?? c.json({ error: String(err) }, 500));

const ENTITY: ResolvedPermission["conditions"] = { attributes: [{ key: "entity", match: "user" }] };
const grant = (resource: string, action: string): ResolvedPermission => ({ resource, action, conditions: ENTITY });
const BOTH = [grant("asset", "manage"), grant("ledger", "manage")];
const AGNO = SEEDED_OFFICES[0].id;

let token: string;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeAll(async () => {
  token = await harness.signToken({ sub: "both-1", email: "both1@welld.ch", permEpoch: 1 });
});
beforeEach(async () => {
  await truncateInventoryTables();
  __resetAuthzCacheForTests();
  __resetIdentityCacheForTests();
  harness.setResolve(async () => ({ sub: "u", epoch: 1, permissions: BOTH, entity: "welld_ch", jobTitle: null }));
  fetchSpy = spyOn(globalThis, "fetch");
  fetchSpy.mockImplementation((async (_url: unknown, init?: RequestInit) => {
    const ids = (JSON.parse(String(init?.body)) as { ids: string[] }).ids;
    return Response.json({ users: ids.map((id) => ({ id, status: "active", name: `Name of ${id}` })) });
  }) as unknown as typeof fetch);
});
afterAll(async () => {
  fetchSpy?.mockRestore();
  await truncateInventoryTables();
});

const call = (method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

async function inStock(purchaseDate = "2026-03-01") {
  return db.asset.create({
    data: {
      entity: "welld_ch",
      currency: "CHF",
      category: "monitor",
      description: "Meeting-room screen",
      purchaseDate: new Date(purchaseDate),
      purchasePriceCents: 30000,
      status: "in_stock",
      createdByUserId: "seed",
    } as never,
  });
}

describe("AC-14.3: dispose clears the office like a person", () => {
  it("an asset held by an office is disposed, holds no office afterwards, and the history names the office as it was", async () => {
    const a = await inStock();
    expect((await call("POST", `/assets/${a.id}/office-assignment`, { officeId: AGNO })).status).toBe(200);
    const res = await call("POST", `/assets/${a.id}/dispose`, { disposedOn: "2026-06-30", reason: "scrapped" });
    expect(res.status).toBe(200);
    const row = await db.asset.findUniqueOrThrow({ where: { id: a.id } });
    expect([row.status, row.holderOfficeId, row.holderUserId]).toEqual(["disposed", null, null]);
    const events = await db.assetEvent.findMany({ where: { assetId: a.id }, orderBy: { createdAt: "asc" } });
    const last = events.at(-1)!;
    expect(last.action).toBe("disposed");
    expect(eventChanges(last.oldValue, last.newValue)).toContainEqual({ field: "office", from: "CH - Agno", to: null });
  });
});

describe("AC-14.4: the fiscal-year table shows the office as the holder", () => {
  it("a row of an asset held by an office carries the office's id and name, and no person holder", async () => {
    const a = await inStock("2025-03-01");
    await call("POST", `/assets/${a.id}/office-assignment`, { officeId: AGNO });
    const res = await call("GET", `/fiscal-years/welld_ch/${new Date().getUTCFullYear()}`);
    expect(res.status).toBe(200);
    const view = (await res.json()) as { assets: Array<Record<string, any>> };
    const row = view.assets.find((r) => r["assetId"] === a.id)!;
    expect(row["office"]).toEqual({ id: AGNO, name: "CH - Agno" });
    expect(row["holder"]).toBeNull();
  });
});
