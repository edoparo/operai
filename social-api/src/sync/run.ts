/**
 * One sync run (specs/20261222-postforge plan § The sync runner and its scheduler; ADR 20261222-an-external-observation-…): for one
 * CLAIMED account, under one deadline, read what Instagram says now and append it. The caller holds the lease (`claim.ts` took it and
 * inserted the `sync_run` row); this module never takes one.
 *
 *   decrypt → refresh when the token was last refreshed more than 7 days ago → the account's counts → the media of the tracking window
 *   → the live stories → each media: measure, then ONE short fenced transaction (upsert, snapshot, remembered refusals) → the end.
 *
 * Rules the shape follows:
 *  - Every data write goes through the fence (`fence.ts`): a run that lost its lease writes nothing more and makes no further call.
 *  - What a run wrote before failing stays (AC-4.7): each media is its own transaction, never one across HTTP calls.
 *  - `finishRun` is the one write without the fence: it ends only this run's row and releases only a lease still this run's.
 *  - Nothing secret leaves: tokens are `Secret`s, a failed call is an `IgError`, and the one foreign text kept, Instagram's own
 *    message, is stored redacted and capped (AC-3.3).
 */

import { randomUUID } from "node:crypto";
import { credentialCipher } from "../connections/cipher";
import type { CredentialCipher } from "../crypto/credentialCipher";
import { createInstagramClient, type IgMedia, type InstagramClient } from "../instagram/client";
import { measuredProductType } from "../instagram/constants";
import { IgError } from "../instagram/errors";
import { measureMedia } from "../instagram/measure";
import { instagramEndpoints } from "../instagram/request";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { storageOrNull, type Storage } from "../lib/storage";
import { copyMissingThumbnails } from "../thumbnails/store";
import type { Secret } from "../lib/secret";
import { assertLease, withFence } from "./fence";
import { ACCOUNT_ERROR_CODES, LeaseLost, RunFailure, codeOfIgError, describeIgError, type RunErrorCode } from "./runErrors";
import { inTrackingWindow } from "./trackingWindow";

/** Below the 30-minute lease, so a healthy run never outlives it. */
export const RUN_DEADLINE_MS = 20 * 60 * 1000;
/** A token last refreshed longer ago than this is refreshed first (AC-2.13). */
export const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const PERMALINK_PREFIX = "https://www.instagram.com/";
const MAX_METRICS_PER_SNAPSHOT = 64;

export interface RunOptions {
  readonly accountId: string;
  readonly runId: string;
  /** The Instagram client for this run; `signal` is the run's deadline. Default: the configured (live or fake) endpoints. */
  readonly makeClient?: (signal: AbortSignal) => InstagramClient;
  readonly cipher?: CredentialCipher;
  /** Where thumbnails are stored; `null` = none configured (a run then copies none). Default: the configured storage. Tests inject a fake. */
  readonly storage?: Storage | null;
  /** The `fetch` the thumbnail copy uses against the CDN. Tests only. */
  readonly thumbnailFetch?: typeof fetch;
  readonly deadlineMs?: number;
  /** The clock for app-side times (the tracking window, `takenAt`, the refresh age). */
  readonly now?: () => Date;
}

export interface RunResult {
  readonly outcome: "ok" | "failed";
  readonly errorCode: RunErrorCode | null;
  readonly warningCode: "stories_unavailable" | null;
}

interface Stats {
  mediaSeen: number;
  storiesSeen: number;
  snapshotsWritten: number;
  mediaSkipped: number;
  thumbnailsStored: number;
}

interface Context {
  readonly accountId: string;
  readonly runId: string;
  readonly signal: AbortSignal;
  readonly client: InstagramClient;
  readonly cipher: CredentialCipher;
  readonly now: () => Date;
  readonly storage: Storage | null;
  readonly thumbnailFetch: typeof fetch | undefined;
  readonly stats: Stats;
  /** Every secret this run has held, for `redactText`. */
  readonly secrets: Secret[];
  /** The credential row as this run read it: its identity is what a write of the credential is compared with. */
  credential: { readonly generation: number; readonly obtainedAt: Date; readonly refreshedAt: Date } | null;
  token: Secret | null;
  /** product type → metrics Instagram refused for this account, loaded at the start and grown as the run learns. */
  readonly refused: Map<string, Set<string>>;
  warningCode: "stories_unavailable" | null;
}

const defaultClient = (signal: AbortSignal): InstagramClient =>
  createInstagramClient({ endpoints: instagramEndpoints(env.SOCIAL_INSTAGRAM_MODE, env.fakeInstagramUrl), signal });

/** Never throws: every exit is recorded on the run by `finishRun`, or left open (and read `interrupted`) when even that fails. */
export async function executeRun(options: RunOptions): Promise<RunResult> {
  const signal = AbortSignal.timeout(options.deadlineMs ?? RUN_DEADLINE_MS);
  const ctx: Context = {
    accountId: options.accountId,
    runId: options.runId,
    signal,
    client: (options.makeClient ?? defaultClient)(signal),
    cipher: options.cipher ?? credentialCipher(),
    now: options.now ?? (() => new Date()),
    storage: options.storage === undefined ? storageOrNull() : options.storage,
    thumbnailFetch: options.thumbnailFetch,
    stats: { mediaSeen: 0, storiesSeen: 0, snapshotsWritten: 0, mediaSkipped: 0, thumbnailsStored: 0 },
    secrets: [],
    credential: null,
    token: null,
    refused: new Map(),
    warningCode: null,
  };

  let failure: { code: RunErrorCode; message: string | null } | null = null;
  try {
    await observe(ctx);
  } catch (error) {
    failure = await failureOf(error, ctx).catch(() => endedAs("internal"));
  }

  const result: RunResult = { outcome: failure === null ? "ok" : "failed", errorCode: failure?.code ?? null, warningCode: failure === null ? ctx.warningCode : null };
  await finishRun({ accountId: ctx.accountId, runId: ctx.runId, ...result, errorMessage: failure?.message ?? null, stats: ctx.stats });
  return result;
}

async function observe(ctx: Context): Promise<void> {
  const at = ctx.now();
  const account = await db.socialAccount.findUnique({ where: { id: ctx.accountId }, select: { platformAccountId: true } });
  const row = await db.socialCredential.findUnique({ where: { accountId: ctx.accountId } });
  // A disconnect between the claim and here took the credential: nothing to read with.
  if (!account || !row) throw new RunFailure("account_disconnected");
  const opened = ctx.cipher.decrypt(ctx.accountId, row);
  if (!opened.ok) throw new RunFailure("internal", `credential ${opened.reason}`);
  ctx.token = opened.token;
  ctx.secrets.push(opened.token);
  ctx.credential = { generation: row.generation, obtainedAt: row.obtainedAt, refreshedAt: row.refreshedAt };

  for (const refused of await db.refusedMetric.findMany({ where: { accountId: ctx.accountId } })) {
    (ctx.refused.get(refused.productType) ?? ctx.refused.set(refused.productType, new Set()).get(refused.productType)!).add(refused.metric);
  }

  // AC-2.13: before anything is read.
  if (at.getTime() - row.refreshedAt.getTime() > REFRESH_AFTER_MS) await refresh(ctx);

  await snapshotAccount(ctx, account.platformAccountId, at);

  const listing = await ctx.client.listMedia(ctx.token!, at);
  const media = distinct(listing.media).filter((m) => inTrackingWindow(m.publishedAt, at));
  ctx.stats.mediaSeen = media.length;

  const stories = await listStories(ctx);
  ctx.stats.storiesSeen = stories?.length ?? 0;
  if (stories !== null) await endUnlistedStories(ctx, stories, at);

  for (const item of media) await observeMedia(ctx, item, false, at);
  for (const story of stories ?? []) await observeMedia(ctx, story, true, at);

  // Thumbnails (US-6): the listed media that have no stored copy, at most 30 CDN requests; a copy that fails is recorded on its media and
  // never fails the run (AC-6.2). Without a bucket configured nothing is tried and nothing is recorded, so the media are tried again once
  // there is one.
  if (ctx.storage !== null) {
    const listed = [...media, ...(stories ?? [])];
    await copyMissingThumbnails(
      {
        accountId: ctx.accountId,
        runId: ctx.runId,
        signal: ctx.signal,
        now: ctx.now,
        storage: ctx.storage,
        onStored: () => (ctx.stats.thumbnailsStored += 1),
        ...(ctx.thumbnailFetch ? { fetch: ctx.thumbnailFetch } : {}),
      },
      listed,
    );
  }
}

const distinct = (list: readonly IgMedia[]): IgMedia[] => [...new Map(list.map((m) => [m.id, m])).values()];

async function refresh(ctx: Context): Promise<void> {
  let grant;
  try {
    grant = await ctx.client.refreshToken(ctx.token!);
  } catch (error) {
    // A dead token is `token_invalid` (the run disconnects); any other failure leaves the still-valid token as it is (AC-2.13).
    if (error instanceof IgError && error.kind !== "token_invalid") throw new RunFailure("refresh_failed", describeIgError(error, ctx.secrets));
    throw error;
  }
  ctx.secrets.push(grant.accessToken);
  // Re-encrypted under the CURRENT key version, so a rotation completes at the next refresh (AC-3.5).
  const sealed = ctx.cipher.encrypt(ctx.accountId, grant.accessToken);
  const at = ctx.now();
  const identity = ctx.credential!;
  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    // A compare-and-set on the credential this run read: generation AND `obtainedAt`, because a credential recreated after a disconnect
    // restarts at generation 1.
    const swapped = await tx.socialCredential.updateMany({
      where: { accountId: ctx.accountId, generation: identity.generation, obtainedAt: identity.obtainedAt },
      data: { keyVersion: sealed.keyVersion, iv: sealed.iv, ciphertext: sealed.ciphertext, refreshedAt: at, expiresAt: new Date(at.getTime() + grant.expiresInSeconds * 1000) },
    });
    if (swapped.count === 0) throw new RunFailure("credential_replaced");
  });
  ctx.token = grant.accessToken;
}

/** Instagram said the token is dead: the credential goes (a dead secret is still a secret) and the account reads disconnected (AC-2.11). */
async function disconnectInvalid(ctx: Context): Promise<void> {
  const identity = ctx.credential;
  if (identity === null) return;
  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    const gone = await tx.socialCredential.deleteMany({ where: { accountId: ctx.accountId, generation: identity.generation, obtainedAt: identity.obtainedAt } });
    // The credential was replaced meanwhile (a reconnect): Instagram's verdict is on the old token, so nothing is disconnected.
    if (gone.count === 0) throw new RunFailure("credential_replaced");
    await tx.socialAccount.update({ where: { id: ctx.accountId }, data: { disconnectCode: "token_invalid", version: { increment: 1 } } });
  });
}

async function snapshotAccount(ctx: Context, expectedInstagramId: string, at: Date): Promise<void> {
  const me = await ctx.client.account(ctx.token!);
  // The token must be the account's own: never record another account's counts under this one.
  if (me.userId !== expectedInstagramId) throw new RunFailure("internal", "the token belongs to another Instagram account");
  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    await tx.accountSnapshot.create({
      data: { id: randomUUID(), accountId: ctx.accountId, takenAt: at, username: me.username, followersCount: me.followersCount, followsCount: me.followsCount, mediaCount: me.mediaCount, runId: ctx.runId },
    });
    // The username follows what Instagram says now. The version is not bumped: it guards the brand and the disconnect, not this.
    await tx.socialAccount.updateMany({ where: { id: ctx.accountId, NOT: { username: me.username } }, data: { username: me.username } });
  });
}

/** AC-4.9: a stories listing that fails leaves the run `ok` with a warning and no story marked ended; only a dead token stops the run. */
async function listStories(ctx: Context): Promise<IgMedia[] | null> {
  try {
    return distinct(await ctx.client.listStories(ctx.token!));
  } catch (error) {
    if (!(error instanceof IgError) || error.kind === "token_invalid" || ctx.signal.aborted) throw error;
    ctx.warningCode = "stories_unavailable";
    return null;
  }
}

/** AC-5.4: a known story missing from an ok listing has ended; it is marked once, now, and measured no more. */
async function endUnlistedStories(ctx: Context, listed: readonly IgMedia[], at: Date): Promise<void> {
  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    await tx.media.updateMany({
      where: { accountId: ctx.accountId, productType: "STORY", storyEndedAt: null, platformMediaId: { notIn: listed.map((s) => s.id) } },
      data: { storyEndedAt: at },
    });
  });
}

const WORD = /^[A-Z_]{1,32}$/;
const word = (value: string): string => (WORD.test(value) ? value : "UNKNOWN");
const clean = (value: string | null): string | null => (value === null ? null : value.replaceAll("\u0000", ""));
/** Accepted only as an Instagram address (the table's CHECK says the same): anything else is stored as nothing. */
const permalinkOf = (value: string | null): string | null => (value !== null && value.startsWith(PERMALINK_PREFIX) && !value.includes("\u0000") ? value : null);

async function observeMedia(ctx: Context, item: IgMedia, isStory: boolean, at: Date): Promise<void> {
  // No further Instagram call once the lease is gone, and none past the deadline.
  if (ctx.signal.aborted) throw new RunFailure("run_timeout");
  await assertLease(ctx.accountId, ctx.runId);

  const type = measuredProductType(item.productType);
  const known = ctx.refused.get(type) ?? new Set<string>();
  const measurement = await measureMedia(ctx.client, ctx.token!, item, known);
  const values = measurement.outcome === "measured" ? Object.fromEntries(Object.entries(measurement.values).slice(0, MAX_METRICS_PER_SNAPSHOT)) : {};
  const newlyRefused = measurement.outcome === "measured" ? measurement.newlyRefused : [];
  const hasValues = Object.keys(values).length > 0;

  await withFence(ctx.accountId, ctx.runId, async (tx) => {
    const follows = { caption: clean(item.caption), permalink: permalinkOf(item.permalink), lastSeenAt: at };
    const media = await tx.media.upsert({
      where: { accountId_platformMediaId: { accountId: ctx.accountId, platformMediaId: item.id } },
      create: {
        id: randomUUID(),
        accountId: ctx.accountId,
        platformMediaId: item.id,
        mediaType: word(item.mediaType),
        productType: word(item.productType),
        publishedAt: item.publishedAt,
        firstSeenAt: at,
        ...follows,
      },
      // The caption and the permalink follow edits made at Instagram, the first-seen time is kept. A story that is listed is online.
      update: { ...follows, ...(isStory ? { storyEndedAt: null } : {}) },
      select: { id: true },
    });
    if (hasValues) {
      await tx.mediaSnapshot.create({ data: { id: randomUUID(), mediaId: media.id, takenAt: at, metrics: values, runId: ctx.runId } });
      await tx.media.update({ where: { id: media.id }, data: { lastMeasuredAt: at } });
    }
    if (newlyRefused.length > 0) {
      await tx.refusedMetric.createMany({ data: newlyRefused.map((metric) => ({ accountId: ctx.accountId, productType: type, metric, refusedAt: at })), skipDuplicates: true });
    }
  });

  if (measurement.outcome === "skipped") ctx.stats.mediaSkipped += 1;
  if (hasValues) ctx.stats.snapshotsWritten += 1;
  if (newlyRefused.length > 0) ctx.refused.set(type, new Set([...known, ...newlyRefused]));
}

/** A run error is not a Problem code: built here so the Problem-code scan does not read it as one. */
const endedAs = (code: RunErrorCode, message?: string | null): { code: RunErrorCode; message: string | null } => ({ code, message: message ?? null });

/** What a thrown thing is to the run: a code, and the sanitised message when there is one worth keeping. */
async function failureOf(error: unknown, ctx: Context): Promise<{ code: RunErrorCode; message: string | null }> {
  if (error instanceof LeaseLost) return endedAs("lease_lost");
  // A call stopped by the deadline reads as `instagram_unavailable`; the deadline is the reason.
  if (ctx.signal.aborted) return endedAs("run_timeout");
  if (error instanceof RunFailure) return endedAs(error.code, error.detail);
  if (error instanceof IgError) {
    const message = describeIgError(error, ctx.secrets);
    if (error.kind === "token_invalid") {
      try {
        await disconnectInvalid(ctx);
      } catch (inner) {
        if (inner instanceof LeaseLost) return endedAs("lease_lost");
        if (inner instanceof RunFailure) return endedAs(inner.code);
        throw inner;
      }
    }
    return endedAs(codeOfIgError(error), message);
  }
  // Our own fault: the name of the error, never its message (a driver's text can hold values).
  return endedAs("internal", `internal error (${error instanceof Error ? error.name : "unknown"})`);
}

export interface Finish {
  readonly accountId: string;
  readonly runId: string;
  readonly outcome: "ok" | "failed";
  readonly errorCode: RunErrorCode | null;
  readonly warningCode: "stories_unavailable" | null;
  readonly errorMessage: string | null;
  readonly stats: Stats;
}

/**
 * The end of a run, and the one write with no fence (R-B2): it touches only this run's row (`endedAt IS NULL`) and releases the
 * account's lease only while it is still this run's, so it can neither write account data nor free another run's lease, and it works
 * precisely when the fence has just failed. Every exit goes through it. If the database is unreachable the row stays open and reads
 * `interrupted` (derived from the live lease, never swept).
 *
 * The account's last error follows the run, but only while the run still holds the lease: an `ok` run clears it (the problem is over),
 * a failure about the account's access sets it, and the run's own fate (`lease_lost`, `credential_replaced`, `account_disconnected`)
 * leaves it alone.
 */
export async function finishRun(end: Finish): Promise<void> {
  const message = end.errorMessage === null ? null : end.errorMessage.slice(0, 300);
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE sync_run SET "endedAt" = now(), outcome = ${end.outcome}, "mediaSeen" = ${end.stats.mediaSeen}, "storiesSeen" = ${end.stats.storiesSeen},
          "snapshotsWritten" = ${end.stats.snapshotsWritten}, "mediaSkipped" = ${end.stats.mediaSkipped}, "thumbnailsStored" = ${end.stats.thumbnailsStored},
          "warningCode" = ${end.warningCode}::text, "errorCode" = ${end.errorCode}::text, "errorMessage" = ${message}::text
        WHERE id = ${end.runId} AND "endedAt" IS NULL`;
      if (end.outcome === "ok") {
        await tx.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL, "lastErrorCode" = NULL, "lastErrorAt" = NULL WHERE id = ${end.accountId} AND "leaseRunId" = ${end.runId}`;
      } else if (end.errorCode !== null && ACCOUNT_ERROR_CODES.has(end.errorCode)) {
        await tx.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL, "lastErrorCode" = ${end.errorCode}, "lastErrorAt" = now() WHERE id = ${end.accountId} AND "leaseRunId" = ${end.runId}`;
      } else {
        await tx.$executeRaw`UPDATE social_account SET "leaseUntil" = NULL, "leaseRunId" = NULL WHERE id = ${end.accountId} AND "leaseRunId" = ${end.runId}`;
      }
    });
    // Counts and codes only: nothing here can hold a token or a message.
    console.log(`[sync] run ${end.runId} ${end.outcome}${end.errorCode ? ` code=${end.errorCode}` : ""} media=${end.stats.mediaSeen} stories=${end.stats.storiesSeen} snapshots=${end.stats.snapshotsWritten} skipped=${end.stats.mediaSkipped} thumbnails=${end.stats.thumbnailsStored}`);
  } catch (error) {
    console.error(`[sync] run ${end.runId} could not be ended: ${error instanceof Error ? error.name : "unknown"}`);
  }
}
