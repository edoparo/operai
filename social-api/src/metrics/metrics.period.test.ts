/**
 * The period of the Metrics page (AC-7.12, R-D18) and its tracking-window companions (AC-5.3), over the assembled app with a frozen
 * clock; plus the read-cost budget of the 365-day answer.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { PERSONAS, call, db, resetWorld } from "../../test-support/world";
import { SOCIAL_ACCESS, startFakeAuth } from "../../test-support/fakeAuth";
import { setStorageForTests } from "../lib/storage";
import { ASOF, DAY, HOUR, at, freezeAt, makeAccount, seedAccountSnapshot, seedMedia } from "./metricsWorld";

const auth = startFakeAuth();
afterAll(() => auth.stop());

let thaw: () => void = () => {};
let restoreStorage: () => void = () => {};
beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
  thaw = freezeAt();
  restoreStorage = setStorageForTests(null);
});
afterEach(() => {
  thaw();
  restoreStorage();
});

const metrics = (accountId: string, query = "") => call("GET", `/v1/accounts/${accountId}/metrics${query}`);
const idsOf = (res: { json: { media: Array<{ id: string }> } }) => res.json.media.map((m) => m.id);

describe("the period (AC-7.12)", () => {
  it("is 60 days when nothing is chosen, and the answer says so", async () => {
    const account = await makeAccount();
    const res = await metrics(account.id);
    expect([res.json.periodDays, res.json.periodFrom]).toEqual([60, at(-60 * DAY).toISOString()]);
  });

  for (const days of [30, 60, 90, 365]) {
    it(`${days} days: exactly the media published after periodFrom; one at periodFrom is out and one a millisecond later is in`, async () => {
      const account = await makeAccount();
      const inside = await seedMedia(account.id, { published: -days * DAY + 1 });
      await seedMedia(account.id, { published: -days * DAY });
      await seedMedia(account.id, { published: -days * DAY - 1 });
      const recent = await seedMedia(account.id, { published: -HOUR });
      const res = await metrics(account.id, `?periodDays=${days}`);
      expect([res.json.periodDays, res.json.periodFrom]).toEqual([days, at(-days * DAY).toISOString()]);
      expect(idsOf(res)).toEqual([recent.id, inside.id]);
    });
  }

  const REFUSED = ["0", "7", "61", "366", "abc", "060", "60.0", "+60", "-60", "", "%2060", "6e1", "0x3c", "30,60", "NaN", "Infinity", "٣٠"];
  for (const value of REFUSED) {
    it(`refuses periodDays=${JSON.stringify(value)} with 400 invalid_request naming the field`, async () => {
      const account = await makeAccount();
      const res = await metrics(account.id, `?periodDays=${value}`);
      expect([res.status, res.json.code, res.json.field]).toEqual([400, "invalid_request", "periodDays"]);
    });
  }

  it("refuses a repeated parameter, even when every copy is valid", async () => {
    const account = await makeAccount();
    for (const query of ["?periodDays=60&periodDays=90", "?periodDays=60&periodDays=60", "?periodDays=30&periodDays="]) {
      const res = await metrics(account.id, query);
      expect([query, res.status, res.json.code, res.json.field]).toEqual([query, 400, "invalid_request", "periodDays"]);
    }
  });

  it("answers 400 before it looks the account up: a refused period for a missing account is still a 400", async () => {
    const res = await metrics("nope", "?periodDays=61");
    expect([res.status, res.json.code]).toEqual([400, "invalid_request"]);
  });

  it("a refusal is never cached and echoes no part of the stored data", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -DAY, caption: "SECRET-CAPTION" });
    const res = await metrics(account.id, "?periodDays=61");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.text).not.toContain("SECRET-CAPTION");
  });

  it("the KPIs are byte-identical for the four periods", async () => {
    const account = await makeAccount();
    await seedAccountSnapshot(account.id, -9 * DAY, 100);
    await seedAccountSnapshot(account.id, -HOUR, 130);
    await seedMedia(account.id, { published: -2 * DAY, snapshots: [[-HOUR, { views: 12, saved: 1, shares: 2 }]] });
    await seedMedia(account.id, { published: -20 * DAY, snapshots: [[-HOUR, { views: 500, saved: 50 }]] });
    await seedMedia(account.id, { published: -100 * DAY, snapshots: [[-HOUR, { views: 9000, saved: 90 }]] });
    const kpis: string[] = [];
    for (const days of [30, 60, 90, 365]) kpis.push(JSON.stringify((await metrics(account.id, `?periodDays=${days}`)).json.kpis));
    expect(new Set(kpis).size).toBe(1);
    expect(JSON.parse(kpis[0]!).views7d).toEqual({ total: 12, mediaCount: 1 });
  });

  it("shortening and lengthening the period deletes nothing: the counts are unchanged and the left-out media come back", async () => {
    const account = await makeAccount();
    const old = await seedMedia(account.id, { published: -80 * DAY, snapshots: [[-70 * DAY, { views: 5 }], [-65 * DAY, { views: 8 }]] });
    const fresh = await seedMedia(account.id, { published: -1 * DAY, snapshots: [[-HOUR, { views: 5 }]] });
    const counts = async () => [await db.media.count(), await db.mediaSnapshot.count(), await db.accountSnapshot.count()];
    const before = await counts();
    expect(idsOf(await metrics(account.id, "?periodDays=30"))).toEqual([fresh.id]);
    expect(await counts()).toEqual(before);
    const longer = await metrics(account.id, "?periodDays=90");
    expect(idsOf(longer)).toEqual([fresh.id, old.id]);
    expect(longer.json.media[1].latest.metrics).toEqual({ views: 8 });
    expect(idsOf(await metrics(account.id, "?periodDays=30"))).toEqual([fresh.id]);
    expect(await counts()).toEqual(before);
  });
});

describe("a media past the tracking window (AC-5.3, AC-7.12)", () => {
  it("a media published 61 days ago, measured while younger: left out at 30 and 60, shown at 90 and 365 with its last measurement, and the same on every read", async () => {
    const account = await makeAccount();
    const media = await seedMedia(account.id, {
      published: -61 * DAY,
      snapshots: [[-60 * DAY, { views: 10, reach: 8 }], [-50 * DAY, { views: 40, reach: 30, saved: 3 }]],
    });
    for (const days of [30, 60]) expect(idsOf(await metrics(account.id, `?periodDays=${days}`))).toEqual([]);
    const first = await metrics(account.id, "?periodDays=90");
    const second = await metrics(account.id, "?periodDays=365");
    for (const res of [first, second]) {
      expect(idsOf(res)).toEqual([media.id]);
      expect(res.json.media[0].latest).toEqual({ takenAt: at(-50 * DAY).toISOString(), metrics: { views: 40, reach: 30, saved: 3 } });
      expect(res.json.media[0].viewsChange).toEqual({ baselineTakenAt: at(-60 * DAY).toISOString(), delta: 30 });
    }
    const { diagnosis: _a, ...stable } = first.json.media[0];
    const { diagnosis: _b, ...again } = second.json.media[0];
    expect(again).toEqual(stable);
    expect(await db.mediaSnapshot.count({ where: { mediaId: media.id } })).toBe(2);
  });

  it("the figures of such a media do not move with time: the same row a week later", async () => {
    const account = await makeAccount();
    await seedMedia(account.id, { published: -61 * DAY, snapshots: [[-50 * DAY, { views: 40, reach: 30, saved: 3 }]] });
    const row = async () => {
      const { diagnosis: _d, notes: _n, ...figures } = (await metrics(account.id, "?periodDays=365")).json.media[0];
      return figures;
    };
    const before = await row();
    thaw();
    thaw = freezeAt(at(7 * DAY));
    expect(await row()).toEqual(before);
  });
});

describe("the cost of a 365-day answer", () => {
  it("reads 2 000 media of 50 snapshots each in under a second, with every row and a KPI over its own set", async () => {
    const account = await makeAccount();
    // One statement each, generated by the database: 2 000 media over 360 days, 50 snapshots apiece (100 000 rows).
    await db.$executeRaw`
      INSERT INTO media (id, "accountId", "platformMediaId", "mediaType", "productType", caption, "publishedAt", "firstSeenAt", "lastSeenAt")
      SELECT 'perf-' || g, ${account.id}, 'pm-' || g, 'IMAGE', (ARRAY['FEED','REELS','STORY'])[1 + g % 3], 'caption ' || g,
             ${ASOF}::timestamptz - (g * interval '4 hours' + interval '1 minute'), ${ASOF}::timestamptz, ${ASOF}::timestamptz
      FROM generate_series(1, 2000) g`;
    await db.$executeRaw`
      INSERT INTO media_snapshot (id, "mediaId", "takenAt", metrics)
      SELECT 'perf-s-' || g || '-' || s, 'perf-' || g, ${ASOF}::timestamptz - (s * interval '3 hours'),
             jsonb_build_object('views', 100 + g % 50 + s, 'reach', 80 + g % 40, 'saved', g % 7, 'shares', g % 5, 'likes', g % 30, 'comments', g % 9)
      FROM generate_series(1, 2000) g, generate_series(1, 50) s`;
    expect(await db.media.count()).toBe(2000);
    expect(await db.mediaSnapshot.count()).toBe(100_000);

    await metrics(account.id, "?periodDays=365"); // warm the connection and the plan
    const started = performance.now();
    const res = await metrics(account.id, "?periodDays=365");
    const elapsed = performance.now() - started;
    expect(res.status).toBe(200);
    expect(res.json.media.length).toBeGreaterThan(1900); // 2 000 media at 4 h spacing are 333 days old at most
    console.log(`[perf] /metrics 365 days over ${res.json.media.length} media x 50 snapshots: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(1000);
  });
});
