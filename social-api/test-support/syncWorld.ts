/**
 * Fixtures for the sync tests (specs/20261222-postforge T8): an account that holds a credential the way a completed connection leaves
 * it, with the fake Instagram's sentinel token for a persona, and a gate that holds a run at a chosen call.
 */
import { CredentialCipher } from "../src/crypto/credentialCipher";
import { env } from "../src/lib/env";
import { Secret } from "../src/lib/secret";
import { parseTokenKeys } from "../src/lib/tokenKeys";
import { FAKE_ACCOUNTS, type FakePersona } from "./fakeInstagram";
import { db, makeAccount } from "./world";

export const DAY = 24 * 60 * 60 * 1000;

export function testCipher(): CredentialCipher {
  const parsed = parseTokenKeys(env.SOCIAL_TOKEN_KEYS);
  if (!parsed.ok) throw new Error("test keys");
  return new CredentialCipher(parsed.keys);
}

export interface ConnectedOptions {
  readonly persona?: FakePersona;
  readonly brandId?: string;
  readonly refreshedAt?: Date;
  readonly expiresAt?: Date;
  readonly generation?: number;
  /** Default: due now. */
  readonly nextSyncAt?: Date;
  readonly token?: string;
  /** Default: the persona's Instagram id; two accounts of one persona need distinct ones. */
  readonly platformAccountId?: string;
}

/** An account of `persona`'s Instagram account with a credential holding that persona's long-lived sentinel token. */
export async function makeConnectedAccount(options: ConnectedOptions = {}) {
  const persona = FAKE_ACCOUNTS[options.persona ?? "welldsagl"];
  const account = await makeAccount({ ...(options.brandId ? { brandId: options.brandId } : {}), platformAccountId: options.platformAccountId ?? persona.userId, username: persona.username });
  if (options.nextSyncAt) await db.socialAccount.update({ where: { id: account.id }, data: { nextSyncAt: options.nextSyncAt } });
  await putCredential(account.id, options.token ?? persona.longToken, options);
  return account;
}

export async function putCredential(accountId: string, token: string, options: ConnectedOptions = {}) {
  const now = new Date();
  const sealed = testCipher().encrypt(accountId, new Secret(token));
  const data = {
    keyVersion: sealed.keyVersion,
    iv: sealed.iv,
    ciphertext: sealed.ciphertext,
    generation: options.generation ?? 1,
    obtainedAt: now,
    refreshedAt: options.refreshedAt ?? now,
    expiresAt: options.expiresAt ?? new Date(now.getTime() + 60 * DAY),
  };
  return db.socialCredential.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
}

/** Holds a caller until released; `reached` resolves when the first caller arrives. */
export function createGate() {
  let release!: () => void;
  let reach!: () => void;
  const open = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (reach = resolve));
  return {
    reached,
    release,
    async hit(): Promise<void> {
      reach();
      await open;
    },
  };
}
