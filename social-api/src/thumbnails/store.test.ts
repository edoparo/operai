/**
 * Thumbnails inside a run (specs/20261222-postforge T10; AC-6.1, AC-6.2, AC-6.3, AC-9.8 half): a real database, the fake Instagram with
 * its fake CDN, an in-memory bucket. The fake CDN counts every request, which is how "not fetched again" and "at most 30" are proved.
 */
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { db, env, makeMedia, resetWorld } from "../../test-support/world";
import { FAKE_ACCOUNTS, defaultMedia, startFakeInstagram, type FakeMedia } from "../../test-support/fakeInstagram";
import { makeConnectedAccount } from "../../test-support/syncWorld";
import { claimScheduled } from "../sync/claim";
import { executeRun, type RunOptions } from "../sync/run";
import { createFakeStorage, type FakeStorage } from "./fakeStorage";
import { RunFailure, LeaseLost } from "../sync/runErrors";
import { MAX_FETCHES_PER_RUN, copyMissingThumbnails } from "./store";

const fake = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = fake.url;
afterAll(() => {
  fake.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
});

let storage: FakeStorage;
beforeEach(async () => {
  await resetWorld();
  fake.reset();
  storage = createFakeStorage();
});

const welldsagl = FAKE_ACCOUNTS.welldsagl;
const HOUR = 3600e3;

/** Claims and executes one run of `accountId`, as the tick does, with this test's bucket unless `options` says otherwise. */
async function runOnce(accountId: string, options: Partial<Omit<RunOptions, "accountId" | "runId">> = {}) {
  await db.socialAccount.update({ where: { id: accountId }, data: { nextSyncAt: new Date(Date.now() - 60_000) } });
  const claim = await claimScheduled(accountId, [1]);
  expect(claim).not.toBeNull();
  const result = await executeRun({ accountId, runId: claim!.runId, storage, ...options });
  return { runId: claim!.runId, result, run: await db.syncRun.findUniqueOrThrow({ where: { id: claim!.runId } }) };
}

const mediaOf = (accountId: string, platformMediaId: string) => db.media.findFirstOrThrow({ where: { accountId, platformMediaId } });
/** n recent reels whose thumbnails are `/cdn/<prefix><i>.<ext>`; the fake CDN serves `.jpg` and `.png` and answers 404 to any other extension. */
const reels = (n: number, prefix: string, ext = "jpg"): FakeMedia[] =>
  Array.from({ length: n }, (_, i) => ({ id: `m${String(i).padStart(2, "0")}`, mediaType: "VIDEO", productType: "REELS", thumbnailPath: `/cdn/${prefix}${i}.${ext}`, publishedAt: new Date(Date.now() - (i + 1) * HOUR) }));

describe("a run copies the thumbnails of the media it lists (AC-6.1)", () => {
  it("stores one object per media under thumbnails/<mediaId>/<uuid>, sets the four fields, counts them and stays ok", async () => {
    const account = await makeConnectedAccount();
    const { result, run } = await runOnce(account.id);

    expect(result).toEqual({ outcome: "ok", errorCode: null, warningCode: null });
    expect(run).toMatchObject({ outcome: "ok", thumbnailsStored: 6 }); // r1 r2 r3 (thumbnail_url), c1 (media_url of a carousel), mid (media_url of an image), s1 (media_url of a story image)
    expect(fake.callsTo("cdn").map((c) => c.path).sort()).toEqual(["/cdn/c1.jpg", "/cdn/c1.jpg", "/cdn/r1.jpg", "/cdn/r2.jpg", "/cdn/r3.jpg", "/cdn/s1.jpg"]);

    const rows = await db.media.findMany({ where: { accountId: account.id } });
    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.thumbnailKey).toMatch(new RegExp(`^thumbnails/${row.id}/[0-9a-f-]{36}$`));
      expect(row).toMatchObject({ thumbnailType: "image/jpeg", thumbnailLastError: null });
      expect(row.thumbnailBytes).toBe(storage.objects.get(row.thumbnailKey!)!.body.byteLength);
      expect(row.thumbnailStoredAt).not.toBeNull();
      expect(row.thumbnailLastAttemptAt).not.toBeNull();
      expect(storage.objects.get(row.thumbnailKey!)!.contentType).toBe("image/jpeg");
    }
    expect(storage.objects.size).toBe(6);
    expect(new Set(rows.map((r) => r.thumbnailKey)).size).toBe(6); // a key per media, never shared
  });

  it("carries the bytes the CDN sent, unchanged", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    const row = await mediaOf(account.id, "r1");
    const sent = new Uint8Array(await (await fetch(`${fake.url}/cdn/r1.jpg`)).arrayBuffer());
    expect(Array.from(storage.objects.get(row.thumbnailKey!)!.body)).toEqual(Array.from(sent));
  });
});

describe("a media with a copy is never fetched again; one without is tried again (AC-6.3)", () => {
  it("does not touch the CDN or the bucket for a stored thumbnail on the next run", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    const before = await db.media.findMany({ where: { accountId: account.id }, orderBy: { platformMediaId: "asc" } });
    fake.calls.length = 0;
    const puts = storage.puts.length;

    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "ok", thumbnailsStored: 0 });
    expect(fake.callsTo("cdn")).toHaveLength(0);
    expect(storage.puts).toHaveLength(puts);
    const after = await db.media.findMany({ where: { accountId: account.id }, orderBy: { platformMediaId: "asc" } });
    expect(after.map((m) => [m.thumbnailKey, m.thumbnailStoredAt?.getTime(), m.thumbnailLastAttemptAt?.getTime()])).toEqual(before.map((m) => [m.thumbnailKey, m.thumbnailStoredAt?.getTime(), m.thumbnailLastAttemptAt?.getTime()]));
  });

  it("records a failed copy on the media, keeps the run ok, and copies it on the next run that lists it", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("cdn", "http500", { times: 6 });
    const first = await runOnce(account.id);
    expect(first.run).toMatchObject({ outcome: "ok", errorCode: null, thumbnailsStored: 0 });
    const failed = await db.media.findMany({ where: { accountId: account.id } });
    expect(failed).toHaveLength(6);
    for (const row of failed) expect(row).toMatchObject({ thumbnailKey: null, thumbnailType: null, thumbnailBytes: null, thumbnailStoredAt: null, thumbnailLastError: "fetch_failed" });
    for (const row of failed) expect(row.thumbnailLastAttemptAt).not.toBeNull();
    expect(storage.puts).toHaveLength(0);

    const second = await runOnce(account.id);
    expect(second.run).toMatchObject({ outcome: "ok", thumbnailsStored: 6 });
    for (const row of await db.media.findMany({ where: { accountId: account.id } })) expect(row).toMatchObject({ thumbnailLastError: null, thumbnailType: "image/jpeg" });
  });

  it("copies an imported media's thumbnail when a run lists it (the import left none)", async () => {
    const account = await makeConnectedAccount();
    const imported = await makeMedia(account.id, { platformMediaId: "r1", importedFrom: "prototype", mediaType: "VIDEO", productType: "REELS" });
    expect(imported.thumbnailKey).toBeNull();
    await runOnce(account.id);
    const row = await db.media.findUniqueOrThrow({ where: { id: imported.id } });
    expect(row.thumbnailKey).toMatch(new RegExp(`^thumbnails/${imported.id}/`));
    expect(row.importedFrom).toBe("prototype");
  });

  it("does not copy the thumbnail of a media the run did not list (it has no fresh address)", async () => {
    const account = await makeConnectedAccount();
    const unlisted = await makeMedia(account.id, { platformMediaId: "gone", publishedAt: new Date(Date.now() - 200 * 24 * HOUR) });
    await runOnce(account.id);
    expect(await db.media.findUniqueOrThrow({ where: { id: unlisted.id } })).toMatchObject({ thumbnailKey: null, thumbnailLastError: null, thumbnailLastAttemptAt: null });
  });
});

describe("a copy that is refused stores nothing, is recorded, and does not fail the run (AC-6.2)", () => {
  /** A recent reel; `path` is its thumbnail_url path, or `null` for none, and `over` adds a media_url path. */
  const T = (id: string, path: string | null, over: Partial<FakeMedia> = {}): FakeMedia => ({ id, mediaType: "VIDEO", productType: "REELS", ...(path === null ? {} : { thumbnailPath: path }), publishedAt: new Date(Date.now() - HOUR), ...over });

  it("for an SVG, a type/signature mismatch, a 10 MiB + 1 body, a missing file, a host outside the allowlist and a media with no source", async () => {
    const account = await makeConnectedAccount();
    fake.setMedia([
      T("svg", "/cdn/a.svg"),
      T("mismatch", "/cdn/mismatch.jpg"),
      T("huge", "/cdn/huge.jpg"),
      T("missing", "/cdn/nothing-here.gif"),
      // `http://127.0.0.1:<port>@evil.test/x.jpg`: the fake's origin as userinfo of another host.
      T("userinfo", "@evil.test/x.jpg"),
      T("nosource", null),
      T("videomedia", null, { mediaPath: "/cdn/r1.jpg" }), // a video's media_url is the video, never a thumbnail
      T("good", "/cdn/r1.jpg"),
    ]);
    fake.setStories([]);
    const { result, run } = await runOnce(account.id);

    expect(result).toEqual({ outcome: "ok", errorCode: null, warningCode: null });
    expect(run).toMatchObject({ outcome: "ok", thumbnailsStored: 1 });
    const errors = Object.fromEntries((await db.media.findMany({ where: { accountId: account.id } })).map((m) => [m.platformMediaId, m.thumbnailLastError]));
    expect(errors).toEqual({ svg: "type_not_allowed", mismatch: "type_not_allowed", huge: "too_large", missing: "fetch_failed", userinfo: "host_not_allowed", nosource: "no_source", videomedia: "no_source", good: null });
    for (const row of await db.media.findMany({ where: { accountId: account.id, platformMediaId: { not: "good" } } })) {
      expect(row).toMatchObject({ thumbnailKey: null, thumbnailType: null, thumbnailBytes: null, thumbnailStoredAt: null });
      expect(row.thumbnailLastAttemptAt).not.toBeNull();
    }
    expect(storage.puts).toHaveLength(1);
    // The refused host was never contacted (the fake's own record of /cdn/ requests holds only the five that were made).
    expect(fake.callsTo("cdn").map((c) => c.path).sort()).toEqual(["/cdn/a.svg", "/cdn/huge.jpg", "/cdn/mismatch.jpg", "/cdn/nothing-here.gif", "/cdn/r1.jpg"]);
  });

  it("does not follow a redirect from the CDN", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("cdn", "redirect");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "ok", thumbnailsStored: 0 });
    expect(fake.redirectedHits()).toBe(0);
    for (const row of await db.media.findMany({ where: { accountId: account.id } })) expect(row.thumbnailLastError).toBe("fetch_failed");
  });

  it("records storage_failed when the bucket refuses the write, and copies it next run", async () => {
    const account = await makeConnectedAccount();
    storage.failPuts();
    const first = await runOnce(account.id);
    expect(first.run).toMatchObject({ outcome: "ok", thumbnailsStored: 0 });
    for (const row of await db.media.findMany({ where: { accountId: account.id } })) expect(row).toMatchObject({ thumbnailKey: null, thumbnailLastError: "storage_failed" });
    storage.failPuts(0);
    expect((await runOnce(account.id)).run).toMatchObject({ outcome: "ok", thumbnailsStored: 6 });
  });
});

describe("at most 30 fetches per run, the never-tried first", () => {
  it("makes 30 CDN requests of 35 media, then the other 5 on the next run", async () => {
    expect(MAX_FETCHES_PER_RUN).toBe(30);
    const account = await makeConnectedAccount();
    fake.setMedia(reels(35, "r-"));
    fake.setStories([]);
    const first = await runOnce(account.id);
    expect(first.run).toMatchObject({ outcome: "ok", thumbnailsStored: 30 });
    expect(fake.callsTo("cdn")).toHaveLength(30);
    expect(await db.media.count({ where: { accountId: account.id, thumbnailKey: null } })).toBe(5);

    fake.calls.length = 0;
    const second = await runOnce(account.id);
    expect(second.run).toMatchObject({ outcome: "ok", thumbnailsStored: 5 });
    expect(fake.callsTo("cdn")).toHaveLength(5);
    expect(await db.media.count({ where: { accountId: account.id, thumbnailKey: null } })).toBe(0);
  });

  it("does not let 30 pictures that never copy starve the 5 that were never tried", async () => {
    const account = await makeConnectedAccount();
    const list = reels(35, "gone-", "bin").map((m, i) => (i < 30 ? m : { ...m, thumbnailPath: `/cdn/ok-${i}.jpg` }));
    // Older ones fail (404); the newest 30 are listed first by publish time, the last 5 (oldest) are fine.
    fake.setMedia(list.map((m, i) => ({ ...m, publishedAt: new Date(Date.now() - (i + 1) * HOUR) })));
    fake.setStories([]);
    await runOnce(account.id);
    expect(await db.media.count({ where: { accountId: account.id, thumbnailLastError: "fetch_failed" } })).toBe(30);
    const untried = await db.media.count({ where: { accountId: account.id, thumbnailLastAttemptAt: null } });
    expect(untried).toBe(5);

    fake.calls.length = 0;
    await runOnce(account.id);
    // The untried five go first although they are the oldest, and are stored; the rest of the budget retries the failures.
    expect(await db.media.count({ where: { accountId: account.id, thumbnailKey: { not: null } } })).toBe(5);
    expect(fake.callsTo("cdn")).toHaveLength(30);
  });

  it("counts a refused address as no fetch: a host outside the allowlist does not eat the budget", async () => {
    const account = await makeConnectedAccount();
    const list = reels(40, "ok-").map((m, i) => (i < 10 ? { ...m, thumbnailPath: "@evil.test/x.jpg" } : { ...m, thumbnailPath: "/cdn/r1.jpg" }));
    fake.setMedia(list);
    fake.setStories([]);
    const { run } = await runOnce(account.id);
    expect(fake.callsTo("cdn")).toHaveLength(30);
    expect(run.thumbnailsStored).toBe(30);
    expect(await db.media.count({ where: { accountId: account.id, thumbnailLastError: "host_not_allowed" } })).toBe(10);
  });
});

describe("without a bucket", () => {
  it("copies nothing, records nothing, and the media are tried once there is one", async () => {
    const account = await makeConnectedAccount();
    const first = await runOnce(account.id, { storage: null });
    expect(first.run).toMatchObject({ outcome: "ok", thumbnailsStored: 0 });
    expect(fake.callsTo("cdn")).toHaveLength(0);
    for (const row of await db.media.findMany({ where: { accountId: account.id } })) expect(row).toMatchObject({ thumbnailKey: null, thumbnailLastError: null, thumbnailLastAttemptAt: null });
    expect((await runOnce(account.id)).run).toMatchObject({ thumbnailsStored: 6 });
  });
});

describe("the bucket write and the row that records it", () => {
  it("deletes the object again when the run's lease is gone before the row is written, and ends lease_lost", async () => {
    const account = await makeConnectedAccount();
    fake.setMedia([{ id: "only", mediaType: "VIDEO", productType: "REELS", thumbnailPath: "/cdn/r1.jpg", publishedAt: new Date(Date.now() - HOUR) }]);
    fake.setStories([]);
    storage.beforePut = async () => {
      // A disconnect between the CDN answer and the record: the lease is cleared.
      await db.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = ${account.id}`;
    };
    const { result, run } = await runOnce(account.id);
    expect(result).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(run.thumbnailsStored).toBe(0);
    expect(storage.puts).toHaveLength(1);
    expect(storage.deletes).toEqual(storage.puts); // nothing is left in the bucket that no row points at
    expect(storage.objects.size).toBe(0);
    expect(await mediaOf(account.id, "only")).toMatchObject({ thumbnailKey: null, thumbnailType: null });
  });

  it("deletes the object it just stored when the media already has a copy (a lost race), and does not count it", async () => {
    const account = await makeConnectedAccount();
    fake.setMedia([{ id: "only", mediaType: "VIDEO", productType: "REELS", thumbnailPath: "/cdn/r1.jpg", publishedAt: new Date(Date.now() - HOUR) }]);
    fake.setStories([]);
    storage.beforePut = async () => {
      await db.media.updateMany({ where: { accountId: account.id, platformMediaId: "only" }, data: { thumbnailKey: "thumbnails/other/raced", thumbnailType: "image/png", thumbnailBytes: 1, thumbnailStoredAt: new Date() } });
    };
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "ok", thumbnailsStored: 0 });
    expect(storage.deletes).toEqual(storage.puts);
    expect(await mediaOf(account.id, "only")).toMatchObject({ thumbnailKey: "thumbnails/other/raced", thumbnailType: "image/png" });
  });

  it("stops at the first lost lease: no second CDN request is made", async () => {
    const account = await makeConnectedAccount();
    fake.setMedia(reels(3, "x-").map((m) => ({ ...m, thumbnailPath: "/cdn/r1.jpg" })));
    fake.setStories([]);
    let writes = 0;
    storage.beforePut = async () => {
      writes += 1;
      if (writes === 1) await db.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = ${account.id}`;
    };
    const { result } = await runOnce(account.id);
    expect(result).toMatchObject({ outcome: "failed", errorCode: "lease_lost" });
    expect(fake.callsTo("cdn")).toHaveLength(1);
  });
});

describe("before any request (AC-6.2, R-B2)", () => {
  const listed = (id: string, thumbnailUrl: string | null) => [{ id, mediaType: "VIDEO", thumbnailUrl, mediaUrl: null }];
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
  const cdnFetch = () => {
    const asked: string[] = [];
    const impl = (async (input: string | URL | Request) => {
      asked.push(String(input));
      return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;
    return { impl, asked };
  };
  const GOOD = "https://scontent.cdninstagram.com/v/a.jpg";

  it("asks for the lease before it asks the CDN: a run that no longer holds it makes no request and stores nothing", async () => {
    const account = await makeConnectedAccount();
    const claim = (await claimScheduled(account.id, [1]))!;
    await db.media.create({ data: { id: "mid-1", accountId: account.id, platformMediaId: "pm-1", mediaType: "VIDEO", productType: "REELS", publishedAt: new Date(), firstSeenAt: new Date(), lastSeenAt: new Date() } });
    await db.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = ${account.id}`;
    const cdn = cdnFetch();
    await expect(
      copyMissingThumbnails({ accountId: account.id, runId: claim.runId, signal: new AbortController().signal, now: () => new Date(), storage, fetch: cdn.impl, fakeOrigin: null }, listed("pm-1", GOOD)),
    ).rejects.toBeInstanceOf(LeaseLost);
    expect(cdn.asked).toEqual([]);
    expect(storage.puts).toEqual([]);
    expect(await db.media.findFirstOrThrow({ where: { id: "mid-1" } })).toMatchObject({ thumbnailKey: null, thumbnailLastError: null });
  });

  it("stops at the run's deadline before it looks at the next media: no request, and not even a refusal is recorded after it", async () => {
    const account = await makeConnectedAccount();
    const claim = (await claimScheduled(account.id, [1]))!;
    await db.media.create({ data: { id: "mid-1", accountId: account.id, platformMediaId: "pm-1", mediaType: "VIDEO", productType: "REELS", publishedAt: new Date(), firstSeenAt: new Date(), lastSeenAt: new Date() } });
    const cdn = cdnFetch();
    const aborted = AbortSignal.abort();
    for (const thumbnailUrl of [null, "https://evil.test/a.jpg", GOOD]) {
      const failure = await copyMissingThumbnails({ accountId: account.id, runId: claim.runId, signal: aborted, now: () => new Date(), storage, fetch: cdn.impl, fakeOrigin: null }, listed("pm-1", thumbnailUrl)).catch((error: unknown) => error);
      expect([thumbnailUrl, failure instanceof RunFailure ? failure.code : failure]).toEqual([thumbnailUrl, "run_timeout"]);
    }
    expect(cdn.asked).toEqual([]);
    expect(await db.media.findFirstOrThrow({ where: { id: "mid-1" } })).toMatchObject({ thumbnailKey: null, thumbnailLastError: null, thumbnailLastAttemptAt: null });
  });
});
