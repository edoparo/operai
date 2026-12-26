/**
 * The prototype history import (specs/20261222-postforge T13; AC-9.1–9.9), driven as an operator drives it: the script is run as a
 * child process (so its exit status, stdout and stderr are what a person sees) against
 *   - the TARGET: social_test, through the world of test-support/world.ts;
 *   - a fixture SOURCE: the local database `postforge_proto_test`, built here from the prototype's migration 1
 *     (scripts/fixtures/prototype-schema.sql). Never the real prototype database.
 * Fixture times are dated from the process clock by days, never by a margin the database's `now()` could disturb.
 */
import { SQL } from "bun";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PERSONAS, call, db, makeAccount, makeMedia, makeMediaSnapshot, resetWorld } from "../test-support/world";
import { SOCIAL_ACCESS, startFakeAuth } from "../test-support/fakeAuth";
import { cleanMetrics, openSource, parseArgs, safeId } from "./import-prototype";

const SCRIPT = join(import.meta.dir, "import-prototype.ts");
const SCHEMA = readFileSync(join(import.meta.dir, "fixtures", "prototype-schema.sql"), "utf8");
const DAY = 24 * 3600 * 1000;
const NOW = Date.now();
const ago = (days: number): Date => new Date(NOW - days * DAY);

const KV_SENTINEL = "KV-SENTINEL-TOKEN-8f3a91c0d2";
const ERROR_SENTINEL = "ERROR-SENTINEL-https://graph.instagram.example/secret";
const CONTENT_SENTINEL = "CONTENT-SENTINEL-4471";
const PASSWORD_SENTINEL = "PW-SENTINEL-93bd71e5";

const withDatabase = (url: string, name: string): string => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
};
const TARGET_URL = process.env["DATABASE_URL"]!;
const PROTO_NAME = "postforge_proto_test";
const PROTO_URL = withDatabase(TARGET_URL, PROTO_NAME);

const auth = startFakeAuth();
let proto: SQL;

beforeAll(async () => {
  const admin = new SQL(withDatabase(TARGET_URL, "postgres"), { max: 1 });
  const exists = await admin`SELECT 1 FROM pg_database WHERE datname = ${PROTO_NAME}`;
  if (exists.length === 0) await admin.unsafe(`CREATE DATABASE ${PROTO_NAME}`);
  await admin.close();
  proto = new SQL(PROTO_URL, { max: 2 });
});
afterAll(async () => {
  await proto.close();
  auth.stop();
});

beforeEach(async () => {
  await resetWorld();
  auth.reset();
  auth.holds(PERSONAS.alice.sub, [SOCIAL_ACCESS]);
  // A fresh prototype database every test: its public schema is rebuilt from the prototype's own migration.
  await proto.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await proto.unsafe(SCHEMA);
});

// ─── The fixture prototype ───────────────────────────────────────────────────

async function seedMedia(id: string, o: { type?: string; product?: string; caption?: string | null; permalink?: string | null; published?: Date; synced?: Date | null } = {}) {
  await proto`INSERT INTO ig_media (id, media_type, media_product_type, caption, permalink, thumbnail_url, published_at, first_seen_at, last_synced_at)
    VALUES (${id}, ${o.type ?? "VIDEO"}, ${o.product ?? "REELS"}, ${o.caption === undefined ? `caption of ${id}` : o.caption}, ${o.permalink === undefined ? `https://www.instagram.com/reel/${id}/` : o.permalink},
            ${"https://cdn.example/expired.jpg?sig=abc"}, ${o.published ?? ago(5)}, ${ago(4)}, ${o.synced === undefined ? ago(1) : o.synced})`;
}
async function seedMediaSnapshot(mediaId: string, takenAt: Date, metrics: unknown): Promise<string> {
  // The jsonb value goes in as a literal: a bound text parameter cast to jsonb would be stored as a JSON string, not the object.
  const literal = JSON.stringify(metrics).replaceAll("'", "''");
  const rows = await proto.unsafe(`INSERT INTO ig_media_snapshot (media_id, taken_at, metrics) VALUES ('${mediaId}', '${takenAt.toISOString()}', '${literal}'::jsonb) RETURNING id`);
  return String(rows[0]!["id"]);
}
async function seedAccountSnapshot(takenAt: Date, username: string | null, followers: number | null = 100) {
  await proto`INSERT INTO ig_account_snapshot (taken_at, username, followers_count, follows_count, media_count) VALUES (${takenAt}, ${username}, ${followers}, ${10}, ${20})`;
}
async function seedRun(o: { ok: boolean | null; finished: boolean; error?: string | null; seen?: number }) {
  await proto`INSERT INTO sync_run (started_at, finished_at, ok, media_seen, stories_seen, snapshots, error)
    VALUES (${ago(2)}, ${o.finished ? ago(2) : null}, ${o.ok}, ${o.seen ?? 7}, ${1}, ${6}, ${o.error ?? null})`;
}
/** The standard prototype: 3 media (one with a non-Instagram permalink), 4 media snapshots, 2 account snapshots, 3 runs, and the token's table. */
async function seedPrototype() {
  await seedMedia("m1");
  await seedMedia("m2", { product: "STORY", type: "IMAGE", published: ago(1) });
  await seedMedia("m3", { permalink: "https://evil.example/p/m3/", caption: "plain", synced: null });
  await seedMediaSnapshot("m1", ago(3), { views: 100, reach: 80, saved: 3 });
  await seedMediaSnapshot("m1", ago(1), { views: 150, reach: 120, saved: 5 });
  await seedMediaSnapshot("m2", ago(1), { views: 40 });
  await seedMediaSnapshot("m3", ago(2), { views: 9 });
  await seedAccountSnapshot(ago(3), "welldsagl", 100);
  await seedAccountSnapshot(ago(1), "welldsagl", 110);
  await seedRun({ ok: true, finished: true });
  await seedRun({ ok: false, finished: true, error: ERROR_SENTINEL });
  await seedRun({ ok: null, finished: false });
  // The prototype's key-value table, with its token. The importer must never read it.
  await proto.unsafe(`INSERT INTO ${"k" + "v"} (key, value) VALUES ('instagram_token', '${JSON.stringify({ access_token: KV_SENTINEL })}'::jsonb)`);
}

// ─── Running it ──────────────────────────────────────────────────────────────

interface Result { code: number; out: string; err: string; all: string }
async function run(accountId: string, flags: string[] = [], env: Record<string, string | undefined> = {}): Promise<Result> {
  const child = Bun.spawn([process.execPath, "run", SCRIPT, "--account", accountId, ...flags], {
    cwd: join(import.meta.dir, ".."),
    env: { PATH: process.env["PATH"] ?? "", HOME: process.env["HOME"] ?? "", DATABASE_URL: TARGET_URL, PROTOTYPE_DATABASE_URL: PROTO_URL, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { code, out, err, all: `${out}\n${err}` };
}
const apply = (accountId: string, env: Record<string, string | undefined> = {}) => run(accountId, ["--apply"], env);

async function counts() {
  return {
    media: await db.media.count(),
    mediaSnapshots: await db.mediaSnapshot.count(),
    accountSnapshots: await db.accountSnapshot.count(),
    runs: await db.syncRun.count(),
  };
}
const ZERO = { media: 0, mediaSnapshots: 0, accountSnapshots: 0, runs: 0 };
const account = () => makeAccount({ username: "welldsagl" });
/** The report's row of a table, from its first (before-apply) table: [found, to add, already present]. */
function row(out: string, table: string): number[] {
  const line = out.split("After the apply")[0]!.split("\n").find((l) => l.startsWith(table))!;
  return line.slice(table.length).trim().split(/\s+/).map(Number);
}

// ─── AC-9.1: dry run ─────────────────────────────────────────────────────────

describe("dry run (AC-9.1)", () => {
  it("prints found / to add / already present per table and writes nothing", async () => {
    await seedPrototype();
    const a = await account();
    const res = await run(a.id);
    expect(res.code).toBe(0);
    expect(res.out).toContain("DRY RUN");
    expect(res.out).toContain("already present");
    expect(row(res.out, "ig_media ")).toEqual([3, 3, 0]);
    expect(row(res.out, "ig_media_snapshot")).toEqual([4, 4, 0]);
    expect(row(res.out, "ig_account_snapshot")).toEqual([2, 2, 0]);
    expect(row(res.out, "sync_run")).toEqual([3, 3, 0]);
    expect(await counts()).toEqual(ZERO);
  });

  it("is a dry run unless told to apply: the flag is the only switch", () => {
    expect(parseArgs(["--account", "x"])).toEqual({ account: "x", apply: false });
    expect(parseArgs(["--account=x", "--apply"])).toEqual({ account: "x", apply: true });
    expect(parseArgs(["--apply"])).toBeNull();
    expect(parseArgs(["--account", "x", "--force"])).toBeNull();
    expect(parseArgs(["--account"])).toBeNull();
  });

  it("a usage error is exit 1 and says how to call it", async () => {
    const child = Bun.spawn([process.execPath, "run", SCRIPT], { cwd: join(import.meta.dir, ".."), env: { PATH: process.env["PATH"] ?? "" }, stdout: "pipe", stderr: "pipe" });
    const err = await new Response(child.stderr).text();
    expect([await child.exited, err]).toEqual([1, expect.stringContaining("Usage:")]);
  });

  it("refuses to run without PROTOTYPE_DATABASE_URL, or when it names the target itself", async () => {
    const a = await account();
    const missing = await run(a.id, [], { PROTOTYPE_DATABASE_URL: "" });
    expect([missing.code, missing.err]).toEqual([1, expect.stringContaining("PROTOTYPE_DATABASE_URL")]);
    const same = await run(a.id, [], { PROTOTYPE_DATABASE_URL: TARGET_URL });
    expect(same.code).toBe(1);
    expect(same.all).not.toContain(TARGET_URL);
  });
});

// ─── AC-9.2: apply, twice ────────────────────────────────────────────────────

describe("apply (AC-9.2, AC-9.5)", () => {
  it("adds every row, and a second apply adds 0 and reports every row already present", async () => {
    await seedPrototype();
    const a = await account();
    const first = await apply(a.id);
    expect(first.code).toBe(0);
    expect(await counts()).toEqual({ media: 3, mediaSnapshots: 4, accountSnapshots: 2, runs: 3 });
    expect(first.out).toContain("found against present");
    expect(first.out).toMatch(/ig_media\s+3 found\s+3 present/);
    expect(first.out).toMatch(/sync_run\s+3 found\s+3 present/);

    const second = await apply(a.id);
    expect(second.code).toBe(0);
    expect(row(second.out, "ig_media ")).toEqual([3, 0, 3]);
    expect(row(second.out, "ig_media_snapshot")).toEqual([4, 0, 4]);
    expect(row(second.out, "ig_account_snapshot")).toEqual([2, 0, 2]);
    expect(row(second.out, "sync_run")).toEqual([3, 0, 3]);
    expect(await counts()).toEqual({ media: 3, mediaSnapshots: 4, accountSnapshots: 2, runs: 3 });
  });

  it("maps the media as the plan says: source ids, times, imported mark, no thumbnail, a foreign permalink stored as nothing", async () => {
    await seedPrototype();
    const a = await account();
    await apply(a.id);
    const m1 = await db.media.findFirstOrThrow({ where: { accountId: a.id, platformMediaId: "m1" } });
    expect(m1).toMatchObject({ mediaType: "VIDEO", productType: "REELS", caption: "caption of m1", permalink: "https://www.instagram.com/reel/m1/", importedFrom: "prototype", thumbnailKey: null, thumbnailType: null });
    expect(m1.lastMeasuredAt?.getTime()).toBe(ago(1).getTime());
    expect(m1.lastSeenAt.getTime()).toBe(ago(1).getTime());
    expect(m1.firstSeenAt.getTime()).toBe(ago(4).getTime());
    const m3 = await db.media.findFirstOrThrow({ where: { accountId: a.id, platformMediaId: "m3" } });
    expect(m3.permalink).toBeNull();
    expect(m3.lastMeasuredAt).toBeNull();
    expect(m3.lastSeenAt.getTime()).toBe(ago(4).getTime()); // coalesce(last_synced_at, first_seen_at)
  });

  it("keeps only finite metrics >= 0 under plain names, and a __proto__ key is dropped and never touches the prototype", async () => {
    expect(cleanMetrics({ views: 3, reach: -1, saved: "5", shares: null, "bad name": 2, ok_2: 0 })).toEqual({ views: 3, ok_2: 0 });
    const fromJson = cleanMetrics(JSON.parse('{"__proto__": 4, "views": 1}'));
    expect(Object.getPrototypeOf(fromJson)).toBe(Object.prototype);
    expect(fromJson).toEqual({ views: 1 });
    expect(cleanMetrics([1, 2])).toBeNull();
    expect(cleanMetrics("x")).toBeNull();
    expect(Object.keys(cleanMetrics(Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`m${i}`, i])))!).length).toBe(64);

    await seedMedia("m1");
    await seedMediaSnapshot("m1", ago(1), { views: 7, reach: -3, saved: "x", weird: 1.5 });
    const a = await account();
    expect((await apply(a.id)).code).toBe(0);
    const snap = await db.mediaSnapshot.findFirstOrThrow();
    expect(snap.metrics).toEqual({ views: 7, weird: 1.5 });
    expect(snap.runId).toBeNull();
    expect(snap.importSourceId).toMatch(/^ig_media_snapshot:\d+$/);
  });

  it("imports an account snapshot with its counts and the account it was made for", async () => {
    await seedAccountSnapshot(ago(2), "welldsagl", 321);
    const a = await account();
    await apply(a.id);
    const snap = await db.accountSnapshot.findFirstOrThrow();
    expect(snap).toMatchObject({ accountId: a.id, username: "welldsagl", followersCount: 321, followsCount: 10, mediaCount: 20, runId: null });
    expect(snap.takenAt.getTime()).toBe(ago(2).getTime());
  });

  it("imports a run as a run: ok stays ok, a failure gets our code and none of the prototype's text, an unfinished one stays open", async () => {
    await seedPrototype();
    const a = await account();
    await apply(a.id);
    const runs = await db.syncRun.findMany({ where: { accountId: a.id }, orderBy: { importSourceId: "asc" } });
    expect(runs.map((r) => [r.trigger, r.outcome, r.errorCode, r.errorMessage, r.endedAt === null])).toEqual([
      ["import", "ok", null, null, false],
      ["import", "failed", "imported_failure", null, false],
      ["import", null, null, null, true],
    ]);
    expect(runs[0]).toMatchObject({ mediaSeen: 7, storiesSeen: 1, snapshotsWritten: 6, requestedBy: null });
    // The run list reads them like any other: the open one, with no live lease, is `interrupted`.
    const list = await call("GET", `/v1/accounts/${a.id}/runs`);
    expect(list.status).toBe(200);
    expect(list.json.runs.map((r: { outcome: string }) => r.outcome).sort()).toEqual(["failed", "interrupted", "ok"]);
    expect(list.text).not.toContain(ERROR_SENTINEL);
  });
});

// ─── AC-9.3: an existing media ───────────────────────────────────────────────

describe("a media Operai already has (AC-9.3)", () => {
  it("keeps its row as it is, adds only the snapshots it lacks, and keeps the snapshots both systems took", async () => {
    await seedMedia("m1", { caption: "the prototype's caption" });
    await seedMediaSnapshot("m1", ago(3), { views: 100 });
    await seedMediaSnapshot("m1", ago(1), { views: 150 });
    const a = await account();
    const native = await makeMedia(a.id, { platformMediaId: "m1", caption: "Operai's caption", firstSeenAt: ago(2), lastSeenAt: ago(0.5), permalink: null });
    await makeMediaSnapshot(native.id, { views: 160 }, ago(0.5));
    const before = await db.media.findUniqueOrThrow({ where: { id: native.id } });

    const res = await apply(a.id);
    expect(res.code).toBe(0);
    expect(await db.media.findUniqueOrThrow({ where: { id: native.id } })).toEqual(before);
    expect(await db.media.count()).toBe(1);
    const snaps = await db.mediaSnapshot.findMany({ where: { mediaId: native.id }, orderBy: { takenAt: "asc" } });
    expect(snaps.map((s) => (s.metrics as { views: number }).views)).toEqual([100, 150, 160]);
    expect(snaps.map((s) => s.importSourceId === null)).toEqual([false, false, true]);
  });

  it("the report counts the media as already present", async () => {
    await seedMedia("m1");
    const a = await account();
    await makeMedia(a.id, { platformMediaId: "m1" });
    expect(row((await run(a.id)).out, "ig_media ")).toEqual([1, 0, 1]);
  });
});

// ─── AC-9.4: the account ─────────────────────────────────────────────────────

describe("the target account (AC-9.4)", () => {
  it("an account that does not exist is exit 2 and nothing is written", async () => {
    await seedPrototype();
    const res = await apply("no-such-account");
    expect(res.code).toBe(2);
    expect(res.err).toContain("does not exist");
    expect(await counts()).toEqual(ZERO);
  });

  it("a username that differs from the prototype's latest is a warning line, and the import goes on", async () => {
    await seedPrototype();
    const a = await makeAccount({ username: "someoneelse" });
    const res = await apply(a.id);
    expect(res.code).toBe(0);
    expect(res.out).toMatch(/WARNING: the prototype's latest username is @welldsagl, the account is @someoneelse/);
    expect((await counts()).media).toBe(3);
  });

  it("the same username (any case) is no warning", async () => {
    await seedPrototype();
    const a = await makeAccount({ username: "WellDSagl" });
    expect((await run(a.id)).out).not.toContain("WARNING");
  });
});

// ─── AC-9.5: a refused row ───────────────────────────────────────────────────

describe("a malformed row (AC-9.5)", () => {
  it("is named by table and id only, never by content, and nothing at all is written", async () => {
    await seedPrototype();
    const bad = await seedMediaSnapshot("m1", ago(0.5), [CONTENT_SENTINEL]);
    const badAccount = await proto`INSERT INTO ig_account_snapshot (taken_at, username, followers_count) VALUES (${ago(0.2)}, ${CONTENT_SENTINEL}, ${-5}) RETURNING id`;
    const a = await account();
    const res = await apply(a.id);
    expect(res.code).toBe(4);
    expect(res.err).toContain(`refused: ig_media_snapshot id ${bad}: metrics_not_object`);
    expect(res.err).toContain(`refused: ig_account_snapshot id ${badAccount[0]!["id"]}: bad_count`);
    expect(res.all).not.toContain(CONTENT_SENTINEL);
    expect(await counts()).toEqual(ZERO);
    // the dry run says the same, so the operator learns it before applying
    expect((await run(a.id)).code).toBe(4);
  });

  it("an id that is not a plain token is not quoted either", () => {
    expect(safeId("m_1.x-9")).toBe("m_1.x-9");
    expect(safeId("has space and text")).toBe("(unprintable)");
    expect(safeId("x".repeat(80))).toBe("(unprintable)");
    expect(safeId(null)).toBe("(unprintable)");
  });
});

// ─── AC-9.6, AC-9.7: the token's table and the address ───────────────────────

describe("the prototype's token and the source address (AC-9.6, AC-9.7)", () => {
  it("the script never names the prototype's key-value table (this reads the file)", () => {
    const text = readFileSync(SCRIPT, "utf8");
    expect(text.toLowerCase()).not.toContain("k" + "v");
  });

  it("the token appears nowhere: not in the Operai database, not in stdout, not in stderr; the error column's text neither", async () => {
    await seedPrototype();
    const a = await account();
    const res = await apply(a.id);
    expect(res.code).toBe(0);
    expect(res.all).not.toContain(KV_SENTINEL);
    expect(res.all).not.toContain(ERROR_SENTINEL);
    for (const table of ["brand", "social_account", "social_credential", "connect_attempt", "media", "media_snapshot", "account_snapshot", "sync_run", "refused_metric"]) {
      const rows = await db.$queryRawUnsafe<Array<{ doc: string }>>(`SELECT t::text AS doc FROM "${table}" t`);
      for (const r of rows) {
        expect(r.doc).not.toContain(KV_SENTINEL);
        expect(r.doc).not.toContain(ERROR_SENTINEL);
      }
    }
  });

  it("the source session is read-only: a write on it is refused by the server", async () => {
    const source = await openSource(PROTO_URL);
    let code: unknown = null;
    try {
      await source`INSERT INTO ig_media (id, media_type, media_product_type, published_at) VALUES ('w', 'IMAGE', 'FEED', now())`;
    } catch (error) {
      code = (error as { errno?: unknown }).errno;
    }
    await source.close();
    expect(code).toBe("25006"); // read_only_sql_transaction
    expect((await proto`SELECT count(*)::int AS n FROM ig_media`)[0]!["n"]).toBe(0);
  });

  it("an unreachable source is exit 3 and neither its address nor its password is printed", async () => {
    const a = await account();
    const url = `postgres://someone:${PASSWORD_SENTINEL}@127.0.0.1:6/postforge`;
    const res = await run(a.id, ["--apply"], { PROTOTYPE_DATABASE_URL: url });
    expect(res.code).toBe(3);
    expect(res.all).not.toContain(PASSWORD_SENTINEL);
    expect(res.all).not.toContain("127.0.0.1");
    expect(res.all).not.toContain("someone");
    expect(await counts()).toEqual(ZERO);
  });

  it("an address that is not an address, and a database that is not the prototype's, are exit 3 and quote nothing", async () => {
    const a = await account();
    for (const url of [`not a url ${PASSWORD_SENTINEL}`, `postgres://u:${PASSWORD_SENTINEL}@localhost:5435/`]) {
      const res = await run(a.id, [], { PROTOTYPE_DATABASE_URL: url });
      expect(res.code).toBe(3);
      expect(res.all).not.toContain(PASSWORD_SENTINEL);
    }
    await proto.unsafe("DROP TABLE sync_run");
    const missing = await run(a.id);
    expect(missing.code).toBe(3);
    expect(missing.all).not.toContain(PROTO_URL);
    expect(missing.all).not.toContain(new URL(PROTO_URL).password);
  });

  it("a normal run prints neither the target's nor the source's address", async () => {
    await seedPrototype();
    const a = await account();
    const res = await apply(a.id);
    const secret = new URL(PROTO_URL).password;
    expect(res.all).not.toContain(PROTO_URL);
    if (secret) expect(res.all).not.toContain(secret);
    expect(res.all).not.toContain(PROTO_NAME);
    expect(res.all).not.toContain(TARGET_URL);
  });
});

// ─── AC-9.8: the metrics page ────────────────────────────────────────────────

describe("imported media on the metrics page (AC-9.8)", () => {
  it("show like any other, with no thumbnail (the placeholder) until a run copies one", async () => {
    await seedPrototype();
    const a = await account();
    expect((await apply(a.id)).code).toBe(0);
    const res = await call("GET", `/v1/accounts/${a.id}/metrics`);
    expect(res.status).toBe(200);
    const rows = res.json.media as Array<{ id: string; thumbnail: unknown; permalink: string | null }>;
    expect(rows.length).toBe(3);
    expect(rows.every((r) => r.thumbnail === null)).toBe(true);
    const m1 = await db.media.findFirstOrThrow({ where: { accountId: a.id, platformMediaId: "m1" } });
    expect(rows.find((r) => r.id === m1.id)?.permalink).toBe("https://www.instagram.com/reel/m1/");
  });
});

// ─── AC-9.9: bringing the history up to date again ───────────────────────────

describe("a re-run after the prototype kept measuring (AC-9.9)", () => {
  it("adds exactly the rows measured since and leaves every row already there unchanged", async () => {
    await seedPrototype();
    const a = await account();
    expect((await apply(a.id)).code).toBe(0);
    const snapshot = {
      media: await db.media.findMany({ orderBy: { platformMediaId: "asc" } }),
      snaps: await db.mediaSnapshot.findMany({ orderBy: { importSourceId: "asc" } }),
      runs: await db.syncRun.findMany({ orderBy: { importSourceId: "asc" } }),
    };

    // the prototype measured on: a new media, a new snapshot of an old media, a new account snapshot, a new run
    await seedMedia("m4", { published: ago(0.2), synced: ago(0.1) });
    await seedMediaSnapshot("m4", ago(0.1), { views: 5 });
    await seedMediaSnapshot("m1", ago(0.1), { views: 170 });
    await seedAccountSnapshot(ago(0.1), "welldsagl", 120);
    await seedRun({ ok: true, finished: true, seen: 9 });
    // and an old row edited at its side: the import must NOT follow (an existing row is never changed)
    await proto`UPDATE ig_media SET caption = 'edited in the prototype' WHERE id = 'm1'`;

    const dry = await run(a.id);
    expect(row(dry.out, "ig_media ")).toEqual([4, 1, 3]);
    expect(row(dry.out, "ig_media_snapshot")).toEqual([6, 2, 4]);
    expect(row(dry.out, "ig_account_snapshot")).toEqual([3, 1, 2]);
    expect(row(dry.out, "sync_run")).toEqual([4, 1, 3]);

    expect((await apply(a.id)).code).toBe(0);
    expect(await counts()).toEqual({ media: 4, mediaSnapshots: 6, accountSnapshots: 3, runs: 4 });
    const after = {
      media: (await db.media.findMany({ orderBy: { platformMediaId: "asc" } })).filter((m) => m.platformMediaId !== "m4"),
      snaps: (await db.mediaSnapshot.findMany({ orderBy: { importSourceId: "asc" } })).filter((s) => snapshot.snaps.some((o) => o.id === s.id)),
      runs: (await db.syncRun.findMany({ orderBy: { importSourceId: "asc" } })).filter((r) => snapshot.runs.some((o) => o.id === r.id)),
    };
    expect(after).toEqual(snapshot);
    const third = await run(a.id);
    expect([row(third.out, "ig_media ")[1], row(third.out, "ig_media_snapshot")[1], row(third.out, "ig_account_snapshot")[1], row(third.out, "sync_run")[1]]).toEqual([0, 0, 0, 0]);
  });
});

// ─── A source id another account already holds ───────────────────────────────

describe("a source id held by another account", () => {
  it("is not claimed twice: the apply says so and exits 4 instead of reporting it present", async () => {
    await seedMedia("m1");
    await seedMediaSnapshot("m1", ago(1), { views: 1 });
    const a = await account();
    const other = await makeAccount({ username: "other" });
    const otherMedia = await makeMedia(other.id, { platformMediaId: "x" });
    const taken = (await proto`SELECT id FROM ig_media_snapshot`)[0]!["id"];
    await db.mediaSnapshot.create({ data: { id: "held", mediaId: otherMedia.id, takenAt: ago(9), metrics: { views: 1 }, importSourceId: `ig_media_snapshot:${taken}` } });
    const res = await apply(a.id);
    expect(res.code).toBe(4);
    expect(res.err).toContain("already held by another account");
  });
});
