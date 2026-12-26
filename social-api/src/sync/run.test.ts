/**
 * One sync run against the real database and the fake Instagram (specs/20261222-postforge T8; AC-2.11, AC-2.12, AC-2.13, AC-3.3, AC-3.5,
 * AC-4.2 to AC-4.4, AC-4.6 to AC-4.9, AC-4.11, AC-5.1, AC-5.3, AC-5.4, AC-5.6 run half). Instagram's own hosts are never called.
 */
import { afterAll, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { createInstagramClient, type InstagramClient } from "../instagram/client";
import { fakeEndpoints } from "../instagram/request";
import { CredentialCipher } from "../crypto/credentialCipher";
import { db, env, makeMedia, resetWorld } from "../../test-support/world";
import { FAKE_ACCOUNTS, startFakeInstagram, type FakeMedia } from "../../test-support/fakeInstagram";
import { DAY, makeConnectedAccount, testCipher } from "../../test-support/syncWorld";
import { claimScheduled } from "./claim";
import { executeRun, type RunOptions } from "./run";

const fake = startFakeInstagram();
const real = { mode: env.SOCIAL_INSTAGRAM_MODE, url: env.fakeInstagramUrl };
env.SOCIAL_INSTAGRAM_MODE = "fake";
env.fakeInstagramUrl = fake.url;
afterAll(() => {
  fake.stop();
  env.SOCIAL_INSTAGRAM_MODE = real.mode;
  env.fakeInstagramUrl = real.url;
});
beforeEach(async () => {
  await resetWorld();
  fake.reset();
});

const welldsagl = FAKE_ACCOUNTS.welldsagl;
const other = FAKE_ACCOUNTS.other;
const VERSIONS = [1];

const makeDue = (accountId: string) => db.socialAccount.update({ where: { id: accountId }, data: { nextSyncAt: new Date(Date.now() - 1000) } });

/** Claims and executes one run of `accountId`, as the tick does. */
async function runOnce(accountId: string, options: Partial<Omit<RunOptions, "accountId" | "runId">> = {}) {
  const claim = await claimScheduled(accountId, VERSIONS);
  expect(claim).not.toBeNull();
  const result = await executeRun({ accountId, runId: claim!.runId, ...options });
  return { runId: claim!.runId, result, run: await db.syncRun.findUniqueOrThrow({ where: { id: claim!.runId } }) };
}

const metricsCalls = () => fake.callsTo("insights");
const snapshotsOf = async (platformMediaId: string) => db.mediaSnapshot.findMany({ where: { media: { platformMediaId } }, orderBy: { takenAt: "asc" } });

describe("an ok run (AC-4.2, AC-4.3, AC-4.4, AC-4.6)", () => {
  it("records the account, the media of the window, the live story, one snapshot per measured media, and ends ok with the lease released", async () => {
    const account = await makeConnectedAccount();
    const { result, run } = await runOnce(account.id);

    expect(result).toEqual({ outcome: "ok", errorCode: null, warningCode: null });
    expect(run).toMatchObject({ trigger: "scheduled", outcome: "ok", errorCode: null, errorMessage: null, warningCode: null, mediaSeen: 5, storiesSeen: 1, snapshotsWritten: 6, mediaSkipped: 0, thumbnailsStored: 0 });
    expect(run.endedAt).not.toBeNull();
    expect(run.endedAt!.getTime()).toBeGreaterThanOrEqual(run.startedAt.getTime());

    const snapshots = await db.accountSnapshot.findMany({ where: { accountId: account.id } });
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ username: "welldsagl", followersCount: 1234, followsCount: 50, mediaCount: 6, runId: run.id });

    const media = await db.media.findMany({ where: { accountId: account.id } });
    expect(media.map((m) => m.platformMediaId).sort()).toEqual(["c1", "mid", "r1", "r2", "r3", "s1"]); // `old` is outside the window
    expect(await db.mediaSnapshot.count()).toBe(6);
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(row).toMatchObject({ leaseRunId: null, leaseUntil: null, lastErrorCode: null });
  });

  it("records a carousel's own counters as its likes and comments (AC-4.4), one row and no children call (AC-5.5)", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    const [snapshot] = await snapshotsOf("c1");
    expect(snapshot!.metrics).toMatchObject({ likes: 40, comments: 3 });
    expect(fake.callsTo("children")).toHaveLength(0);
  });

  it("adds a snapshot per run and never changes an earlier one (AC-4.3)", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    const first = await snapshotsOf("r1");
    await makeDue(account.id);
    await runOnce(account.id);
    const both = await snapshotsOf("r1");
    expect(both).toHaveLength(2);
    expect(both[0]).toEqual(first[0]!);
    expect(both[1]!.metrics).not.toEqual(first[0]!.metrics); // the fake drifts: two runs write different figures
  });

  it("follows an edited caption and permalink, keeps firstSeenAt, and stores a permalink off Instagram as nothing", async () => {
    const account = await makeConnectedAccount();
    const long = new Date(Date.now() - 20 * DAY);
    await makeMedia(account.id, { platformMediaId: "r1", caption: "old caption", permalink: "https://www.instagram.com/reel/old/", productType: "REELS", mediaType: "VIDEO", firstSeenAt: long, lastSeenAt: long });
    const media: FakeMedia[] = [
      { id: "r1", mediaType: "VIDEO", productType: "REELS", caption: "new caption", permalink: "https://www.instagram.com/reel/r1/", publishedAt: new Date(Date.now() - 2 * DAY) },
      { id: "x1", mediaType: "IMAGE", productType: "FEED", caption: "nul\u0000byte", permalink: "https://evil.example/p/x1", publishedAt: new Date(Date.now() - 3 * DAY) },
    ];
    fake.setMedia(media);
    await runOnce(account.id);
    const r1 = await db.media.findFirstOrThrow({ where: { accountId: account.id, platformMediaId: "r1" } });
    expect(r1.caption).toBe("new caption");
    expect(r1.permalink).toBe("https://www.instagram.com/reel/r1/");
    expect(r1.firstSeenAt).toEqual(long);
    expect(r1.lastSeenAt.getTime()).toBeGreaterThan(long.getTime());
    const x1 = await db.media.findFirstOrThrow({ where: { accountId: account.id, platformMediaId: "x1" } });
    expect(x1.permalink).toBeNull();
    expect(x1.caption).toBe("nulbyte");
  });
});

describe("the tracking window (AC-5.3)", () => {
  it("gives a media older than 60 days no new snapshot, keeps its own and leaves it stored, although the source still serves it", async () => {
    const account = await makeConnectedAccount();
    fake.setMedia([{ id: "aging", mediaType: "IMAGE", productType: "FEED", caption: "x", publishedAt: new Date(Date.now() - 59 * DAY) }]);
    await runOnce(account.id);
    const before = await snapshotsOf("aging");
    expect(before).toHaveLength(1);

    await makeDue(account.id);
    const later = () => new Date(Date.now() + 3 * DAY); // the clock moves: the media is now 62 days old, and the fake still lists it
    const { run } = await runOnce(account.id, { now: later });
    expect(run).toMatchObject({ outcome: "ok", mediaSeen: 0 });
    expect(await snapshotsOf("aging")).toEqual(before);
    expect(await db.media.count({ where: { platformMediaId: "aging" } })).toBe(1);
  });

  it("applies the window itself to what a client lists, out of order", async () => {
    const account = await makeConnectedAccount();
    const real = createInstagramClient({ endpoints: fakeEndpoints(fake.url) });
    const old = { id: "ancient", mediaType: "IMAGE", productType: "FEED", caption: null, permalink: null, thumbnailUrl: null, mediaUrl: null, publishedAt: new Date(Date.now() - 61 * DAY), likeCount: null, commentsCount: null };
    const client: InstagramClient = { ...real, listMedia: async (token, at) => ({ ...(await real.listMedia(token, at)), media: [old, ...(await real.listMedia(token, at)).media] }) };
    const { run } = await runOnce(account.id, { makeClient: () => client });
    expect(run.mediaSeen).toBe(5);
    expect(await db.media.count({ where: { platformMediaId: "ancient" } })).toBe(0);
    expect(metricsCalls().some((c) => c.mediaId === "ancient")).toBe(false);
  });
});

describe("stories (AC-4.9, AC-5.4)", () => {
  it("measures a live story every run, and marks a known story missing from an ok listing as ended, with no further snapshot", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    expect(await snapshotsOf("s1")).toHaveLength(1);
    await makeDue(account.id);
    await runOnce(account.id);
    expect(await snapshotsOf("s1")).toHaveLength(2);

    fake.setStories([]);
    await makeDue(account.id);
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "ok", storiesSeen: 0 });
    const story = await db.media.findFirstOrThrow({ where: { platformMediaId: "s1" } });
    expect(story.storyEndedAt).not.toBeNull();
    expect(await snapshotsOf("s1")).toHaveLength(2);
    const endedAt = story.storyEndedAt;
    await makeDue(account.id);
    await runOnce(account.id);
    expect((await db.media.findFirstOrThrow({ where: { platformMediaId: "s1" } })).storyEndedAt).toEqual(endedAt);
  });

  it("takes a story that is listed again for online: it is measured and no longer marked ended", async () => {
    const account = await makeConnectedAccount();
    await makeMedia(account.id, { platformMediaId: "s1", productType: "STORY", mediaType: "IMAGE", storyEndedAt: new Date(Date.now() - 3600e3) });
    await runOnce(account.id);
    expect((await db.media.findFirstOrThrow({ where: { platformMediaId: "s1" } })).storyEndedAt).toBeNull();
    expect(await snapshotsOf("s1")).toHaveLength(1);
  });

  it("ends ok with a warning, zero stories and no story marked ended when the stories cannot be listed (AC-4.9)", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    fake.setFailure("stories", "http500");
    await makeDue(account.id);
    const { run, result } = await runOnce(account.id);
    expect(result).toMatchObject({ outcome: "ok", warningCode: "stories_unavailable" });
    expect(run).toMatchObject({ outcome: "ok", warningCode: "stories_unavailable", storiesSeen: 0 });
    expect((await db.media.findFirstOrThrow({ where: { platformMediaId: "s1" } })).storyEndedAt).toBeNull();
    expect(await db.mediaSnapshot.count({ where: { media: { platformMediaId: "r1" } } })).toBe(2);
  });
});

describe("a run that fails halfway, and a media that is skipped (AC-4.7, AC-4.8, AC-2.12)", () => {
  it("keeps what it wrote, ends failed with a code, and the next run tries again", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("insights:c1", "http500"); // newest first: r1, r3, then c1 is the third
    const { run, result } = await runOnce(account.id);
    expect(result).toMatchObject({ outcome: "failed", errorCode: "instagram_unavailable" });
    expect(run).toMatchObject({ outcome: "failed", errorCode: "instagram_unavailable", snapshotsWritten: 2 });
    expect((await db.media.findMany({ where: { accountId: account.id } })).map((m) => m.platformMediaId).sort()).toEqual(["r1", "r3"]);
    expect(await db.mediaSnapshot.count()).toBe(2);
    const row = await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(row).toMatchObject({ lastErrorCode: "instagram_unavailable", leaseRunId: null });
    expect(row.lastErrorAt).not.toBeNull();
    expect(await db.socialCredential.count()).toBe(1); // the token state does not change

    fake.setFailure("insights:c1", null);
    await makeDue(account.id);
    const next = await runOnce(account.id);
    expect(next.result.outcome).toBe("ok");
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).lastErrorCode).toBeNull(); // an ok run clears it
  });

  it("reads a rate limit as rate_limited, token unchanged", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("me", "code4");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "failed", errorCode: "rate_limited", snapshotsWritten: 0 });
    expect(await db.socialCredential.count()).toBe(1);
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).disconnectCode).toBeNull();
  });

  it("skips a media whose insights Instagram refuses with a client error, counts it, remembers nothing and ends ok", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("insights:r2", "code100");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "ok", mediaSkipped: 1, snapshotsWritten: 5 });
    expect(await db.media.count({ where: { platformMediaId: "r2" } })).toBe(1);
    expect(await db.refusedMetric.count({ where: { productType: "REELS" } })).toBe(0);
  });
});

describe("refused metrics are remembered (AC-5.1, AC-5.6)", () => {
  it("remembers profile_visits for stories and omits it from the next run's request", async () => {
    const account = await makeConnectedAccount();
    await runOnce(account.id);
    expect(await db.refusedMetric.findMany()).toMatchObject([{ accountId: account.id, productType: "STORY", metric: "profile_visits" }]);
    const askedFirst = metricsCalls().filter((c) => c.mediaId === "s1").flatMap((c) => c.metrics ?? []);
    expect(askedFirst).toContain("profile_visits");
    fake.calls.length = 0;
    await makeDue(account.id);
    await runOnce(account.id);
    const calls = metricsCalls().filter((c) => c.mediaId === "s1");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.metrics).not.toContain("profile_visits");
  });

  it("uses a refusal learned on one media for the next media of the same run", async () => {
    const account = await makeConnectedAccount();
    fake.setStories([
      { id: "s1", mediaType: "IMAGE", productType: "STORY", publishedAt: new Date(Date.now() - 3600e3) },
      { id: "s2", mediaType: "IMAGE", productType: "STORY", publishedAt: new Date(Date.now() - 7200e3) },
    ]);
    await runOnce(account.id);
    const s2 = metricsCalls().filter((c) => c.mediaId === "s2");
    expect(s2).toHaveLength(1);
    expect(s2[0]!.metrics).not.toContain("profile_visits");
  });
});

describe("the token (AC-2.11, AC-2.13, AC-3.5)", () => {
  it("disconnects an account whose token Instagram refuses: credential deleted, token_invalid, no further call until reconnected", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("me", "code190");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "failed", errorCode: "token_invalid" });
    expect(await db.socialCredential.count()).toBe(0);
    expect(await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ disconnectCode: "token_invalid", lastErrorCode: "token_invalid", leaseRunId: null });

    const callsBefore = fake.calls.length;
    await makeDue(account.id);
    expect(await claimScheduled(account.id, VERSIONS)).toBeNull();
    expect(fake.calls.length).toBe(callsBefore);
    expect(await db.syncRun.count()).toBe(1);
    expect(await db.accountSnapshot.count()).toBe(0);
  });

  it("refreshes first when the last refresh is more than 7 days old, records the new expiry, and reads with the new token", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    const { result } = await runOnce(account.id);
    expect(result.outcome).toBe("ok");
    expect(fake.calls[0]!.endpoint).toBe("refresh");
    expect(fake.calls[0]!.token).toBe(welldsagl.longToken);
    expect(fake.calls[1]!.token).toBe(welldsagl.refreshedToken);
    const credential = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    expect(Date.now() - credential.refreshedAt.getTime()).toBeLessThan(10_000);
    expect(credential.expiresAt.getTime() - Date.now()).toBeGreaterThan(59 * DAY);
    expect(testCipher().decrypt(account.id, credential)).toMatchObject({ ok: true });
  });

  // AC-2.13 boundary: "more than 7 days old". A fixed app clock makes the age exact; literal days, not the constant.
  describe("the 7-day refresh threshold", () => {
    const NOW = new Date("2026-12-23T12:00:00.000Z");
    const ageOf = async (ageMs: number) => {
      const account = await makeConnectedAccount({ refreshedAt: new Date(NOW.getTime() - ageMs) });
      await runOnce(account.id, { now: () => NOW });
      return fake.callsTo("refresh").length;
    };
    const SEVEN = 7 * 24 * 60 * 60 * 1000;

    it("does not refresh a token 6.9 days old (kills a threshold of 6.5 days or less)", async () => {
      expect(await ageOf(6.9 * 24 * 60 * 60 * 1000)).toBe(0);
    });
    it("refreshes a token 7.1 days old (kills a threshold of 7.5 or 8 days)", async () => {
      expect(await ageOf(7.1 * 24 * 60 * 60 * 1000)).toBe(1);
    });
    it("is strict: exactly 7 days old is not more than 7 days, so no refresh", async () => {
      expect(await ageOf(SEVEN)).toBe(0);
    });
    it("one millisecond past 7 days is refreshed", async () => {
      expect(await ageOf(SEVEN + 1)).toBe(1);
    });
  });

  it("does not refresh a token refreshed within 7 days", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 6 * DAY) });
    await runOnce(account.id);
    expect(fake.callsTo("refresh")).toHaveLength(0);
  });

  it("disconnects when the refresh says the token is invalid, and reads nothing", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    fake.setFailure("refresh", "code190");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "failed", errorCode: "token_invalid" });
    expect(await db.socialCredential.count()).toBe(0);
    expect(fake.calls.map((c) => c.endpoint)).toEqual(["refresh"]);
  });

  it("fails refresh_failed on any other refresh failure, records the last error, leaves the token untouched and reads nothing", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    const before = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    fake.setFailure("refresh", "http500");
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "failed", errorCode: "refresh_failed" });
    expect(await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } })).toEqual(before);
    expect(await db.socialAccount.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ lastErrorCode: "refresh_failed", disconnectCode: null });
    expect(fake.calls.map((c) => c.endpoint)).toEqual(["refresh"]);
  });

  it("re-encrypts under the current key version at the refresh, so an older version can be retired (AC-3.5)", async () => {
    const account = await makeConnectedAccount({ refreshedAt: new Date(Date.now() - 8 * DAY) });
    expect((await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } })).keyVersion).toBe(1);
    const v1 = Buffer.alloc(32, 7);
    const v2 = Buffer.alloc(32, 9);
    const rotated = new CredentialCipher([
      { version: 1, key: v1 },
      { version: 2, key: v2 },
    ]);
    const { result } = await runOnce(account.id, { cipher: rotated });
    expect(result.outcome).toBe("ok"); // the v1 row still decrypts
    const credential = await db.socialCredential.findUniqueOrThrow({ where: { accountId: account.id } });
    expect(credential.keyVersion).toBe(2);
    expect(rotated.decrypt(account.id, credential)).toMatchObject({ ok: true });
  });
});

describe("what a failed run stores (AC-3.3)", () => {
  it("keeps a message with the token, the URL's query and the bearer removed, at most 300 characters, different from the raw text", async () => {
    const account = await makeConnectedAccount();
    fake.setFailure("me", "echo400");
    const lines: string[] = [];
    const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    const error = spyOn(console, "error").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    let run;
    try {
      ({ run } = await runOnce(account.id));
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toContain("IGAA");
    expect(run).toMatchObject({ outcome: "failed", errorCode: "instagram_unavailable" });
    const message = run.errorMessage!;
    expect(message.length).toBeLessThanOrEqual(300);
    expect(message).not.toContain(welldsagl.longToken);
    expect(message).not.toContain("IGAA");
    expect(message).not.toMatch(/Bearer\s+[A-Za-z0-9]/);
    expect(message).toContain("[redacted]");
  });

  it("keeps no message from our own faults, only the name of the error", async () => {
    const account = await makeConnectedAccount();
    const client: InstagramClient = { ...createInstagramClient({ endpoints: fakeEndpoints(fake.url) }), account: async () => { throw new Error(`boom ${welldsagl.longToken}`); } };
    const { run } = await runOnce(account.id, { makeClient: () => client });
    expect(run).toMatchObject({ outcome: "failed", errorCode: "internal", errorMessage: "internal error (Error)" });
  });

  it("refuses to record another Instagram account's counts under this one", async () => {
    const account = await makeConnectedAccount({ token: other.longToken }); // the stored account is welldsagl's, the token is another's
    const { run } = await runOnce(account.id);
    expect(run).toMatchObject({ outcome: "failed", errorCode: "internal" });
    expect(await db.accountSnapshot.count()).toBe(0);
    expect(await db.media.count()).toBe(0);
  });
});

describe("the deadline (AC-4.11)", () => {
  it("ends a run that overruns as run_timeout, while another account's run ends ok", async () => {
    const slow = await makeConnectedAccount();
    const fine = await makeConnectedAccount({ persona: "other" });
    fake.setFailure("me", "hang", { token: welldsagl.longToken });
    const [a, b] = await Promise.all([runOnce(slow.id, { deadlineMs: 500 }), runOnce(fine.id, { deadlineMs: 500 })]);
    expect(b.run).toMatchObject({ outcome: "ok" });
    expect(a.run).toMatchObject({ outcome: "failed", errorCode: "run_timeout" });
    expect(b.run.endedAt!.getTime()).toBeLessThanOrEqual(a.run.endedAt!.getTime());
    expect((await db.socialAccount.findUniqueOrThrow({ where: { id: slow.id } })).leaseRunId).toBeNull();
    expect(await db.socialCredential.count()).toBe(2);
  });
});

describe("a claimed account whose credential is gone", () => {
  it("ends failed account_disconnected without a call", async () => {
    const account = await makeConnectedAccount();
    const claim = await claimScheduled(account.id, VERSIONS);
    await db.socialCredential.delete({ where: { accountId: account.id } });
    const result = await executeRun({ accountId: account.id, runId: claim!.runId });
    expect(result.errorCode).toBe("account_disconnected");
    expect(fake.calls).toHaveLength(0);
  });
});
