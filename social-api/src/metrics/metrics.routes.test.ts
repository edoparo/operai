/**
 * `GET /v1/accounts/{id}/metrics` over the assembled app, the real database and a frozen clock (T11; AC-5.2, AC-5.4, AC-6.5, AC-7.1,
 * AC-7.2, AC-7.3, AC-7.5, AC-7.6). Every fixture is dated from the frozen `asOf`.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, resetWorld } from "../../test-support/world";
import { SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { setStorageForTests } from "../lib/storage";
import { createFakeStorage, type FakeStorage } from "../thumbnails/fakeStorage";
import { setMetricsClockForTests } from "./clock";
import { MetricsRowSchema } from "./metrics.schemas";
import { ASOF, DAY, HOUR, at, freezeAt, makeAccount, seedAccountSnapshot, seedMedia } from "./metricsWorld";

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

const metrics = (accountId: string, query = "") => call("GET", `/v1/accounts/${accountId}/metrics${query}`);
type Row = { id: string; diagnosis: { kind: string; reason?: string; rule?: string }; notes: { mayStillChange: boolean; carousel: boolean; story: unknown }; thumbnail: { url: string; expiresAt: string } | null; typeGroup: string };

describe("the answer's frame (AC-7.12, plan § API contracts)", () => {
  it("states asOf, the default period of 60 days and periodFrom, and carries the account", async () => {
    const account = await makeAccount();
    const res = await metrics(account.id);
    expect(res.status).toBe(200);
    expect(res.json.asOf).toBe(ASOF.toISOString());
    expect(res.json.periodDays).toBe(60);
    expect(res.json.periodFrom).toBe(at(-60 * DAY).toISOString());
    expect(res.json.account.id).toBe(account.id);
    expect(Object.keys(res.json).sort()).toEqual(["account", "asOf", "kpis", "media", "periodDays", "periodFrom"]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is 404 account_not_found for an unknown account", async () => {
    const res = await metrics("nope");
    expect([res.status, res.json.code]).toEqual([404, "account_not_found"]);
  });

  it("reads the clock once: the whole answer is about one instant", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-HOUR, { views: 3 }]] });
    let reads = 0;
    const restore = setMetricsClockForTests(() => {
      reads += 1;
      return ASOF;
    });
    await metrics(account.id);
    restore();
    expect(reads).toBe(1);
  });
});

describe("one account only (AC-7.1)", () => {
  it("carries only the chosen account's media and snapshots", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    const mine = await seedMedia(a.id, { published: -2 * DAY, snapshots: [[-1 * HOUR, { views: 10, reach: 8 }]] });
    await seedMedia(b.id, { published: -1 * DAY, snapshots: [[-1 * HOUR, { views: 9999, reach: 9999 }]] });
    await seedAccountSnapshot(b.id, -1 * HOUR, 777);
    const res = await metrics(a.id);
    expect(res.json.media.map((m: Row) => m.id)).toEqual([mine.id]);
    expect(res.json.kpis.views7d).toEqual({ total: 10, mediaCount: 1 });
    expect(res.json.kpis.followers.latest).toBeNull();
  });

  it("the diagnosis peers are the account's own: another account's media are no peers", async () => {
    const a = await makeAccount();
    const b = await makeAccount();
    for (const days of [1, 2]) await seedMedia(a.id, { published: -days * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    for (const days of [1, 2, 3]) await seedMedia(b.id, { published: -days * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    const res = await metrics(a.id);
    expect(res.json.media.map((m: Row) => m.diagnosis.kind)).toEqual(["too_few_peers", "too_few_peers"]);
  });
});

describe("the KPIs (AC-7.2, AC-7.3)", () => {
  it("followers: the latest count and the signed change against a snapshot at least 7 days old", async () => {
    const account = await makeAccount();
    await seedAccountSnapshot(account.id, -10 * DAY, 1100);
    await seedAccountSnapshot(account.id, -7 * DAY, 1200); // exactly 7 days old: at or before the bound, the baseline
    await seedAccountSnapshot(account.id, -2 * DAY, 1230);
    await seedAccountSnapshot(account.id, -1 * HOUR, 1250);
    const { followers } = (await metrics(account.id)).json.kpis;
    expect(followers).toEqual({ latest: 1250, latestAt: at(-HOUR).toISOString(), change7d: 50, baselineAt: at(-7 * DAY).toISOString() });
  });

  it("followers: a snapshot less than 7 days old is not a baseline, and the trend is absent", async () => {
    const account = await makeAccount();
    await seedAccountSnapshot(account.id, -7 * DAY + 1, 1200);
    await seedAccountSnapshot(account.id, -HOUR, 1250);
    expect((await metrics(account.id)).json.kpis.followers).toEqual({ latest: 1250, latestAt: at(-HOUR).toISOString(), change7d: null, baselineAt: null });
  });

  it("followers: a snapshot without a follower count is skipped, and none at all is all null", async () => {
    const account = await makeAccount();
    expect((await metrics(account.id)).json.kpis.followers).toEqual({ latest: null, latestAt: null, change7d: null, baselineAt: null });
    await seedAccountSnapshot(account.id, -2 * HOUR, 500);
    await seedAccountSnapshot(account.id, -HOUR, null);
    expect((await metrics(account.id)).json.kpis.followers.latest).toBe(500);
  });

  it("views and saves + shares: the media published after asOf - 7 days, every type, each at its latest figures; an unmeasured media counts as 0 and counts", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-5 * HOUR, { views: 1, saved: 1 }], [-HOUR, { views: 100, saved: 3, shares: 2 }]] });
    await seedMedia(account.id, { published: -3 * DAY, productType: "REELS", snapshots: [[-HOUR, { views: 50, reach: 40, shares: 5 }]] });
    await seedMedia(account.id, { published: -2 * DAY, productType: "STORY", snapshots: [[-HOUR, { views: 7, replies: 1 }]] });
    await seedMedia(account.id, { published: -4 * DAY }); // no measurement
    await seedMedia(account.id, { published: -7 * DAY }); // exactly at the bound: out
    await seedMedia(account.id, { published: -7 * DAY + 1, snapshots: [[-HOUR, { views: 1000, saved: 100 }]] }); // a millisecond inside
    await seedMedia(account.id, { published: -8 * DAY, snapshots: [[-HOUR, { views: 99999, saved: 99999 }]] });
    const { views7d, savesShares7d } = (await metrics(account.id)).json.kpis;
    expect(views7d).toEqual({ total: 100 + 50 + 7 + 1000, mediaCount: 5 });
    expect(savesShares7d).toEqual({ total: 5 + 5 + 100, mediaCount: 5 });
  });
});

describe("a row (AC-7.5, AC-5.2, AC-5.4)", () => {
  it("carries the media, its latest measurement, the views change against the latest snapshot at least 20 hours before it, and the rates", async () => {
    const account = await makeAccount();
    const media = await seedMedia(account.id, {
      published: -3 * DAY,
      caption: "First line\nsecond line",
      permalink: "https://www.instagram.com/p/abc/",
      snapshots: [
        [-40 * HOUR, { views: 40, reach: 30 }],
        [-21 * HOUR, { views: 100, reach: 80 }], // the newest taken at least 20 h before the latest
        [-19 * HOUR, { views: 130, reach: 90 }], // 19 h before: too close
        [-HOUR, { views: 150, reach: 100, saved: 5, shares: 2, comments: 4 }],
      ],
    });
    const [row] = (await metrics(account.id)).json.media;
    expect(row).toMatchObject({
      id: media.id,
      mediaType: "IMAGE",
      productType: "FEED",
      typeGroup: "post",
      publishedAt: at(-3 * DAY).toISOString(),
      caption: "First line\nsecond line",
      captionFirstLine: "First line",
      permalink: "https://www.instagram.com/p/abc/",
      thumbnail: null,
      latest: { takenAt: at(-HOUR).toISOString(), metrics: { views: 150, reach: 100, saved: 5, shares: 2, comments: 4 } },
      viewsChange: { baselineTakenAt: at(-21 * HOUR).toISOString(), delta: 50 },
      rates: { base: "reach", savedTenthsPct: 50, sharesTenthsPct: 20 },
    });
  });

  it("the baseline is at least 20 hours, to the millisecond: exactly 20 h before counts, a millisecond less does not", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -3 * DAY, snapshots: [[-30 * HOUR, { views: 10 }], [-HOUR - 20 * HOUR, { views: 20 }], [-HOUR, { views: 50 }]] });
    expect((await metrics(account.id)).json.media[0].viewsChange).toEqual({ baselineTakenAt: at(-21 * HOUR).toISOString(), delta: 30 });
    await resetWorld();
    const other = await makeAccount();
    await seedMedia(other.id, { published: -3 * DAY, snapshots: [[-20 * HOUR + 1, { views: 20 }], [0, { views: 50 }]] });
    expect((await metrics(other.id)).json.media[0].viewsChange).toBeNull();
    await resetWorld();
    const exact = await makeAccount();
    await seedMedia(exact.id, { published: -3 * DAY, snapshots: [[-20 * HOUR, { views: 20 }], [0, { views: 50 }]] });
    expect((await metrics(exact.id)).json.media[0].viewsChange).toEqual({ baselineTakenAt: at(-20 * HOUR).toISOString(), delta: 30 });
  });

  it("has no views change with one snapshot or when the baseline has no views, and a dash (absent key) for a metric Instagram refused", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -2 * DAY, snapshots: [[-HOUR, { views: 5, reach: 4 }]] });
    await seedMedia(account.id, { published: -3 * DAY, snapshots: [[-30 * HOUR, { reach: 4 }], [-HOUR, { views: 9, reach: 4 }]] });
    const rows = (await metrics(account.id)).json.media;
    expect(rows[0].viewsChange).toBeNull();
    expect(rows[1].viewsChange).toBeNull();
    expect(rows[0].latest.metrics).not.toHaveProperty("saved");
    expect(rows[0].rates).toEqual({ base: "reach", savedTenthsPct: null, sharesTenthsPct: null });
  });

  it("a media with no snapshot has latest null and no rates", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -2 * DAY });
    const [row] = (await metrics(account.id)).json.media;
    expect([row.latest, row.viewsChange, row.rates]).toEqual([null, null, { base: null, savedTenthsPct: null, sharesTenthsPct: null }]);
  });

  it("orders newest first and breaks a tie by id, descending", async () => {
    const account = await makeAccount();
    const old = await seedMedia(account.id, { published: -5 * DAY });
    const twinA = await seedMedia(account.id, { published: -2 * DAY });
    const twinB = await seedMedia(account.id, { published: -2 * DAY });
    const fresh = await seedMedia(account.id, { published: -1 * DAY });
    const ids = (await metrics(account.id)).json.media.map((m: Row) => m.id);
    const twins = [twinA.id, twinB.id].sort().reverse();
    expect(ids).toEqual([fresh.id, ...twins, old.id]);
  });

  it("maps the type group: reels, stories, and FEED with carousels as posts", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -1 * DAY, productType: "REELS", mediaType: "VIDEO" });
    await seedMedia(account.id, { published: -2 * DAY, productType: "STORY", mediaType: "IMAGE" });
    await seedMedia(account.id, { published: -3 * DAY, productType: "FEED", mediaType: "CAROUSEL_ALBUM" });
    const rows = (await metrics(account.id)).json.media;
    expect(rows.map((r: Row) => r.typeGroup)).toEqual(["reel", "story", "post"]);
    expect(rows.map((r: Row) => r.notes.carousel)).toEqual([false, false, true]);
  });

  it("a row has exactly the plan's members and no `tracked` (R-D23); the OpenAPI schema agrees", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -70 * DAY, snapshots: [[-60 * DAY, { views: 10 }]] });
    await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-HOUR, { views: 10 }]] });
    const expected = ["caption", "captionFirstLine", "diagnosis", "id", "latest", "mediaType", "notes", "permalink", "productType", "publishedAt", "rates", "thumbnail", "typeGroup", "viewsChange"];
    expect(Object.keys(MetricsRowSchema.shape).sort()).toEqual(expected);
    const rows = (await metrics(account.id, "?periodDays=90")).json.media;
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(expected);
  });

  it("is marked `mayStillChange` when published less than 48 hours before asOf (AC-5.2), and not at exactly 48", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -47 * HOUR });
    await seedMedia(account.id, { published: -48 * HOUR });
    await seedMedia(account.id, { published: -49 * HOUR });
    expect((await metrics(account.id)).json.media.map((r: Row) => r.notes.mayStillChange)).toEqual([true, false, false]);
  });

  it("stories: live while online; ended with a last snapshot is final; ended with none is endedUnread and not measured (AC-5.4)", async () => {
    const account = await makeAccount();
    const live = await seedMedia(account.id, { published: -2 * HOUR, productType: "STORY" });
    const liveMeasured = await seedMedia(account.id, { published: -3 * HOUR, productType: "STORY", snapshots: [[-HOUR, { views: 5 }]] });
    const final = await seedMedia(account.id, { published: -30 * HOUR, productType: "STORY", ended: -6 * HOUR, snapshots: [[-10 * HOUR, { views: 40, reach: 30 }]] });
    const unread = await seedMedia(account.id, { published: -31 * HOUR, productType: "STORY", ended: -7 * HOUR });
    const byId = new Map<string, Row>((await metrics(account.id)).json.media.map((r: Row) => [r.id, r]));
    expect(byId.get(live.id)).toMatchObject({ notes: { story: { state: "live", final: false, endedUnread: false } }, diagnosis: { kind: "awaiting" } });
    expect(byId.get(liveMeasured.id)).toMatchObject({ notes: { story: { state: "live", final: false, endedUnread: false } }, diagnosis: { kind: "too_few_peers" } });
    expect(byId.get(final.id)).toMatchObject({ notes: { story: { state: "ended", final: true, endedUnread: false } }, diagnosis: { kind: "too_few_peers" } });
    expect(byId.get(unread.id)).toMatchObject({ notes: { story: { state: "ended", final: false, endedUnread: true } }, diagnosis: { kind: "not_measured", reason: "story_ended_unread" } });
  });

  it("a non-story has no story note", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -DAY });
    expect((await metrics(account.id)).json.media[0].notes.story).toBeNull();
  });
});

describe("the diagnosis over the route (AC-7.6, AC-7.7)", () => {
  it("flags the lowest-ratio rule against the same type's peers in the period, and the others are in line", async () => {
    const account = await makeAccount();
    const low = await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-HOUR, { views: 40 }]] });
    await seedMedia(account.id, { published: -2 * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    await seedMedia(account.id, { published: -3 * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    await seedMedia(account.id, { published: -4 * DAY, productType: "REELS", snapshots: [[-HOUR, { views: 1 }]] }); // another type: no peer
    const rows = (await metrics(account.id)).json.media;
    expect(rows.find((r: Row) => r.id === low.id).diagnosis).toEqual({ kind: "flagged", rule: "views" });
    expect(rows.map((r: Row) => r.diagnosis.kind)).toEqual(["flagged", "in_line", "in_line", "too_few_peers"]);
  });

  it("one media is judged differently under two periods: too_few_peers at 30 days, flagged at 60 and 365", async () => {
    const account = await makeAccount();
    const subject = await seedMedia(account.id, { published: -2 * DAY, snapshots: [[-HOUR, { views: 10 }]] });
    await seedMedia(account.id, { published: -40 * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    await seedMedia(account.id, { published: -41 * DAY, snapshots: [[-HOUR, { views: 100 }]] });
    const diagnosisAt = async (days: number) => (await metrics(account.id, `?periodDays=${days}`)).json.media.find((r: Row) => r.id === subject.id).diagnosis;
    expect(await diagnosisAt(30)).toEqual({ kind: "too_few_peers" });
    expect(await diagnosisAt(60)).toEqual({ kind: "flagged", rule: "views" });
    expect(await diagnosisAt(365)).toEqual({ kind: "flagged", rule: "views" });
  });

  it("an ended story whose snapshots hold neither views nor reach reads no_platform_data; a media 59 days old with no snapshot reads awaiting", async () => {
    const account = await makeAccount();
    const ended = await seedMedia(account.id, { published: -2 * DAY, productType: "STORY", ended: -DAY, snapshots: [[-30 * HOUR, { replies: 1 }], [-26 * HOUR, { navigation: 3 }]] });
    const young = await seedMedia(account.id, { published: -59 * DAY });
    const rows = new Map<string, Row>((await metrics(account.id)).json.media.map((r: Row) => [r.id, r]));
    expect(rows.get(ended.id)?.diagnosis).toEqual({ kind: "not_measured", reason: "no_platform_data" });
    expect(rows.get(young.id)?.diagnosis).toEqual({ kind: "awaiting" });
  });

  it("an unmeasured FEED media 61 days old: absent at 30 and 60, outside_tracking_window at 90 and 365; an ended unread story 70 days old reads story_ended_unread at 90", async () => {
    const account = await makeAccount();
    const old = await seedMedia(account.id, { published: -61 * DAY });
    const story = await seedMedia(account.id, { published: -70 * DAY, productType: "STORY", ended: -69 * DAY });
    const rowsAt = async (days: number) => new Map<string, Row>((await metrics(account.id, `?periodDays=${days}`)).json.media.map((r: Row) => [r.id, r]));
    for (const days of [30, 60]) expect((await rowsAt(days)).size).toBe(0);
    for (const days of [90, 365]) {
      const rows = await rowsAt(days);
      expect(rows.get(old.id)?.diagnosis).toEqual({ kind: "not_measured", reason: "outside_tracking_window" });
      expect(rows.get(story.id)?.diagnosis).toEqual({ kind: "not_measured", reason: "story_ended_unread" });
    }
  });

  it("a media 59 days old whose one snapshot holds only likes reads awaiting, and two days on (no run between) no_platform_data at 90 and 365 and is absent at 60", async () => {
    const account = await makeAccount();
    const media = await seedMedia(account.id, { published: -59 * DAY, snapshots: [[-30 * DAY, { likes: 4 }]] });
    expect((await metrics(account.id, "?periodDays=90")).json.media[0].diagnosis).toEqual({ kind: "awaiting" });
    thaw();
    thaw = freezeAt(at(2 * DAY));
    for (const days of [90, 365]) {
      const rows = (await metrics(account.id, `?periodDays=${days}`)).json.media;
      expect(rows.map((r: Row) => r.id)).toEqual([media.id]);
      expect(rows[0].diagnosis).toEqual({ kind: "not_measured", reason: "no_platform_data" });
    }
    expect((await metrics(account.id, "?periodDays=60")).json.media).toEqual([]);
  });
});

describe("thumbnails (AC-6.5)", () => {
  const OBJECT = "thumbnails/x/0b9a3c2e-1111-4222-8333-444455556666";

  it("a row with a stored copy carries a link made by thumbnailLink, one without it null, and no bucket is the placeholder", async () => {
    const account = await makeAccount();
    const stored = await seedMedia(account.id, { published: -1 * DAY, thumbnail: { objectKey: OBJECT, type: "image/webp" } });
    const bare = await seedMedia(account.id, { published: -2 * DAY });
    const rows = new Map<string, Row>((await metrics(account.id)).json.media.map((r: Row) => [r.id, r]));
    expect(rows.get(stored.id)?.thumbnail?.url).toContain("response-content-type=image%2Fwebp");
    expect(rows.get(stored.id)?.thumbnail?.expiresAt).toBe(at(15 * 60_000).toISOString());
    expect(rows.get(bare.id)?.thumbnail).toBeNull();
    expect(storage.mints).toEqual([{ key: OBJECT, contentType: "image/webp" }]);

    restoreStorage();
    restoreStorage = setStorageForTests(null);
    const res = await metrics(account.id);
    expect(res.status).toBe(200);
    expect(res.json.media.every((r: Row) => r.thumbnail === null)).toBe(true);
  });

  it("a link that cannot be signed is the placeholder, never a failed page", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -1 * DAY, thumbnail: { objectKey: OBJECT, type: "image/png" } });
    restoreStorage();
    restoreStorage = setStorageForTests({
      ...storage,
      mintPresignedGet: async () => {
        throw new Error("signing failed");
      },
    });
    const res = await metrics(account.id);
    expect(res.status).toBe(200);
    expect(res.json.media[0].thumbnail).toBeNull();
  });
});

describe("it only reads", () => {
  it("changes no row", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-HOUR, { views: 3 }]] });
    await seedAccountSnapshot(account.id, -HOUR, 10);
    const count = async () => [await db.media.count(), await db.mediaSnapshot.count(), await db.accountSnapshot.count(), await db.syncRun.count()];
    const before = await count();
    await metrics(account.id, "?periodDays=365");
    expect(await count()).toEqual(before);
  });
});
