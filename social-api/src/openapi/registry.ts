import type { OpenAPIHono } from "@hono/zod-openapi";
import { apiReference } from "@scalar/hono-api-reference";

/** The two documents are public, like /health: they describe the API and hold no record, no example with a credential. */
export function setupOpenAPI(app: OpenAPIHono): void {
  // OpenAPI 3.1 JSON spec
  app.doc("/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Operai Postforge API (social-api)",
      version: "0.1.0",
      description:
        "Brands, social accounts (Instagram first) and their metrics, specs/20261222-postforge. " +
        "Requires a valid RS256 Bearer JWT issued by the Operai auth service and the `social:access` permission, " +
        "asked live of auth on every request (503 `authz_unavailable` when auth cannot answer); every write that changes an " +
        "account, a brand or a connection also needs `account:manage` (403 `account_manage_required`). " +
        "Every refusal is an RFC 7807 problem with a stable `code`. No answer carries a token, a code or a key.",
      contact: {
        name: "wellD",
        url: "https://welld.ch",
      },
    },
    servers: [{ url: "http://localhost:8091", description: "Local development" }],
    tags: [
      { name: "System", description: "Health check" },
      { name: "Me", description: "What the caller may do" },
      { name: "Runs", description: "Sync runs of an account and the manual Sync now" },
      { name: "Metrics", description: "The Metrics page of one account: KPIs, rows, diagnosis, computed at one `asOf`" },
      { name: "Media", description: "An account's stored media, one media's detail and series, and its stored thumbnail (a 15-minute presigned link)" },
      { name: "Connections", description: "Connect and reconnect an Instagram account (OAuth through Instagram Login)" },
    ],
  });

  // Scalar UI at /docs
  app.get(
    "/docs",
    apiReference({
      spec: { url: "/openapi.json" },
      theme: "purple",
      layout: "modern",
    }),
  );
}
