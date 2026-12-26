/**
 * `GET /v1/media/{id}/thumbnail` (specs/20261222-postforge T10; AC-6.5): over the assembled app, the real database and the fake `auth`.
 * The link itself is made by the bucket client (src/lib/storage.test.ts proves what it signs); here: who gets one, what is asked of the
 * bucket, how long it lives, and what a media without a copy answers.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, makeAccount, makeMedia, resetWorld } from "../../test-support/world";
import { ACCOUNT_MANAGE, SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { setStorageForTests } from "../lib/storage";
import { createFakeStorage, type FakeStorage } from "./fakeStorage";

const auth = startFakeAuth();
afterAll(() => auth.stop());

let storage: FakeStorage;
let restore: () => void = () => {};
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
  auth.holds(PERSONAS.bob.sub, [ACCOUNT_MANAGE]); // account:manage without social:access
  storage = createFakeStorage();
  restore = setStorageForTests(storage);
});
afterEach(() => restore());

async function storedMedia(type = "image/png") {
  const account = await makeAccount();
  return makeMedia(account.id, { thumbnailKey: "thumbnails/m1/0b9a3c2e-1111-4222-8333-444455556666", thumbnailType: type, thumbnailBytes: 10, thumbnailStoredAt: new Date() });
}

describe("GET /v1/media/{id}/thumbnail", () => {
  it("answers a social:access holder with a link that lives 15 minutes, for the stored key and the verified type", async () => {
    const media = await storedMedia("image/webp");
    const before = Date.now();
    const res = await call("GET", `/v1/media/${media.id}/thumbnail`);
    const after = Date.now();
    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(["expiresAt", "url"]);
    expect(storage.mints).toEqual([{ key: media.thumbnailKey!, contentType: "image/webp" }]);
    const expires = Date.parse(res.json.expiresAt);
    expect(expires).toBeGreaterThanOrEqual(before + 15 * 60_000);
    expect(expires).toBeLessThanOrEqual(after + 15 * 60_000);
    expect(res.json.url).toContain("response-content-type=image%2Fwebp");
  });

  it("is never cached: the link is the person's", async () => {
    const media = await storedMedia();
    expect((await call("GET", `/v1/media/${media.id}/thumbnail`)).headers.get("cache-control")).toBe("no-store");
  });

  it("mints a new link on every call (it is a re-issue, not a stored value)", async () => {
    const media = await storedMedia();
    await call("GET", `/v1/media/${media.id}/thumbnail`);
    await call("GET", `/v1/media/${media.id}/thumbnail`);
    expect(storage.mints).toHaveLength(2);
  });

  it("is refused 403 to a caller without social:access, before the media is looked at, whatever else they hold", async () => {
    const media = await storedMedia();
    for (const who of ["bob"] as const) {
      const res = await call("GET", `/v1/media/${media.id}/thumbnail`, { as: who });
      expect([res.status, res.json.code]).toEqual([403, "forbidden"]);
    }
    const unknown = await call("GET", "/v1/media/does-not-exist/thumbnail", { as: "bob" });
    expect([unknown.status, unknown.json.code]).toEqual([403, "forbidden"]); // the same for a media that does not exist
    expect(storage.mints).toHaveLength(0);
  });

  it("is 401 without a session", async () => {
    const media = await storedMedia();
    expect((await call("GET", `/v1/media/${media.id}/thumbnail`, { as: null })).status).toBe(401);
  });

  it("is 404 media_not_found for an unknown media and 404 thumbnail_not_stored for one with no copy, with no link made", async () => {
    const account = await makeAccount();
    const bare = await makeMedia(account.id, { thumbnailLastError: "fetch_failed", thumbnailLastAttemptAt: new Date() });
    const none = await call("GET", "/v1/media/nope/thumbnail");
    expect([none.status, none.json.code]).toEqual([404, "media_not_found"]);
    const notStored = await call("GET", `/v1/media/${bare.id}/thumbnail`);
    expect([notStored.status, notStored.json.code]).toEqual([404, "thumbnail_not_stored"]);
    expect(JSON.stringify(notStored.json)).not.toContain("fetch_failed"); // the refusal code is operator data, not an answer
    expect(storage.mints).toHaveLength(0);
  });

  it("is 503 storage_unconfigured when the service has no bucket, but a media without a copy is still 404", async () => {
    const media = await storedMedia();
    const bare = await makeMedia((await makeAccount()).id);
    restore();
    restore = setStorageForTests(null);
    const res = await call("GET", `/v1/media/${media.id}/thumbnail`);
    expect([res.status, res.json.code]).toEqual([503, "storage_unconfigured"]);
    expect((await call("GET", `/v1/media/${bare.id}/thumbnail`)).json.code).toBe("thumbnail_not_stored");
  });

  it("rejects a path id with a NUL as 400, not a database error", async () => {
    const res = await call("GET", "/v1/media/a%00b/thumbnail");
    expect([res.status, res.json.code]).toEqual([400, "invalid_request"]);
  });

  it("writes nothing", async () => {
    const media = await storedMedia();
    const before = await db.media.findUniqueOrThrow({ where: { id: media.id } });
    await call("GET", `/v1/media/${media.id}/thumbnail`);
    expect(await db.media.findUniqueOrThrow({ where: { id: media.id } })).toEqual(before);
  });
});
