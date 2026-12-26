/**
 * `bun run import:prototype --account <accountId> [--apply]` (specs/20261222-postforge T13, plan § Migration of the prototype's
 * tables, D9, US-9): copies the prototype's measurement history onto a social-api account that already exists (connected through
 * OAuth first). Dry run by default; `--apply` writes.
 *
 *   PROTOTYPE_DATABASE_URL  the prototype's database. Read from the environment ONLY (argv shows in `ps` and in shell history).
 *                           Never printed, logged or echoed, a connection failure included: every failure here prints a fixed
 *                           sentence, never the driver's own text (it can carry the address).
 *   DATABASE_URL            social-api's database, as the service reads it (the target).
 *
 * What it reads: four tables, by a FIXED list of queries with explicit columns (no `select *`, no table name built from input).
 * The prototype's key-value table, where its token lived, is never queried: the token must not enter Operai (AC-9.6), and a test
 * reads this file to prove it does not name that table. The prototype's `sync_run.error` column is not selected either (Instagram's
 * text could carry its URL). The source session is read-only (`default_transaction_read_only = on`, and the script refuses to go on
 * if the server does not say so).
 *
 * Idempotence: media on (accountId, platformMediaId), the other three on `importSourceId` (`<table>:<source id>`). An existing media
 * row is never changed (AC-9.3); a row already present is never rewritten, so a second apply adds nothing and a later one adds
 * exactly what the prototype measured since (AC-9.9). Snapshots both systems took are all kept: Operai's own have no source id.
 *
 * Every source row is validated BEFORE anything is written, in a dry run too. One refused row (named by table and id and a reason
 * code, never by content) stops the whole run with nothing written.
 *
 * Exits: 0 done, 1 usage or configuration, 2 refused (the account does not exist), 3 the source cannot be read, 4 a row refused (or
 * a row that is not on the account after the apply), 5 the Operai database failed (the write was rolled back).
 */

import { SQL } from "bun";
import { randomUUID } from "node:crypto";
import type { Prisma } from "../src/lib/generated/prisma/client";

export const EXIT = { ok: 0, usage: 1, account: 2, source: 3, refused: 4, target: 5 } as const;

const PERMALINK_PREFIX = "https://www.instagram.com/";
const WORD = /^[A-Z_]{1,32}$/;
const METRIC_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
const MAX_METRICS_PER_SNAPSHOT = 64;
const MAX_ID_LENGTH = 128;
const INT4_MAX = 2_147_483_647;
const CHUNK = 500;
const MAX_REFUSALS_PRINTED = 50;

// ─── Source ──────────────────────────────────────────────────────────────────

/** The one place a source address is used. Throws a plain Error with a fixed message: never the driver's, which can name the host. */
export async function openSource(url: string): Promise<SQL> {
  let sql: SQL | null = null;
  try {
    sql = new SQL(url, { max: 1, connectionTimeout: 10, connection: { default_transaction_read_only: "on", statement_timeout: "120000" } });
    const rows = (await sql`SHOW transaction_read_only`) as Array<Record<string, unknown>>;
    if (rows[0]?.["transaction_read_only"] !== "on") throw new Error("not read-only");
    return sql;
  } catch {
    await sql?.close().catch(() => undefined);
    throw new Error("The source database could not be opened read-only.");
  }
}

type Row = Record<string, unknown>;

interface SourceRows {
  readonly media: Row[];
  readonly mediaSnapshots: Row[];
  readonly accountSnapshots: Row[];
  readonly runs: Row[];
}

/** The fixed list of reads. Explicit columns; nothing else of the prototype is ever queried. */
export async function readSource(sql: SQL): Promise<SourceRows> {
  const media = (await sql`
    SELECT id, media_type, media_product_type, caption, permalink, published_at, first_seen_at, last_synced_at
    FROM ig_media ORDER BY id`) as Row[];
  const mediaSnapshots = (await sql`
    SELECT id, media_id, taken_at, metrics FROM ig_media_snapshot ORDER BY id`) as Row[];
  const accountSnapshots = (await sql`
    SELECT id, taken_at, username, followers_count, follows_count, media_count FROM ig_account_snapshot ORDER BY id`) as Row[];
  const runs = (await sql`
    SELECT id, started_at, finished_at, ok, media_seen, stories_seen, snapshots FROM sync_run ORDER BY id`) as Row[];
  return { media, mediaSnapshots, accountSnapshots, runs };
}

// ─── Validation: source row → target row, or a refusal that names table, id and a code ───────────────────────────────────────────

type TableName = "ig_media" | "ig_media_snapshot" | "ig_account_snapshot" | "sync_run";
export interface Refusal {
  readonly table: TableName;
  readonly id: string;
  readonly reason: string;
}

/** A source id as it may appear in a message: short, from a closed alphabet, so no content and no control character can ride on it. */
export function safeId(value: unknown): string {
  const text = typeof value === "string" || typeof value === "number" || typeof value === "bigint" ? String(value) : "";
  return /^[A-Za-z0-9_.:-]{1,40}$/.test(text) ? text : "(unprintable)";
}

const isDate = (value: unknown): value is Date => value instanceof Date && !Number.isNaN(value.getTime());
const idOf = (value: unknown): string | null =>
  (typeof value === "string" || typeof value === "number" || typeof value === "bigint") && String(value).length > 0 && String(value).length <= MAX_ID_LENGTH && !String(value).includes("\u0000")
    ? String(value)
    : null;
const noNul = (value: string | null): string | null => (value === null ? null : value.replaceAll("\u0000", ""));
/** null stays null; an integer in [0, 2^31) is kept; anything else is not a count. */
const count = (value: unknown): number | null | undefined => {
  if (value === null || value === undefined) return null;
  const n = typeof value === "bigint" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= INT4_MAX ? n : undefined;
};

/** Only finite numbers ≥ 0 under a plain metric name, at most 64 of them. `Object.fromEntries` defines own properties: `__proto__` is a key, never a prototype. */
export function cleanMetrics(value: unknown): Record<string, number> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const kept = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, number] => METRIC_NAME.test(entry[0]) && typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0,
  );
  return Object.fromEntries(kept.slice(0, MAX_METRICS_PER_SNAPSHOT));
}

export interface MediaRow {
  readonly platformMediaId: string;
  readonly mediaType: string;
  readonly productType: string;
  readonly caption: string | null;
  readonly permalink: string | null;
  readonly publishedAt: Date;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  readonly lastMeasuredAt: Date | null;
}
export interface MediaSnapshotRow { readonly importSourceId: string; readonly platformMediaId: string; readonly takenAt: Date; readonly metrics: Record<string, number> }
export interface AccountSnapshotRow { readonly importSourceId: string; readonly takenAt: Date; readonly username: string | null; readonly followersCount: number | null; readonly followsCount: number | null; readonly mediaCount: number | null }
export interface RunRow {
  readonly importSourceId: string;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
  readonly outcome: "ok" | "failed" | null;
  readonly errorCode: string | null;
  readonly mediaSeen: number | null;
  readonly storiesSeen: number | null;
  readonly snapshotsWritten: number | null;
}

export interface Validated {
  readonly media: MediaRow[];
  readonly mediaSnapshots: MediaSnapshotRow[];
  readonly accountSnapshots: AccountSnapshotRow[];
  readonly runs: RunRow[];
  readonly refusals: Refusal[];
  /** The username of the prototype's latest account snapshot that names one. */
  readonly latestUsername: string | null;
}

export function validate(source: SourceRows): Validated {
  const refusals: Refusal[] = [];
  const refuse = (table: TableName, id: unknown, reason: string): void => void refusals.push({ table, id: safeId(id), reason });

  const media: MediaRow[] = [];
  const mediaIds = new Set<string>();
  for (const row of source.media) {
    const id = idOf(row["id"]);
    const publishedAt = row["published_at"];
    const firstSeenAt = row["first_seen_at"];
    const syncedAt = row["last_synced_at"] ?? null;
    if (id === null) refuse("ig_media", row["id"], "bad_id");
    else if (!isDate(publishedAt) || !isDate(firstSeenAt) || (syncedAt !== null && !isDate(syncedAt))) refuse("ig_media", id, "bad_time");
    else {
      const caption = typeof row["caption"] === "string" ? noNul(row["caption"]) : null;
      const permalink = typeof row["permalink"] === "string" && row["permalink"].startsWith(PERMALINK_PREFIX) ? row["permalink"] : null;
      const word = (v: unknown): string => (typeof v === "string" && WORD.test(v) ? v : "UNKNOWN");
      media.push({
        platformMediaId: id,
        mediaType: word(row["media_type"]),
        productType: word(row["media_product_type"]),
        caption,
        permalink,
        publishedAt,
        firstSeenAt,
        lastSeenAt: syncedAt ?? firstSeenAt,
        lastMeasuredAt: syncedAt,
      });
      mediaIds.add(id);
    }
  }

  const mediaSnapshots: MediaSnapshotRow[] = [];
  for (const row of source.mediaSnapshots) {
    const id = idOf(row["id"]);
    const mediaId = idOf(row["media_id"]);
    const metrics = cleanMetrics(row["metrics"]);
    if (id === null) refuse("ig_media_snapshot", row["id"], "bad_id");
    else if (mediaId === null || !mediaIds.has(mediaId)) refuse("ig_media_snapshot", id, "media_missing");
    else if (!isDate(row["taken_at"])) refuse("ig_media_snapshot", id, "bad_time");
    else if (metrics === null) refuse("ig_media_snapshot", id, "metrics_not_object");
    else mediaSnapshots.push({ importSourceId: `ig_media_snapshot:${id}`, platformMediaId: mediaId, takenAt: row["taken_at"], metrics });
  }

  const accountSnapshots: AccountSnapshotRow[] = [];
  let latestUsername: string | null = null;
  for (const row of source.accountSnapshots) {
    const id = idOf(row["id"]);
    const followers = count(row["followers_count"]);
    const follows = count(row["follows_count"]);
    const mediaCount = count(row["media_count"]);
    if (id === null) refuse("ig_account_snapshot", row["id"], "bad_id");
    else if (!isDate(row["taken_at"])) refuse("ig_account_snapshot", id, "bad_time");
    else if (followers === undefined || follows === undefined || mediaCount === undefined) refuse("ig_account_snapshot", id, "bad_count");
    else {
      const username = typeof row["username"] === "string" && USERNAME.test(row["username"]) ? row["username"] : null;
      if (username !== null) latestUsername = username; // rows are read in id order, so the last one that names a username is the latest
      accountSnapshots.push({ importSourceId: `ig_account_snapshot:${id}`, takenAt: row["taken_at"], username, followersCount: followers, followsCount: follows, mediaCount });
    }
  }

  const runs: RunRow[] = [];
  for (const row of source.runs) {
    const id = idOf(row["id"]);
    const finishedAt = row["finished_at"] ?? null;
    const seen = count(row["media_seen"]);
    const stories = count(row["stories_seen"]);
    const written = count(row["snapshots"]);
    if (id === null) refuse("sync_run", row["id"], "bad_id");
    else if (!isDate(row["started_at"]) || (finishedAt !== null && !isDate(finishedAt))) refuse("sync_run", id, "bad_time");
    else if (seen === undefined || stories === undefined || written === undefined) refuse("sync_run", id, "bad_count");
    else {
      // A run that never finished stays open (the service reads an open run without a live lease as `interrupted`). A finished one is
      // `ok` only when the prototype said `true`; anything else is a failure with a code of ours and NO text: the prototype's message is
      // Instagram's and could carry its URL.
      const ok = row["ok"] === true;
      runs.push({
        importSourceId: `sync_run:${id}`,
        startedAt: row["started_at"],
        endedAt: finishedAt,
        outcome: finishedAt === null ? null : ok ? "ok" : "failed",
        errorCode: finishedAt !== null && !ok ? "imported_failure" : null,
        mediaSeen: seen,
        storiesSeen: stories,
        snapshotsWritten: written,
      });
    }
  }

  return { media, mediaSnapshots, accountSnapshots, runs, refusals, latestUsername };
}

// ─── Target ──────────────────────────────────────────────────────────────────

type Db = typeof import("../src/lib/db")["db"];

interface Present {
  /** platformMediaId → Operai media id, for the media already on the account. */
  readonly media: Map<string, string>;
  readonly mediaSnapshots: Set<string>;
  readonly accountSnapshots: Set<string>;
  readonly runs: Set<string>;
}

async function loadPresent(db: Db, accountId: string): Promise<Present> {
  const media = await db.media.findMany({ where: { accountId }, select: { id: true, platformMediaId: true } });
  const mediaSnapshots = await db.mediaSnapshot.findMany({ where: { importSourceId: { startsWith: "ig_media_snapshot:" }, media: { accountId } }, select: { importSourceId: true } });
  const accountSnapshots = await db.accountSnapshot.findMany({ where: { accountId, importSourceId: { startsWith: "ig_account_snapshot:" } }, select: { importSourceId: true } });
  const runs = await db.syncRun.findMany({ where: { accountId, importSourceId: { startsWith: "sync_run:" } }, select: { importSourceId: true } });
  const ids = (rows: Array<{ importSourceId: string | null }>): Set<string> => new Set(rows.flatMap((r) => (r.importSourceId === null ? [] : [r.importSourceId])));
  return { media: new Map(media.map((m) => [m.platformMediaId, m.id])), mediaSnapshots: ids(mediaSnapshots), accountSnapshots: ids(accountSnapshots), runs: ids(runs) };
}

const chunks = <T>(items: readonly T[]): T[][] => Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));

interface Counts { readonly found: number; readonly present: number; readonly toAdd: number }
const countOf = <T>(rows: readonly T[], key: (row: T) => string, present: { has(key: string): boolean }): Counts => {
  const already = rows.filter((row) => present.has(key(row))).length;
  return { found: rows.length, present: already, toAdd: rows.length - already };
};

interface Plan { readonly media: Counts; readonly runs: Counts; readonly mediaSnapshots: Counts; readonly accountSnapshots: Counts }

function planOf(v: Validated, present: Present): Plan {
  return {
    media: countOf(v.media, (r) => r.platformMediaId, present.media),
    runs: countOf(v.runs, (r) => r.importSourceId, present.runs),
    mediaSnapshots: countOf(v.mediaSnapshots, (r) => r.importSourceId, present.mediaSnapshots),
    accountSnapshots: countOf(v.accountSnapshots, (r) => r.importSourceId, present.accountSnapshots),
  };
}

/** One transaction per table. Rows already there are skipped by the database itself (ON CONFLICT DO NOTHING), so a concurrent sync cannot make this fail. */
async function apply(db: Db, accountId: string, v: Validated, present: Present, log: (line: string) => void): Promise<void> {
  const step = async (table: TableName, run: () => Promise<void>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      // Prisma and driver messages can quote values and the connection: say which table, and the Prisma code when there is one.
      const code = typeof (error as { code?: unknown } | null)?.code === "string" ? ` (${String((error as { code: string }).code).slice(0, 12)})` : "";
      log(`The Operai database refused the write of ${table}${code}; that table's transaction was rolled back.`);
      throw new TargetFailure();
    }
  };

  await step("ig_media", async () => {
    const rows = v.media.filter((r) => !present.media.has(r.platformMediaId));
    await db.$transaction(async (tx) => {
      for (const part of chunks(rows)) {
        await tx.media.createMany({
          skipDuplicates: true,
          data: part.map((r): Prisma.MediaCreateManyInput => ({ id: randomUUID(), accountId, ...r, importedFrom: "prototype" })),
        });
      }
    });
  });

  await step("sync_run", async () => {
    const rows = v.runs.filter((r) => !present.runs.has(r.importSourceId));
    await db.$transaction(async (tx) => {
      for (const part of chunks(rows)) {
        await tx.syncRun.createMany({
          skipDuplicates: true,
          data: part.map((r): Prisma.SyncRunCreateManyInput => ({ id: randomUUID(), accountId, trigger: "import", ...r })),
        });
      }
    });
  });

  await step("ig_media_snapshot", async () => {
    const mediaIds = new Map((await db.media.findMany({ where: { accountId }, select: { id: true, platformMediaId: true } })).map((m) => [m.platformMediaId, m.id]));
    const rows = v.mediaSnapshots.filter((r) => !present.mediaSnapshots.has(r.importSourceId));
    await db.$transaction(async (tx) => {
      for (const part of chunks(rows)) {
        await tx.mediaSnapshot.createMany({
          skipDuplicates: true,
          data: part.map((r): Prisma.MediaSnapshotCreateManyInput => {
            const mediaId = mediaIds.get(r.platformMediaId);
            if (mediaId === undefined) throw new Error("media vanished");
            return { id: randomUUID(), mediaId, takenAt: r.takenAt, metrics: r.metrics, runId: null, importSourceId: r.importSourceId };
          }),
        });
      }
    });
  });

  await step("ig_account_snapshot", async () => {
    const rows = v.accountSnapshots.filter((r) => !present.accountSnapshots.has(r.importSourceId));
    await db.$transaction(async (tx) => {
      for (const part of chunks(rows)) {
        await tx.accountSnapshot.createMany({
          skipDuplicates: true,
          data: part.map((r): Prisma.AccountSnapshotCreateManyInput => ({ id: randomUUID(), accountId, runId: null, ...r })),
        });
      }
    });
  });
}

class TargetFailure extends Error {}

// ─── Report and entry point ──────────────────────────────────────────────────

const pad = (text: string | number, width: number): string => String(text).padStart(width);
const TABLES: ReadonlyArray<[TableName, keyof Plan]> = [
  ["ig_media", "media"],
  ["ig_media_snapshot", "mediaSnapshots"],
  ["ig_account_snapshot", "accountSnapshots"],
  ["sync_run", "runs"],
];

export interface Args { readonly account: string; readonly apply: boolean }

export function parseArgs(argv: readonly string[]): Args | null {
  let account: string | null = null;
  let applyFlag = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--apply") applyFlag = true;
    else if (arg === "--account") {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) return null;
      account = next;
      i += 1;
    } else if (arg.startsWith("--account=")) account = arg.slice("--account=".length);
    else return null;
  }
  return account !== null && account.length > 0 ? { account, apply: applyFlag } : null;
}

const USAGE = "Usage: PROTOTYPE_DATABASE_URL=<source> bun run import:prototype --account <accountId> [--apply]";

export async function main(argv: readonly string[], env: Record<string, string | undefined>, out: (line: string) => void, err: (line: string) => void): Promise<number> {
  const args = parseArgs(argv);
  if (args === null) {
    err(USAGE);
    return EXIT.usage;
  }
  const sourceUrl = env["PROTOTYPE_DATABASE_URL"];
  if (!sourceUrl) {
    err("PROTOTYPE_DATABASE_URL is not set. It is read from the environment only, never from an argument.");
    return EXIT.usage;
  }
  if (!env["DATABASE_URL"]) {
    err("DATABASE_URL is not set: the script needs social-api's database as the target.");
    return EXIT.usage;
  }
  if (sourceUrl === env["DATABASE_URL"]) {
    err("PROTOTYPE_DATABASE_URL and DATABASE_URL name the same database: refused.");
    return EXIT.usage;
  }

  const { db } = await import("../src/lib/db");
  let source: SQL | null = null;
  try {
    // The target first: an account that does not exist refuses before the source is touched.
    let account: { id: string; username: string; platform: string } | null;
    try {
      account = await db.socialAccount.findUnique({ where: { id: args.account }, select: { id: true, username: true, platform: true } });
    } catch {
      err("The Operai database could not be read.");
      return EXIT.target;
    }
    if (account === null || account.platform !== "instagram") {
      err("The account does not exist. Connect it through Postforge first (OAuth), then run this again. Nothing was written.");
      return EXIT.account;
    }

    let validated: Validated;
    try {
      source = await openSource(sourceUrl);
      validated = validate(await readSource(source));
    } catch {
      err("The prototype database could not be read (is the address right, and is it the prototype's database?). Nothing was written.");
      return EXIT.source;
    }

    out(args.apply ? "Prototype history import: APPLY" : "Prototype history import: DRY RUN (nothing is written; add --apply to write)");
    out(`Target account: ${account.id} (@${USERNAME.test(account.username) ? account.username : "?"})`);
    if (validated.latestUsername !== null && validated.latestUsername.toLowerCase() !== account.username.toLowerCase()) {
      out(`WARNING: the prototype's latest username is @${validated.latestUsername}, the account is @${USERNAME.test(account.username) ? account.username : "?"}. Check this is the right account.`);
    }

    let present: Present;
    try {
      present = await loadPresent(db, account.id);
    } catch {
      err("The Operai database could not be read.");
      return EXIT.target;
    }
    const plan = planOf(validated, present);
    out(`${"table".padEnd(22)}${pad("found", 8)}${pad("to add", 9)}${pad("already present", 18)}`);
    for (const [table, key] of TABLES) out(`${table.padEnd(22)}${pad(plan[key].found, 8)}${pad(plan[key].toAdd, 9)}${pad(plan[key].present, 18)}`);

    if (validated.refusals.length > 0) {
      for (const r of validated.refusals.slice(0, MAX_REFUSALS_PRINTED)) err(`refused: ${r.table} id ${r.id}: ${r.reason}`);
      if (validated.refusals.length > MAX_REFUSALS_PRINTED) err(`... and ${validated.refusals.length - MAX_REFUSALS_PRINTED} more refused rows`);
      err(`${validated.refusals.length} source row(s) refused (rows are named by table and id only). Nothing was written.`);
      return EXIT.refused;
    }
    if (!args.apply) return EXIT.ok;

    try {
      await apply(db, account.id, validated, present, err);
    } catch (error) {
      if (!(error instanceof TargetFailure)) err("The Operai database refused the write; it was rolled back.");
      return EXIT.target;
    }

    // Found against present, read back from the account after the writes (AC-9.5).
    const after = planOf(validated, await loadPresent(db, account.id));
    out("After the apply, found against present on the account:");
    let missing = 0;
    for (const [table, key] of TABLES) {
      out(`${table.padEnd(22)}${pad(after[key].found, 8)} found${pad(after[key].present, 8)} present`);
      missing += after[key].toAdd;
    }
    if (missing > 0) {
      err(`${missing} source row(s) are not on the account after the apply (their source id is already held by another account).`);
      return EXIT.refused;
    }
    return EXIT.ok;
  } catch {
    err("The import stopped on an unexpected error. Nothing more is printed here, so that no address or row content can leak.");
    return EXIT.target;
  } finally {
    await source?.close().catch(() => undefined);
    await db.$disconnect().catch(() => undefined);
  }
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2), process.env, (line) => console.log(line), (line) => console.error(line)));
}
