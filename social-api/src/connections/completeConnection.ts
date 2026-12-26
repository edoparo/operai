/**
 * Completing a connection (specs/20261222-postforge plan § Connect an Instagram account, step 4; AC-2.2 to AC-2.9, AC-5.6).
 *
 * The order is the security argument and is not to be rearranged:
 *   1. the attempt is consumed by ONE statement bound to the person, the clock and "not yet used"; no row, no call to Instagram;
 *   2. an error return is answered from the attempt alone;
 *   3. only then the code is exchanged, upgraded and the account read, all in memory (`Secret`s), nothing stored;
 *   4. a Reconnect whose Instagram account is not the one being reconnected is refused with nothing written;
 *   5. one transaction writes the account and its credential.
 * No part of the code, a token or Instagram's own message reaches an answer or a log line: a failed call is an `IgError` with a closed
 * kind, mapped to a code here.
 */

import { randomUUID } from "node:crypto";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { Prisma } from "../lib/generated/prisma/client";
import { ProblemError } from "../lib/problem";
import { Secret } from "../lib/secret";
import { loadAccountView, type AccountView } from "../accounts/accountView";
import { IgError } from "../instagram/errors";
import { createInstagramClient, type InstagramClient } from "../instagram/client";
import { instagramEndpoints } from "../instagram/request";
import { credentialCipher } from "./cipher";
import { classifyExchangeError } from "./classifyExchangeError";
import { hashState } from "./connectState";
import { INSTAGRAM_SCOPES } from "./authorizeUrl";

export interface CompleteInput {
  readonly userId: string;
  readonly state: string;
  readonly code?: string | undefined;
  readonly error?: string | undefined;
}

export interface CompleteResult {
  readonly outcome: "connected" | "reconnected";
  readonly account: AccountView;
  readonly brandKept: boolean;
}

interface ConsumedAttempt {
  readonly purpose: string;
  readonly brandId: string | null;
  readonly accountId: string | null;
}

const refusal = (status: number, code: string, detail: string, extras?: Record<string, unknown>) =>
  new ProblemError({ status, code, detail, ...(extras ? { extras } : {}) });

/** One statement: unknown, expired, used and another person's attempt are all "no row" (AC-2.7). */
async function consumeAttempt(state: string, userId: string): Promise<ConsumedAttempt> {
  const rows = await db.$queryRaw<ConsumedAttempt[]>`
    UPDATE connect_attempt SET "usedAt" = now()
    WHERE "stateHash" = ${hashState(state)} AND "usedAt" IS NULL AND "expiresAt" > now() AND "userId" = ${userId} AND platform = 'instagram'
    RETURNING purpose, "brandId", "accountId"`;
  const attempt = rows[0];
  if (!attempt) throw refusal(409, "oauth_state_invalid", "This connection attempt is no longer valid. Start again from Accounts.");
  return attempt;
}

/** What a failed Instagram call is to the person: only the code, never Instagram's words. */
function instagramFailure(error: unknown, failedAs: "instagram_exchange_failed" | "instagram_token_upgrade_failed"): ProblemError {
  if (!(error instanceof IgError)) throw error;
  console.error(`[connections] instagram call failed: kind=${error.kind}${error.status === undefined ? "" : ` status=${error.status}`}`);
  if (error.kind === "instagram_unavailable" || error.kind === "rate_limited") {
    return refusal(503, "instagram_unavailable", "Instagram could not be reached. Try again in a moment.");
  }
  if (failedAs === "instagram_exchange_failed" && classifyExchangeError(error) === "instagram_refused") {
    return refusal(422, "instagram_refused", "Instagram refused this account. It may need to be added as a tester of the Meta app.");
  }
  return failedAs === "instagram_exchange_failed"
    ? refusal(502, "instagram_exchange_failed", "Instagram did not accept the connection.")
    : refusal(502, "instagram_token_upgrade_failed", "Instagram did not issue a long-lived token.");
}

async function viaInstagram<T>(call: () => Promise<T>, failedAs: "instagram_exchange_failed" | "instagram_token_upgrade_failed"): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw instagramFailure(error, failedAs);
  }
}

export function instagramClientFor(app: { appId: string; appSecret: string; redirectUri: string }): InstagramClient {
  return createInstagramClient({
    endpoints: instagramEndpoints(env.SOCIAL_INSTAGRAM_MODE, env.fakeInstagramUrl),
    app: { appId: app.appId, appSecret: new Secret(app.appSecret), redirectUri: app.redirectUri },
  });
}

export async function completeConnection(input: CompleteInput): Promise<CompleteResult> {
  const attempt = await consumeAttempt(input.state, input.userId);

  if (input.error !== undefined) {
    if (input.error === "access_denied") throw refusal(422, "connect_cancelled", "The account was not connected.");
    throw refusal(422, "instagram_refused", "Instagram refused this account. It may need to be added as a tester of the Meta app.");
  }
  const app = env.instagramApp;
  if (app === null) throw refusal(503, "oauth_not_configured", "Connecting Instagram is not configured");
  // Instagram ends a successful redirect with `#_`; the browser does not send a fragment, but a copy of the address might.
  const code = new Secret((input.code ?? "").replace(/#_$/, ""));
  const client = instagramClientFor(app);

  const exchanged = await viaInstagram(() => client.exchangeCode(code), "instagram_exchange_failed");
  if (!INSTAGRAM_SCOPES.every((scope) => exchanged.permissions.includes(scope))) {
    throw refusal(422, "scope_missing", "Instagram did not grant everything Postforge needs. Connect again and accept both permissions.");
  }
  const grant = await viaInstagram(() => client.upgradeToken(exchanged.accessToken), "instagram_token_upgrade_failed");
  // The id is Instagram's, read with the token just issued; the exchange's own `user_id` is not used.
  const identity = await viaInstagram(() => client.account(grant.accessToken), "instagram_exchange_failed");

  if (attempt.purpose === "reconnect") {
    const expected = await db.socialAccount.findUnique({ where: { id: attempt.accountId ?? "" }, select: { platformAccountId: true, username: true } });
    if (!expected) throw refusal(404, "account_not_found", "Account not found");
    if (expected.platformAccountId !== identity.userId) {
      // The tokens are dropped with this scope; X is untouched and nothing is created (AC-2.4, R-D19).
      throw refusal(409, "account_mismatch", "That is not the Instagram account being reconnected.", { expectedUsername: expected.username });
    }
  }

  for (let tries = 0; ; tries += 1) {
    try {
      const stored = await store(attempt, input.userId, identity, grant);
      return { outcome: attempt.purpose === "reconnect" ? "reconnected" : "connected", account: (await loadAccountView(stored.accountId))!, brandKept: stored.brandKept };
    } catch (error) {
      // Two connects of the same new Instagram account: the unique index decided; the loser runs again as the existing account.
      if (tries === 0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
}

async function store(
  attempt: ConsumedAttempt,
  userId: string,
  identity: { readonly userId: string; readonly username: string },
  grant: { readonly accessToken: Secret; readonly expiresInSeconds: number },
): Promise<{ accountId: string; brandKept: boolean }> {
  const cipher = credentialCipher();
  return db.$transaction(async (tx) => {
    const now = new Date();
    const existing = await tx.$queryRaw<Array<{ id: string; version: number }>>`
      SELECT id, version FROM social_account WHERE platform = 'instagram' AND "platformAccountId" = ${identity.userId} FOR UPDATE`;
    let accountId: string;
    let brandKept: boolean;
    let generation = 1;

    if (existing[0]) {
      accountId = existing[0].id;
      brandKept = true;
      const previous = await tx.socialCredential.findUnique({ where: { accountId }, select: { generation: true } });
      generation = (previous?.generation ?? 0) + 1;
      // Everything else stays: brand, history, who connected it first. The username follows what Instagram says now.
      await tx.socialAccount.update({
        where: { id: accountId },
        data: { username: identity.username, disconnectCode: null, nextSyncAt: now, version: { increment: 1 } },
      });
      // A reconnected account asks again for every metric it had been refused (AC-5.6).
      await tx.refusedMetric.deleteMany({ where: { accountId } });
    } else {
      if (attempt.brandId === null) throw refusal(409, "oauth_state_invalid", "This connection attempt is no longer valid. Start again from Accounts.");
      // The brand is locked while it is checked: an archive of it either committed first and is seen here, or waits for this transaction.
      const brand = await tx.$queryRaw<Array<{ archivedAt: Date | null }>>`SELECT "archivedAt" FROM brand WHERE id = ${attempt.brandId} FOR SHARE`;
      if (brand.length === 0) throw refusal(422, "brand_not_found", "Brand not found");
      if (brand[0]!.archivedAt !== null) throw refusal(422, "brand_archived", "An archived brand cannot take an account");
      accountId = randomUUID();
      brandKept = false;
      await tx.socialAccount.create({
        data: { id: accountId, brandId: attempt.brandId, platform: "instagram", platformAccountId: identity.userId, username: identity.username, nextSyncAt: now, connectedBy: userId },
      });
    }

    const sealed = cipher.encrypt(accountId, grant.accessToken);
    const credential = {
      keyVersion: sealed.keyVersion,
      iv: sealed.iv,
      ciphertext: sealed.ciphertext,
      generation,
      obtainedAt: now,
      refreshedAt: now,
      expiresAt: new Date(now.getTime() + grant.expiresInSeconds * 1000),
    };
    await tx.socialCredential.upsert({ where: { accountId }, create: { accountId, ...credential }, update: credential });
    return { accountId, brandKept };
  });
}

