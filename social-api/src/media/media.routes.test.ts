/**
 * `GET /v1/media`, `GET /v1/media/{id}` and `GET /v1/media/{id}/series` over the assembled app and the real database (T11; AC-4.15,
 * AC-5.2, AC-6.5, AC-7.8, AC-7.9). Fixtures are dated from a frozen `asOf`.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, resetWorld } from "../../test-support/world";
import { SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { setStorageForTests } from "../lib/storage";
import { createFakeStorage, type FakeStorage } from "../thumbnails/fakeStorage";
import { ASOF, DAY, HOUR, at, freezeAt, makeAccount, seedMedia } from "../metrics/metricsWorld";
import { decodeCursor, encodeCursor } from "./cursor";

const auth = startFakeAuth();
afterAll(() => auth.stop());

let thaw: () => void = () => {};
let storage: FakeStorage;
let restoreStorage: () => void = () => {};
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
  thaw = freezeAt();
  storage = createFakeStorage(() => ASOF);
  restoreStorage = setStorageForTests(storage);
});
afterEach(() => {
  thaw();
  restoreStorage();
});

const OBJECT = "thumbnails/m/0b9a3c2e-1111-4222-8333-444455556666";
type Item = { id: string; accountId: string; hasThumbnail: boolean; latest: unknown; publishedAt: string; caption: string | null };
const list = (query: string) => call("GET", `/v1/media${query}`);

describe("GET /v1/media (AC-4.15)", () => {
  it("lists one account's stored media newest first, whatever their age, each with what the hand-picking list shows", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const fresh = await seedMedia(a.id, { published: -1 * DAY, caption: "Fresh", permalink: "https://www.instagram.com/p/f/", thumbnail: { objectKey: OBJECT, type: "image/png" }, snapshots: [[-HOUR, { views: 9, reach: 4 }]] });
    const ancient = await seedMedia(a.id, { published: -900 * DAY, productType: "REELS", mediaType: "VIDEO", snapshots: [[-800 * DAY, { views: 1 }], [-790 * DAY, { views: 2 }]] });
    await seedMedia(b.id, { published: -2 * DAY });
    const res = await list(`?accountId=${a.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(Object.keys(res.json).sort()).toEqual(["media", "nextCursor"]);
    expect(res.json.nextCursor).toBeNull();
    expect(res.json.media.map((m: Item) => m.id)).toEqual([fresh.id, ancient.id]);
    expect(res.json.media[0]).toEqual({
      id: fresh.id,
      accountId: a.id,
      mediaType: "IMAGE",
      productType: "FEED",
      publishedAt: at(-DAY).toISOString(),
      caption: "Fresh",
      permalink: "https://www.instagram.com/p/f/",
      hasThumbnail: true,
      latest: { takenAt: at(-HOUR).toISOString(), metrics: { views: 9, reach: 4 } },
    });
    expect(res.json.media[1]).toMatchObject({ hasThumbnail: false, latest: { takenAt: at(-790 * DAY).toISOString(), metrics: { views: 2 } } });
    expect(JSON.stringify(res.json)).not.toContain(OBJECT); // the list names no storage key and makes no link
    expect(storage.mints).toHaveLength(0);
  });

  it("a media with no measurement has latest null", async () => {
    const a = await makeAccount();
    await seedMedia(a.id, { published: -DAY });
    expect((await list(`?accountId=${a.id}`)).json.media[0].latest).toBeNull();
  });

  it("`unlinked=true` is accepted and, with no content in existence, answers the same set as without it", async () => {
    const a = await makeAccount();
    for (const days of [1, 2, 3]) await seedMedia(a.id, { published: -days * DAY });
    const all = await list(`?accountId=${a.id}`);
    const unlinked = await list(`?accountId=${a.id}&unlinked=true`);
    expect(unlinked.status).toBe(200);
    expect(unlinked.json).toEqual(all.json);
    expect((await list(`?accountId=${a.id}&unlinked=false`)).status).toBe(200);
    expect((await list(`?accountId=${a.id}&unlinked=yes`)).json.field).toBe("unlinked");
  });

  it("pages complete: every media exactly once, in order, across pages of any size, with ties on the publish time broken by id", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const created: string[] = [];
    for (let i = 0; i < 11; i += 1) created.push((await seedMedia(a.id, { published: -(1 + Math.floor(i / 3)) * DAY })).id); // groups of three with the same time
    for (let i = 0; i < 4; i += 1) await seedMedia(b.id, { published: -(1 + i) * DAY });
    const expected = (await db.media.findMany({ where: { accountId: a.id }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }] })).map((m) => m.id);
    expect([...expected].sort()).toEqual([...created].sort());
    for (const limit of [1, 2, 3, 4, 10, 11, 12, 200]) {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res = await list(`?accountId=${a.id}&limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`);
        expect(res.status).toBe(200);
        expect(res.json.media.length).toBeLessThanOrEqual(limit);
        seen.push(...res.json.media.map((m: Item) => m.id));
        cursor = res.json.nextCursor;
        pages += 1;
      } while (cursor !== null && pages < 50);
      expect([limit, seen]).toEqual([limit, expected]);
      expect(pages).toBe(Math.ceil(11 / limit));
    }
  });

  it("a page that ends exactly at the end has no next cursor", async () => {
    const a = await makeAccount();
    for (const days of [1, 2]) await seedMedia(a.id, { published: -days * DAY });
    const res = await list(`?accountId=${a.id}&limit=2`);
    expect([res.json.media.length, res.json.nextCursor]).toEqual([2, null]);
  });

  it("defaults to 50 and takes at most 200", async () => {
    const a = await makeAccount();
    await db.$executeRaw`
      INSERT INTO media (id, "accountId", "platformMediaId", "mediaType", "productType", "publishedAt", "firstSeenAt", "lastSeenAt")
      SELECT 'bulk-' || g, ${a.id}, 'pm-' || g, 'IMAGE', 'FEED', ${ASOF}::timestamptz - g * interval '1 hour', ${ASOF}::timestamptz, ${ASOF}::timestamptz
      FROM generate_series(1, 230) g`;
    const first = await list(`?accountId=${a.id}`);
    expect([first.json.media.length, first.json.nextCursor === null]).toEqual([50, false]);
    const big = await list(`?accountId=${a.id}&limit=200`);
    expect(big.json.media.length).toBe(200);
    expect((await list(`?accountId=${a.id}&limit=201`)).status).toBe(400);
  });

  it("refuses a limit that is not a canonical integer from 1 to 200, and a repeated one", async () => {
    const a = await makeAccount();
    for (const limit of ["0", "201", "abc", "05", "1.0", "-1", "+5", "", "2000"]) {
      const res = await list(`?accountId=${a.id}&limit=${limit}`);
      expect([limit, res.status, res.json.code, res.json.field]).toEqual([limit, 400, "invalid_request", "limit"]);
    }
    expect((await list(`?accountId=${a.id}&limit=5&limit=6`)).status).toBe(400);
  });

  it("refuses a cursor this API did not issue with 400 invalid_cursor, and reads none of it", async () => {
    const a = await makeAccount();
    await seedMedia(a.id, { published: -DAY });
    const valid = encodeCursor({ publishedAt: at(-DAY), id: "x" });
    const forged = [
      "AAAA",
      "not a cursor",
      Buffer.from("[]").toString("base64url"),
      Buffer.from(JSON.stringify(["2026-12-19T12:00:00.000Z"])).toString("base64url"),
      Buffer.from(JSON.stringify(["2026-12-19", "x"])).toString("base64url"), // not the canonical instant
      Buffer.from(JSON.stringify(["2026-12-19T12:00:00.000Z", 5])).toString("base64url"),
      Buffer.from(JSON.stringify(["2026-12-19T12:00:00.000Z", "x", "extra"])).toString("base64url"),
      Buffer.from(JSON.stringify(["2026-12-19T12:00:00.000Z", "a\u0000b"])).toString("base64url"),
      Buffer.from('["2026-12-19T12:00:00.000Z","x"]').toString("base64"), // padded or standard alphabet is not what was issued
      `${valid}A`,
      valid.slice(0, -2),
    ];
    for (const cursor of forged) {
      const res = await list(`?accountId=${a.id}&cursor=${encodeURIComponent(cursor)}`);
      expect([cursor, res.status, res.json.code]).toEqual([cursor, 400, "invalid_cursor"]);
    }
    expect((await list(`?accountId=${a.id}&cursor=${valid}`)).status).toBe(200);
  });

  it("cursors round trip and nothing else decodes", () => {
    const cursor = { publishedAt: new Date("2026-12-19T12:00:00.123Z"), id: "media-1" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(decodeCursor("")).toBeNull();
  });

  it("is 404 account_not_found for an unknown account, and 400 for a missing or empty accountId", async () => {
    const unknown = await list("?accountId=nope");
    expect([unknown.status, unknown.json.code]).toEqual([404, "account_not_found"]);
    for (const query of ["", "?accountId=", "?accountId=a&accountId=b"]) {
      const res = await list(query);
      expect([query, res.status, res.json.code, res.json.field]).toEqual([query, 400, "invalid_request", "accountId"]);
    }
  });

  it("writes nothing", async () => {
    const a = await makeAccount();
    await seedMedia(a.id, { published: -DAY, snapshots: [[-HOUR, { views: 1 }]] });
    const counts = async () => [await db.media.count(), await db.mediaSnapshot.count()];
    const before = await counts();
    await list(`?accountId=${a.id}`);
    expect(await counts()).toEqual(before);
  });
});

describe("GET /v1/media/{id} (AC-5.2, AC-6.5)", () => {
  it("answers the list item, a fresh thumbnail link and the notes", async () => {
    const a = await makeAccount();
    const media = await seedMedia(a.id, { published: -10 * HOUR, caption: "Hello", thumbnail: { objectKey: OBJECT, type: "image/jpeg" }, snapshots: [[-HOUR, { views: 3 }]] });
    const res = await call("GET", `/v1/media/${media.id}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(["accountId", "caption", "hasThumbnail", "id", "latest", "mediaType", "notes", "permalink", "productType", "publishedAt", "thumbnail"]);
    expect(res.json).toMatchObject({ id: media.id, accountId: a.id, hasThumbnail: true, caption: "Hello", latest: { metrics: { views: 3 } } });
    expect(res.json.thumbnail.url).toContain("response-content-type=image%2Fjpeg");
    expect(res.json.thumbnail.expiresAt).toBe(at(15 * 60_000).toISOString());
    expect(res.json.notes).toEqual({ mayStillChange: true, carousel: false, story: null });
    expect(storage.mints).toEqual([{ key: OBJECT, contentType: "image/jpeg" }]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("without a stored copy, or without a bucket, the thumbnail is null and the detail still answers", async () => {
    const a = await makeAccount();
    const bare = await seedMedia(a.id, { published: -3 * DAY });
    const stored = await seedMedia(a.id, { published: -4 * DAY, thumbnail: { objectKey: OBJECT, type: "image/png" } });
    expect((await call("GET", `/v1/media/${bare.id}`)).json.thumbnail).toBeNull();
    restoreStorage();
    restoreStorage = setStorageForTests(null);
    const res = await call("GET", `/v1/media/${stored.id}`);
    expect([res.status, res.json.thumbnail, res.json.hasThumbnail]).toEqual([200, null, true]);
  });

  it("carries a story's notes at the frozen asOf", async () => {
    const a = await makeAccount();
    const story = await seedMedia(a.id, { published: -30 * HOUR, productType: "STORY", ended: -6 * HOUR, snapshots: [[-10 * HOUR, { views: 4 }]] });
    expect((await call("GET", `/v1/media/${story.id}`)).json.notes).toEqual({ mayStillChange: true, carousel: false, story: { state: "ended", final: true, endedUnread: false } });
  });

  it("is 404 media_not_found for an unknown id, and 400 for an id with a NUL", async () => {
    const unknown = await call("GET", "/v1/media/nope");
    expect([unknown.status, unknown.json.code]).toEqual([404, "media_not_found"]);
    expect((await call("GET", "/v1/media/a%00b")).status).toBe(400);
  });
});

describe("GET /v1/media/{id}/series (AC-7.8, AC-7.9)", () => {
  it("answers one metric's points ascending, only the snapshots that hold it", async () => {
    const a = await makeAccount();
    const media = await seedMedia(a.id, {
      published: -5 * DAY,
      snapshots: [[-HOUR, { views: 30, reach: 20 }], [-3 * DAY, { views: 10 }], [-2 * DAY, { reach: 12 }], [-DAY, { views: 20, reach: 15 }]],
    });
    const res = await call("GET", `/v1/media/${media.id}/series?metric=views`);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      metric: "views",
      points: [
        { takenAt: at(-3 * DAY).toISOString(), value: 10 },
        { takenAt: at(-DAY).toISOString(), value: 20 },
        { takenAt: at(-HOUR).toISOString(), value: 30 },
      ],
    });
    expect((await call("GET", `/v1/media/${media.id}/series?metric=saved`)).json.points).toEqual([]);
  });

  it("skips a stored value that is not a number, and never reads a metric name as SQL", async () => {
    const a = await makeAccount();
    const media = await seedMedia(a.id, { published: -DAY });
    await db.mediaSnapshot.create({ data: { id: "series-odd-1", mediaId: media.id, takenAt: at(-2 * HOUR), metrics: { views: "12", navigation: { x: 1 } } } });
    await db.mediaSnapshot.create({ data: { id: "series-odd-2", mediaId: media.id, takenAt: at(-HOUR), metrics: { views: 7 } } });
    expect((await call("GET", `/v1/media/${media.id}/series?metric=views`)).json.points).toEqual([{ takenAt: at(-HOUR).toISOString(), value: 7 }]);
    expect((await call("GET", `/v1/media/${media.id}/series?metric=navigation`)).json.points).toEqual([]);
    for (const metric of ["views'--", "VIEWS", "a b", "", "1views", "x".repeat(65), "views%00"]) {
      const res = await call("GET", `/v1/media/${media.id}/series?metric=${encodeURIComponent(metric)}`);
      expect([metric, res.status, res.json.code]).toEqual([metric, 400, "invalid_request"]);
    }
    expect((await call("GET", `/v1/media/${media.id}/series`)).json.field).toBe("metric");
  });

  it("is 404 media_not_found for an unknown media", async () => {
    const res = await call("GET", "/v1/media/nope/series?metric=views");
    expect([res.status, res.json.code]).toEqual([404, "media_not_found"]);
  });
});
