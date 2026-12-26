/**
 * The CHECKs, partial indexes and foreign keys of the init migration (plan § Data model): the ENFORCEMENT Prisma cannot express, proved
 * by rows the database must refuse. The rules that need another row or another service stay application checks.
 */
import { beforeEach, describe, expect, it } from "bun:test";
import { db, makeAccount, makeBrand, makeMedia, resetWorld } from "../test-support/world";

beforeEach(resetWorld);

const NAME_OF_CONSTRAINT = (err: unknown): string => JSON.stringify(err, Object.getOwnPropertyNames(err as object));

/**
 * The database refuses `run`, and names `constraint` while doing so. Prisma reports a unique violation by its FIELDS, not by the
 * index's name, so those cases name the field (a partial unique index and a plain one read alike).
 */
async function refuses(run: () => Promise<unknown>, constraint: string): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  expect(NAME_OF_CONSTRAINT(caught)).toContain(constraint);
}

const brandData = (name: string, over: Record<string, unknown> = {}) => ({
  id: `b-${Math.random().toString(36).slice(2)}`,
  name,
  nameKey: name.toLowerCase(),
  createdBy: "u",
  ...over,
});

describe("brand (AC-1.1)", () => {
  it("refuses a second live brand with the same name ignoring case, and lets an archived name be reused", async () => {
    const first = await makeBrand({ name: "BWB" });
    await refuses(() => db.brand.create({ data: brandData("bwb") }), "nameKey");
    await db.brand.update({ where: { id: first.id }, data: { archivedAt: new Date() } });
    await db.brand.create({ data: brandData("BWB") });
    expect(await db.brand.count()).toBe(2);
  });

  it("refuses an untrimmed, empty or over-long name, and a key that is not the lower-cased name", async () => {
    await refuses(() => db.brand.create({ data: brandData(" x ") }), "brand_name_shape");
    await refuses(() => db.brand.create({ data: brandData("") }), "brand_name_shape");
    await refuses(() => db.brand.create({ data: brandData("x".repeat(81)) }), "brand_name_shape");
    await db.brand.create({ data: brandData("x".repeat(80)) });
    await refuses(() => db.brand.create({ data: brandData("Acme", { nameKey: "Acme" }) }), "brand_namekey_shape");
  });
});

describe("social_account (AC-1.3, AC-1.4, AC-2.3)", () => {
  it("refuses a platform that is not instagram, and a second account for the same Instagram account", async () => {
    const brand = await makeBrand();
    const base = { brandId: brand.id, username: "u", nextSyncAt: new Date(), connectedBy: "u" };
    await refuses(() => db.socialAccount.create({ data: { ...base, id: "a1", platform: "linkedin", platformAccountId: "1" } }), "social_account_platform");
    await db.socialAccount.create({ data: { ...base, id: "a2", platform: "instagram", platformAccountId: "1" } });
    await refuses(() => db.socialAccount.create({ data: { ...base, id: "a3", platform: "instagram", platformAccountId: "1" } }), "platformAccountId");
  });

  it("needs a brand that exists, and keeps the brand while an account points at it", async () => {
    const account = await makeAccount();
    await refuses(() => db.brand.delete({ where: { id: account.brandId } }), "social_account_brandId_fkey");
    await refuses(() => makeAccount({ brandId: "no-such-brand" }), "social_account_brandId_fkey");
  });

  it("holds the lease as a pair and the disconnect code to its two values", async () => {
    const account = await makeAccount();
    await refuses(() => db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date() } }), "social_account_lease_pair");
    await refuses(() => db.socialAccount.update({ where: { id: account.id }, data: { leaseRunId: "r" } }), "social_account_lease_pair");
    await db.socialAccount.update({ where: { id: account.id }, data: { leaseUntil: new Date(), leaseRunId: "r" } });
    await refuses(() => db.socialAccount.update({ where: { id: account.id }, data: { disconnectCode: "other" } }), "social_account_disconnect_code");
    await db.socialAccount.update({ where: { id: account.id }, data: { disconnectCode: "token_invalid" } });
  });
});

describe("social_credential (AC-3.4)", () => {
  const credential = (accountId: string, over: Record<string, unknown> = {}) => ({
    accountId,
    keyVersion: 1,
    iv: Buffer.alloc(12, 1),
    ciphertext: Buffer.alloc(40, 2),
    generation: 1,
    obtainedAt: new Date(),
    refreshedAt: new Date(),
    expiresAt: new Date(),
    ...over,
  });

  it("refuses an iv that is not 12 bytes and a key version that is not positive", async () => {
    const account = await makeAccount();
    await refuses(() => db.socialCredential.create({ data: credential(account.id, { iv: Buffer.alloc(16) }) }), "social_credential_iv_length");
    await refuses(() => db.socialCredential.create({ data: credential(account.id, { keyVersion: 0 }) }), "social_credential_key_version");
    await db.socialCredential.create({ data: credential(account.id) });
  });

  it("holds one credential per account", async () => {
    const account = await makeAccount();
    await db.socialCredential.create({ data: credential(account.id) });
    await refuses(() => db.socialCredential.create({ data: credential(account.id) }), "accountId");
  });
});

describe("connect_attempt (AC-2.7)", () => {
  const attempt = (over: { purpose: string; brandId?: string; accountId?: string }) => ({
    stateHash: `h-${Math.random().toString(36).slice(2)}`,
    userId: "u",
    platform: "instagram",
    expiresAt: new Date(Date.now() + 600_000),
    ...over,
  });

  it("is a connect with a brand and no account, or a reconnect with an account and no brand", async () => {
    const account = await makeAccount();
    await db.connectAttempt.create({ data: attempt({ purpose: "connect", brandId: account.brandId }) });
    await db.connectAttempt.create({ data: attempt({ purpose: "reconnect", accountId: account.id }) });
    await refuses(() => db.connectAttempt.create({ data: attempt({ purpose: "connect" }) }), "connect_attempt_connect_shape");
    await refuses(() => db.connectAttempt.create({ data: attempt({ purpose: "connect", brandId: account.brandId, accountId: account.id }) }), "connect_attempt_connect_shape");
    await refuses(() => db.connectAttempt.create({ data: attempt({ purpose: "reconnect", brandId: account.brandId }) }), "connect_attempt_") // both shape CHECKs refuse it; the database names the first;
    await refuses(() => db.connectAttempt.create({ data: attempt({ purpose: "other", brandId: account.brandId }) }), "connect_attempt_"); // no purpose but the two satisfies a shape CHECK
  });
});

describe("media", () => {
  it("keeps the platform's own type words, and one row per (account, platform media)", async () => {
    const account = await makeAccount();
    await refuses(() => makeMedia(account.id, { mediaType: "image" }), "media_type_words");
    await refuses(() => makeMedia(account.id, { productType: "" }), "media_type_words");
    await makeMedia(account.id, { platformMediaId: "m1", mediaType: "CAROUSEL_ALBUM", productType: "REELS" });
    await refuses(() => makeMedia(account.id, { platformMediaId: "m1" }), "platformMediaId");
  });

  it("stores a permalink only on https://www.instagram.com/ (no stored XSS through a javascript: address)", async () => {
    const account = await makeAccount();
    await makeMedia(account.id, { permalink: "https://www.instagram.com/p/abc/" });
    await makeMedia(account.id, { permalink: null });
    for (const bad of ["javascript:alert(1)", "http://www.instagram.com/p/x", "https://www.instagram.com.evil.test/p/x", "https://evil.test/https://www.instagram.com/"]) {
      await refuses(() => makeMedia(account.id, { permalink: bad }), "media_permalink_host");
    }
  });

  it("has a thumbnail key and type together, the type one of four images", async () => {
    const account = await makeAccount();
    await refuses(() => makeMedia(account.id, { thumbnailKey: "k" }), "media_thumbnail_pair");
    await refuses(() => makeMedia(account.id, { thumbnailType: "image/png" }), "media_thumbnail_pair");
    await refuses(() => makeMedia(account.id, { thumbnailKey: "k", thumbnailType: "image/svg+xml" }), "media_thumbnail_type");
    await makeMedia(account.id, { thumbnailKey: "k", thumbnailType: "image/webp" });
  });
});

describe("sync_run", () => {
  const run = (accountId: string, over: Record<string, unknown> = {}) => ({ id: `r-${Math.random().toString(36).slice(2)}`, accountId, trigger: "scheduled", startedAt: new Date(), ...over });

  it("is open (no end, no outcome) or ended (both), with outcome ok or failed", async () => {
    const account = await makeAccount();
    await db.syncRun.create({ data: run(account.id) });
    await db.syncRun.create({ data: run(account.id, { endedAt: new Date(), outcome: "ok" }) });
    await refuses(() => db.syncRun.create({ data: run(account.id, { endedAt: new Date() }) }), "sync_run_open_or_ended");
    await refuses(() => db.syncRun.create({ data: run(account.id, { outcome: "ok" }) }), "sync_run_open_or_ended");
    await refuses(() => db.syncRun.create({ data: run(account.id, { endedAt: new Date(), outcome: "running" }) }), "sync_run_outcome");
    await refuses(() => db.syncRun.create({ data: run(account.id, { trigger: "cron" }) }), "sync_run_trigger");
  });

  it("keeps the stored error message to 300 characters", async () => {
    const account = await makeAccount();
    await db.syncRun.create({ data: run(account.id, { errorMessage: "x".repeat(300) }) });
    await refuses(() => db.syncRun.create({ data: run(account.id, { errorMessage: "x".repeat(301) }) }), "sync_run_error_message_length");
  });
});

describe("media_snapshot", () => {
  it("holds a JSON object, never an array or a scalar", async () => {
    const media = await makeMedia((await makeAccount()).id);
    const snap = (id: string, metrics: unknown) => db.mediaSnapshot.create({ data: { id, mediaId: media.id, takenAt: new Date(), metrics: metrics as never } });
    await snap("s1", { views: 1 });
    await refuses(() => snap("s2", [1]), "media_snapshot_metrics_object");
    await refuses(() => snap("s3", 5), "media_snapshot_metrics_object");
  });

  it("imports each source row once", async () => {
    const media = await makeMedia((await makeAccount()).id);
    const imported = (id: string) => db.mediaSnapshot.create({ data: { id, mediaId: media.id, takenAt: new Date(), metrics: {}, importSourceId: "ig_media_snapshot:7" } });
    await imported("i1");
    await refuses(() => imported("i2"), "importSourceId");
  });
});

describe("refused_metric", () => {
  it("is one row per (account, product type, metric)", async () => {
    const account = await makeAccount();
    const row = { accountId: account.id, productType: "REELS", metric: "profile_visits", refusedAt: new Date() };
    await db.refusedMetric.create({ data: row });
    await refuses(() => db.refusedMetric.create({ data: row }), "productType");
  });
});
