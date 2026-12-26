/** The OpenAPI document of the metrics and media routes: the contract social-ui is built against, read from the served document. */
import { describe, expect, it } from "bun:test";
import { app } from "../../test-support/world";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const doc: any = await (await app.request("/openapi.json")).json();
const schemas = doc.components.schemas;

describe("/openapi.json (T11)", () => {
  it("MetricsView and MetricsRow carry exactly the plan's members, and a row has no `tracked` (R-D23)", () => {
    expect(Object.keys(schemas.MetricsView.properties).sort()).toEqual(["account", "asOf", "kpis", "media", "periodDays", "periodFrom"]);
    expect(Object.keys(schemas.MetricsRow.properties).sort()).toEqual(["caption", "captionFirstLine", "diagnosis", "id", "latest", "mediaType", "notes", "permalink", "productType", "publishedAt", "rates", "thumbnail", "typeGroup", "viewsChange"]);
    expect(schemas.MetricsRow.properties).not.toHaveProperty("tracked");
  });
  it("MediaListItem and MediaDetail carry the plan's members", () => {
    expect(Object.keys(schemas.MediaListItem.properties).sort()).toEqual(["accountId", "caption", "hasThumbnail", "id", "latest", "mediaType", "permalink", "productType", "publishedAt"]);
    expect(Object.keys(schemas.MediaDetail.properties).sort()).toEqual(["accountId", "caption", "hasThumbnail", "id", "latest", "mediaType", "notes", "permalink", "productType", "publishedAt", "thumbnail"]);
  });
  it("names the period parameter with its four values and the routes with only GET", () => {
    const parameter = doc.paths["/v1/accounts/{id}/metrics"].get.parameters.find((p: { name: string }) => p.name === "periodDays");
    expect(JSON.stringify(parameter.schema)).toContain("365");
    for (const path of ["/v1/accounts/{id}/metrics", "/v1/media", "/v1/media/{id}", "/v1/media/{id}/series"]) expect(Object.keys(doc.paths[path])).toEqual(["get"]);
  });
  it("the diagnosis reasons are the three the page has a text for", () => {
    expect(JSON.stringify(schemas.Diagnosis)).toContain("outside_tracking_window");
    expect(JSON.stringify(schemas.Diagnosis)).toContain("no_platform_data");
    expect(JSON.stringify(schemas.Diagnosis)).toContain("story_ended_unread");
  });
});
