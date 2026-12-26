/**
 * AC-4.3 (trigger half): a measurement is append-only IN THE DATABASE. UPDATE and DELETE on `media_snapshot` and `account_snapshot`
 * raise, through the ORM and through raw SQL alike; INSERT works; TRUNCATE ... CASCADE (test cleanup, not a route) is not blocked.
 */
import { beforeEach, describe, expect, it } from "bun:test";
import { db, makeAccount, makeAccountSnapshot, makeMedia, makeMediaSnapshot, resetWorld } from "../../test-support/world";

beforeEach(resetWorld);

const refused = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (err) {
    return String((err as { message?: unknown }).message ?? err) + JSON.stringify(err, Object.getOwnPropertyNames(err as object));
  }
  throw new Error("expected the database to refuse");
};

describe("media_snapshot", () => {
  it("takes an INSERT and keeps the measurement as written", async () => {
    const media = await makeMedia((await makeAccount()).id);
    const snap = await makeMediaSnapshot(media.id, { views: 12, reach: 7 });
    expect((await db.mediaSnapshot.findUniqueOrThrow({ where: { id: snap.id } })).metrics).toEqual({ views: 12, reach: 7 });
  });

  it("refuses an UPDATE through the ORM and through SQL, changing nothing", async () => {
    const media = await makeMedia((await makeAccount()).id);
    const snap = await makeMediaSnapshot(media.id, { views: 1 });
    expect(await refused(() => db.mediaSnapshot.update({ where: { id: snap.id }, data: { metrics: { views: 2 } } }))).toContain("append-only");
    expect(await refused(() => db.$executeRaw`UPDATE "media_snapshot" SET "takenAt" = now() WHERE id = ${snap.id}`)).toContain("append-only");
    expect((await db.mediaSnapshot.findUniqueOrThrow({ where: { id: snap.id } })).metrics).toEqual({ views: 1 });
  });

  it("refuses a DELETE through the ORM and through SQL, deleting nothing", async () => {
    const media = await makeMedia((await makeAccount()).id);
    const snap = await makeMediaSnapshot(media.id);
    expect(await refused(() => db.mediaSnapshot.delete({ where: { id: snap.id } }))).toContain("append-only");
    expect(await refused(() => db.$executeRaw`DELETE FROM "media_snapshot"`)).toContain("append-only");
    expect(await db.mediaSnapshot.count()).toBe(1);
  });

  it("makes a media with measurements undeletable (ON DELETE RESTRICT)", async () => {
    const media = await makeMedia((await makeAccount()).id);
    await makeMediaSnapshot(media.id);
    await refused(() => db.media.delete({ where: { id: media.id } }));
    expect(await db.media.count()).toBe(1);
  });
});

describe("account_snapshot", () => {
  it("refuses an UPDATE and a DELETE, and keeps the row", async () => {
    const account = await makeAccount();
    const snap = await makeAccountSnapshot(account.id);
    expect(await refused(() => db.accountSnapshot.update({ where: { id: snap.id }, data: { followersCount: 99 } }))).toContain("append-only");
    expect(await refused(() => db.$executeRaw`UPDATE "account_snapshot" SET "followersCount" = 5`)).toContain("append-only");
    expect(await refused(() => db.accountSnapshot.delete({ where: { id: snap.id } }))).toContain("append-only");
    expect(await refused(() => db.$executeRaw`DELETE FROM "account_snapshot"`)).toContain("append-only");
    expect((await db.accountSnapshot.findUniqueOrThrow({ where: { id: snap.id } })).followersCount).toBe(1);
  });

  it("is emptied by the test reset (TRUNCATE ... CASCADE does not fire the triggers)", async () => {
    await makeAccountSnapshot((await makeAccount()).id);
    await makeMediaSnapshot((await makeMedia((await makeAccount()).id)).id);
    await resetWorld();
    expect([await db.accountSnapshot.count(), await db.mediaSnapshot.count(), await db.socialAccount.count()]).toEqual([0, 0, 0]);
  });
});
