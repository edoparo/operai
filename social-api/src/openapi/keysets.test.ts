/**
 * The published API description against the plan's views (specs/20261222-postforge T12; AC-3.7, AC-8.10, plan § API contracts).
 *
 * Each view is written out here from the plan, member by member, and compared with what `/openapi.json` publishes: a member added,
 * renamed or dropped in the code fails here until the plan says so. A nested object is spelled `parent.child`, an array of objects
 * `parent[].child`, and a member that refers to another named schema is a leaf (that schema has its own entry).
 *
 * Every member of a view is REQUIRED (a nullable member is present and null, never absent: the UI reads `x === null`), and nothing in
 * the description names a credential, a key or an authorization code.
 */
import { describe, expect, it } from "bun:test";
import { app } from "../../test-support/world";
import { RUN_ERROR_CODES } from "../sync/runErrors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any;

const doc: Schema = await (await app.request("/openapi.json")).json();
const schemas: Record<string, Schema> = doc.components.schemas;

const deref = (schema: Schema): Schema => (schema?.$ref ? schemas[String(schema.$ref).split("/").pop()!] : schema);

/** The dotted member paths of a schema, a union's branches merged. */
function members(schema: Schema, prefix = ""): string[] {
  const out: string[] = [];
  for (const branch of schema.anyOf ?? schema.oneOf ?? schema.allOf ?? []) out.push(...members(deref(branch), prefix));
  for (const [name, raw] of Object.entries<Schema>(schema.properties ?? {})) {
    const path = `${prefix}${name}`;
    out.push(path);
    if (raw.$ref) continue;
    // `allOf: [{$ref}, {nullable}]` is a nullable reference: a leaf.
    if ((raw.allOf ?? []).some((b: Schema) => b.$ref)) continue;
    if (raw.type === "array" && raw.items && !raw.items.$ref) out.push(...members(raw.items, `${path}[].`));
    else if (raw.type === "object" || raw.properties) out.push(...members(raw, `${path}.`));
  }
  return [...new Set(out)];
}

const keysOf = (name: string): string[] => members(schemas[name]).sort();

/** Every member the schema lists at its own level is required (the plan's interfaces have no optional member). */
const allRequired = (name: string): boolean => {
  const schema = schemas[name];
  const own = Object.keys(schema.properties ?? {}).sort();
  return JSON.stringify([...(schema.required ?? [])].sort()) === JSON.stringify(own);
};

const PLAN: Record<string, string[]> = {
  BrandView: ["archived", "archivedAt", "createdAt", "id", "name", "updatedAt", "version"],
  BrandRef: ["archived", "id", "name"],
  TokenView: ["expiresAt", "lastErrorAt", "lastErrorCode", "lastRefreshedAt", "reason", "state"],
  RunView: [
    "accountId",
    "endedAt",
    "errorCode",
    "id",
    "mediaSeen",
    "mediaSkipped",
    "outcome",
    "snapshotsWritten",
    "startedAt",
    "storiesSeen",
    "thumbnailsStored",
    "trigger",
    "warningCode",
  ],
  AccountView: ["brand", "createdAt", "id", "lastRun", "platform", "platformAccountId", "sync", "sync.nextManualAt", "sync.runningRunId", "token", "username", "version"],
  MetricsView: [
    "account",
    "asOf",
    "kpis",
    "kpis.followers",
    "kpis.followers.baselineAt",
    "kpis.followers.change7d",
    "kpis.followers.latest",
    "kpis.followers.latestAt",
    "kpis.savesShares7d",
    "kpis.savesShares7d.mediaCount",
    "kpis.savesShares7d.total",
    "kpis.views7d",
    "kpis.views7d.mediaCount",
    "kpis.views7d.total",
    "media",
    "periodDays",
    "periodFrom",
  ],
  // (R-D23) no `tracked` member: a row past the tracking window is not marked.
  MetricsRow: [
    "caption",
    "captionFirstLine",
    "diagnosis",
    "id",
    "latest",
    "mediaType",
    "notes",
    "permalink",
    "productType",
    "publishedAt",
    "rates",
    "rates.base",
    "rates.savedTenthsPct",
    "rates.sharesTenthsPct",
    "thumbnail",
    "typeGroup",
    "viewsChange",
    "viewsChange.baselineTakenAt",
    "viewsChange.delta",
  ],
  Diagnosis: ["kind", "reason", "rule"],
  RowNotes: ["carousel", "mayStillChange", "story", "story.endedUnread", "story.final", "story.state"],
  Measurement: ["metrics", "takenAt"],
  MediaListItem: ["accountId", "caption", "hasThumbnail", "id", "latest", "mediaType", "permalink", "productType", "publishedAt"],
  // MediaDetail extends MediaListItem with `thumbnail` and `notes`.
  MediaDetail: ["accountId", "caption", "hasThumbnail", "id", "latest", "mediaType", "notes", "permalink", "productType", "publishedAt", "thumbnail"],
  MediaSeries: ["metric", "points", "points[].takenAt", "points[].value"],
  ThumbnailLink: ["expiresAt", "url"],
  StartConnectionAnswer: ["authorizeUrl", "expiresAt"],
  CompleteConnectionAnswer: ["account", "brandKept", "outcome"],
  // Bodies: the members the plan lists (a body's members may be optional; its refusals are in the route tests).
  StartConnectionBody: ["accountId", "brandId", "platform"],
  CompleteConnectionBody: ["code", "error", "errorReason", "state"],
  Problem: ["code", "detail", "instance", "status", "title", "type"],
};

describe("/openapi.json publishes the plan's views, member for member (AC-3.7)", () => {
  it("has a schema for every view of the plan and no other schema", () => {
    expect(Object.keys(schemas).sort()).toEqual(Object.keys(PLAN).sort());
  });

  for (const [name, expected] of Object.entries(PLAN)) {
    it(`${name}: ${expected.length} members`, () => {
      expect(keysOf(name)).toEqual(expected);
    });
  }

  it("every member of a view is required: a nullable one is null, never absent", () => {
    for (const name of ["BrandView", "BrandRef", "TokenView", "RunView", "AccountView", "MetricsView", "MetricsRow", "RowNotes", "Measurement", "MediaListItem", "MediaDetail", "MediaSeries", "ThumbnailLink", "StartConnectionAnswer", "CompleteConnectionAnswer"]) {
      expect([name, allRequired(name)]).toEqual([name, true]);
    }
  });

  it("MetricsRow has no `tracked` member (R-D23), and MediaDetail is MediaListItem plus thumbnail and notes", () => {
    expect(keysOf("MetricsRow")).not.toContain("tracked");
    expect(keysOf("MediaDetail").filter((k) => !keysOf("MediaListItem").includes(k))).toEqual(["notes", "thumbnail"]);
  });
});

describe("the closed sets of the plan's types (AC-3.7, AC-4.6)", () => {
  const enumOf = (schema: Schema): unknown[] => schema.enum ?? (schema.anyOf ?? []).flatMap((b: Schema) => b.enum ?? []);

  it("TokenState, TokenReason, the run's trigger, outcome and warning, the row's typeGroup and rate base", () => {
    expect(enumOf(schemas["TokenView"].properties.state)).toEqual(["connected", "expiring", "disconnected"]);
    expect(enumOf(schemas["TokenView"].properties.reason)).toEqual(["not_connected", "token_invalid", "token_expired", "key_unavailable", "disconnected_by_user", null]);
    expect(enumOf(schemas["RunView"].properties.trigger)).toEqual(["scheduled", "manual", "import"]);
    expect(enumOf(schemas["RunView"].properties.outcome)).toEqual(["running", "ok", "failed", "interrupted"]);
    expect(enumOf(schemas["RunView"].properties.warningCode)).toEqual(["stories_unavailable"]);
    expect(enumOf(schemas["MetricsRow"].properties.typeGroup)).toEqual(["reel", "post", "story"]);
    expect(enumOf(schemas["MetricsRow"].properties.rates.properties.base)).toEqual(["reach", "views", null]);
    expect(enumOf(schemas["MetricsView"].properties.periodDays)).toEqual([30, 60, 90, 365]);
  });

  it("the run error codes the description names are exactly the codes the runner can end with", () => {
    const named = String(schemas["RunView"].properties.errorCode.description)
      .replace(/\.$/, "")
      .split(/,\s*|\s+or\s+/)
      .map((code) => code.trim());
    expect([...named].sort()).toEqual([...RUN_ERROR_CODES].sort());
  });

  it("the diagnosis kinds, reasons and rules", () => {
    const branches = schemas["Diagnosis"].anyOf as Schema[];
    expect(branches.flatMap((b) => b.properties.kind.enum)).toEqual(["awaiting", "too_few_peers", "in_line", "not_measured", "flagged"]);
    expect(branches[1].properties.reason.enum).toEqual(["story_ended_unread", "no_platform_data", "outside_tracking_window"]);
    expect(branches[2].properties.rule.enum).toEqual(["views", "saved", "comments", "likes", "shares"]);
  });
});

describe("the description names no credential (AC-3.1)", () => {
  it("no member of any schema, response or parameter is a token, a code, a secret or a key", () => {
    const named: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`));
      if (value === null || typeof value !== "object") return;
      for (const [key, inner] of Object.entries(value)) {
        if (/^(accessToken|access_token|refreshToken|refresh_token|clientSecret|client_secret|appSecret|ciphertext|iv|keyVersion|encryptionKey|authorizationCode)$/i.test(key)) named.push(`${path}.${key}`);
        walk(inner, `${path}.${key}`);
      }
    };
    walk(doc, "$");
    expect(named).toEqual([]);
  });

  it("every operation has a summary or a description and a response a client can read", () => {
    for (const [path, item] of Object.entries<Schema>(doc.paths)) {
      for (const [method, operation] of Object.entries<Schema>(item)) {
        expect([`${method} ${path}`, Boolean(operation.summary || operation.description)]).toEqual([`${method} ${path}`, true]);
        expect([`${method} ${path}`, Object.keys(operation.responses ?? {}).some((status) => /^2/.test(status))]).toEqual([`${method} ${path}`, true]);
      }
    }
  });

  it("every refusal the description lists is a problem answer", () => {
    for (const [path, item] of Object.entries<Schema>(doc.paths)) {
      for (const [method, operation] of Object.entries<Schema>(item)) {
        for (const [status, response] of Object.entries<Schema>(operation.responses ?? {})) {
          if (!/^[45]/.test(status) || `${method} ${path}` === "get /health") continue;
          const content = response.content ?? {};
          expect([`${method} ${path} ${status}`, Object.keys(content)]).toEqual([`${method} ${path} ${status}`, ["application/json"]]);
          expect(JSON.stringify(content["application/json"].schema)).toContain("Problem");
        }
      }
    }
  });
});
