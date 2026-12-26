/**
 * meApi — `GET /v1/me`, the one read that decides every control (specs/20261222-postforge plan § API contracts, AC-8.5, AC-8.6, AC-2.9).
 *
 *   200 { manageAccounts: boolean, instagramConnect: { configured: boolean } }
 *   401, 403 `forbidden` (no `social:access`), 503 `authz_unavailable`
 *
 * The browser never evaluates a grant: whether the person manages accounts is what the server says here, never
 * `usePermissions()` (design § Who sees what). The answer is read defensively and fails closed: only a literal `true` shows a
 * control, so a body this build cannot read leaves every write control out and Instagram "not set up".
 */
import { getJson } from './api'

export interface Me {
  /** The person holds `account:manage`: brand and account writes, connect, reconnect, disconnect. */
  manageAccounts: boolean
  /** The Meta app credentials are set in this environment (AC-2.9); false disables Connect and Reconnect. */
  instagramConnect: { configured: boolean }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Reads a `/v1/me` body into a `Me`; anything it cannot vouch for reads as `false`. */
export function readMe(body: unknown): Me {
  const record = isRecord(body) ? body : {}
  const connect = isRecord(record.instagramConnect) ? record.instagramConnect : {}
  return {
    manageAccounts: record.manageAccounts === true,
    instagramConnect: { configured: connect.configured === true },
  }
}

export const getMe = async (init?: RequestInit): Promise<Me> => readMe(await getJson<unknown>('/v1/me', init))
