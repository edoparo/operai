/** The OpenAPI document of the brand and account routes: the contract the UI is built against, read from the served document. */
import { describe, expect, it } from "bun:test";
import { app } from "../../test-support/world";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const doc: any = await (await app.request("/openapi.json")).json();
const schemas = doc.components.schemas;

describe("/openapi.json (AC-2.10, AC-3.7)", () => {
  it("TokenView has exactly the six fields, and the document names no credential member anywhere", () => {
    expect(Object.keys(schemas.TokenView.properties).sort()).toEqual(["expiresAt", "lastErrorAt", "lastErrorCode", "lastRefreshedAt", "reason", "state"]);
    expect(JSON.stringify(doc)).not.toMatch(/"(accessToken|access_token|ciphertext|iv)":/);
  });
  it("AccountView, BrandView and RunView carry the plan's members", () => {
    expect(Object.keys(schemas.AccountView.properties).sort()).toEqual(["brand", "createdAt", "id", "lastRun", "platform", "platformAccountId", "sync", "token", "username", "version"]);
    expect(Object.keys(schemas.BrandView.properties).sort()).toEqual(["archived", "archivedAt", "createdAt", "id", "name", "updatedAt", "version"]);
    expect(schemas.RunView.properties).not.toHaveProperty("errorMessage");
    expect(schemas.RunView.properties).not.toHaveProperty("requestedBy");
  });
  it("lists the brand and account routes with their methods (and the runs and metrics under an account), and no DELETE or PUT", () => {
    const listed = Object.entries(doc.paths).flatMap(([path, item]) => Object.keys(item as object).map((method) => `${method.toUpperCase()} ${path}`));
    expect(listed.filter((id) => id.includes("/v1/brands") || id.includes("/v1/accounts")).sort()).toEqual([
      "GET /v1/accounts",
      "GET /v1/accounts/{id}",
      "GET /v1/accounts/{id}/metrics",
      "GET /v1/accounts/{id}/runs",
      "GET /v1/brands",
      "PATCH /v1/accounts/{id}",
      "PATCH /v1/brands/{id}",
      "POST /v1/accounts/{id}/disconnect",
      "POST /v1/accounts/{id}/sync",
      "POST /v1/brands",
    ]);
    expect(listed.some((id) => /^(DELETE|PUT) /.test(id))).toBe(false);
  });
});
