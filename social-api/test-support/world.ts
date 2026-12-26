/**
 * Test world for social-api route tests (specs/20261222-postforge T3): a request helper over the ASSEMBLED app with a signed-in
 * persona, direct inserts of the rows a test needs (so it can set up what a route would otherwise have to be driven for), and a reset
 * between tests.
 *
 * It knows nothing about `auth`: what each persona holds is scripted on the fake host of fakeAuth.ts.
 *
 * TRAP: get `app`, `MAX_REQUEST_BODY_BYTES`, `db` and `env` from HERE, and never import `../src/index` (or a module that imports
 * `../src/auth/jwt.middleware`) in a test file ABOVE this one. The harness replaces the JWT middleware with `mock.module`, which only
 * affects modules loaded afterwards: a test file that loads `index.ts` first runs against the REAL middleware when it is run alone, and
 * passes only when an earlier file in the same `bun test` process installed the mock. Run every new test file alone before trusting it.
 */

import { setupTestAuth } from "./testAuth";
import type { Prisma } from "../src/lib/generated/prisma/client";

const harness = setupTestAuth();
await harness.init();

const { app, MAX_REQUEST_BODY_BYTES } = await import("../src/index");
const { db } = await import("../src/lib/db");
const { env } = await import("../src/lib/env");

export { app, db, env, MAX_REQUEST_BODY_BYTES };

// ─── Personas and requests ───────────────────────────────────────────────────

export interface Persona {
  readonly sub: string;
}

/** The callers every test file uses. They are only identities: what each one holds is what the fake `auth` says for its `sub`. */
export const PERSONAS = {
  alice: { sub: "user-alice" },
  bob: { sub: "user-bob" },
  admin: { sub: "user-admin" },
} satisfies Record<string, Persona>;

export type PersonaName = keyof typeof PERSONAS;

const tokens = new Map<string, string>();
async function tokenFor(name: PersonaName): Promise<string> {
  const cached = tokens.get(name);
  if (cached) return cached;
  const token = await harness.signToken({ sub: PERSONAS[name].sub, email: `${name}@welld.test`, name: `Name of ${name}` });
  tokens.set(name, token);
  return token;
}

export interface CallOptions {
  /** A persona, or null for no Authorization header. Default alice. */
  readonly as?: PersonaName | null;
  /** Serialised as JSON. */
  readonly body?: unknown;
  /** Sent as is, with a JSON content type: for malformed bodies. */
  readonly rawBody?: string;
  readonly headers?: Record<string, string>;
}

export async function call(method: string, path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = { ...options.headers };
  const as = options.as === undefined ? "alice" : options.as;
  if (as) headers["Authorization"] = `Bearer ${await tokenFor(as)}`;
  const payload = options.rawBody ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined);
  if (payload !== undefined) headers["Content-Type"] = "application/json";
  const res = await app.request(path, { method, headers, ...(payload !== undefined ? { body: payload } : {}) });
  const text = await res.text();
  // Only a JSON answer is parsed: `/docs` is HTML and a stray 404 may be plain text, and neither may crash the helper before the
  // test can say what it expected.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json: any = text && (res.headers.get("content-type") ?? "").includes("json") ? JSON.parse(text) : undefined;
  return { status: res.status, json, text, headers: res.headers };
}

/** The Authorization header a persona's request carries. */
export async function bearerOf(name: PersonaName): Promise<string> {
  return `Bearer ${await tokenFor(name)}`;
}

// ─── Rows, inserted directly ─────────────────────────────────────────────────

let counter = 0;
const next = (prefix: string) => `${prefix}-${++counter}`;

export function makeBrand(options: { name?: string; archived?: boolean } = {}) {
  const name = options.name ?? next("Brand");
  return db.brand.create({
    data: { id: next("brand"), name, nameKey: name.toLowerCase(), archivedAt: options.archived ? new Date() : null, createdBy: PERSONAS.admin.sub },
  });
}

/**
 * A `nextSyncAt` that is due by a margin no clock skew can erase. The claim compares `nextSyncAt <= now()` in the DATABASE, and the
 * database's clock trails (or leads) this process's by milliseconds; a fixture dated `new Date()` is "not yet due" for that long, so
 * a test that claims straight after creating the account fails or passes by timing. A minute in the past is due on any clock.
 */
export const dueAt = (): Date => new Date(Date.now() - 60_000);

/** An Instagram account of `brandId` (a new brand when none is given), due (see `dueAt`), with no credential. */
export async function makeAccount(options: { brandId?: string; username?: string; platformAccountId?: string } = {}) {
  const brandId = options.brandId ?? (await makeBrand()).id;
  return db.socialAccount.create({
    data: {
      id: next("acct"),
      brandId,
      platform: "instagram",
      platformAccountId: options.platformAccountId ?? next("ig"),
      username: options.username ?? next("user"),
      nextSyncAt: dueAt(),
      connectedBy: PERSONAS.admin.sub,
    },
  });
}

export async function makeMedia(accountId: string, options: Partial<Prisma.MediaUncheckedCreateInput> = {}) {
  const now = new Date();
  return db.media.create({
    data: {
      id: next("media"),
      accountId,
      platformMediaId: next("pm"),
      mediaType: "IMAGE",
      productType: "FEED",
      publishedAt: now,
      firstSeenAt: now,
      lastSeenAt: now,
      ...options,
    },
  });
}

export function makeMediaSnapshot(mediaId: string, metrics: Record<string, number> = { views: 10 }, takenAt = new Date()) {
  return db.mediaSnapshot.create({ data: { id: next("msnap"), mediaId, takenAt, metrics } });
}

export function makeAccountSnapshot(accountId: string, takenAt = new Date()) {
  return db.accountSnapshot.create({ data: { id: next("asnap"), accountId, takenAt, username: "u", followersCount: 1, followsCount: 1, mediaCount: 1 } });
}

// ─── Reset ───────────────────────────────────────────────────────────────────

const resetHooks: Array<() => void | Promise<void>> = [];

/** Runs `hook` at the end of every `resetWorld`: how a fake host puts itself back. */
export function onReset(hook: () => void | Promise<void>): void {
  resetHooks.push(hook);
}

/**
 * The tables, children first is not needed: one TRUNCATE ... CASCADE empties them all, and does not fire the append-only triggers on
 * the two snapshot tables (they guard UPDATE and DELETE; test cleanup is not a route).
 */
const TABLES = [
  "refused_metric",
  "account_snapshot",
  "media_snapshot",
  "media",
  "sync_run",
  "connect_attempt",
  "social_credential",
  "social_account",
  "brand",
] as const;

export async function resetWorld(): Promise<void> {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
  for (const hook of resetHooks) await hook();
}
