/** The OpenAPI document of the runs routes: the contract social-ui's Sync card is built against (AC-4.12 to AC-4.14). */
import { describe, expect, it } from "bun:test";
import { app } from "../../test-support/world";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const doc: any = await (await app.request("/openapi.json")).json();

describe("/openapi.json: runs", () => {
  it("lists the three routes", () => {
    const listed = Object.entries(doc.paths).flatMap(([path, item]) => Object.keys(item as object).map((method) => `${method.toUpperCase()} ${path}`));
    expect(listed.filter((id) => /\/sync$|\/runs|\/v1\/runs/.test(id)).sort()).toEqual(["GET /v1/accounts/{id}/runs", "GET /v1/runs/{id}", "POST /v1/accounts/{id}/sync"]);
  });
  it("Sync now answers 202, 404, 409 and 429; the list takes limit 1..20", () => {
    const sync = doc.paths["/v1/accounts/{id}/sync"].post;
    expect(Object.keys(sync.responses).sort()).toEqual(["202", "404", "409", "429"]);
    const limit = doc.paths["/v1/accounts/{id}/runs"].get.parameters.find((p: { name: string }) => p.name === "limit");
    expect(limit.schema).toMatchObject({ type: "integer", minimum: 1, maximum: 20 });
  });
});
