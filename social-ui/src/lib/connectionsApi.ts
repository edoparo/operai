/**
 * connectionsApi — the two OAuth routes (specs/20261222-postforge plan § Connect an Instagram account; AC-2.1 to AC-2.9). Both need
 * `account:manage` (M).
 *
 *   POST /v1/connections            { platform, brandId } | { platform, accountId }  201 { authorizeUrl, expiresAt }
 *                                   422 `platform_not_supported`, 503 `oauth_not_configured`, 422 `brand_not_found` / `brand_archived`,
 *                                   404 `account_not_found`
 *   POST /v1/connections/complete   { state, code } | { state, error, errorReason? }
 *                                   200 { outcome, account, brandKept }; 409 `oauth_state_invalid`, 422 `connect_cancelled`,
 *                                   `instagram_refused`, `scope_missing`, `brand_archived`, 409 `account_mismatch` { expectedUsername },
 *                                   502 `instagram_exchange_failed` / `instagram_token_upgrade_failed`, 503 `instagram_unavailable`
 *
 * No value of the return (`state`, `code`) is logged, stored or put in a URL here (AC-2.8): they are the body of one POST.
 */
import { sendJson } from './api'
import type { ConnectionCompleted } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Instagram's authorization page, with a query: the only address the browser is ever sent to (design F3). */
const AUTHORIZE_PREFIX = 'https://www.instagram.com/oauth/authorize?'

/**
 * True only for `https://www.instagram.com/oauth/authorize?…`. The prefix test alone already fixes scheme, host and path (userinfo
 * would sit before the host); the parse is a second look at the same fact, so a string a parser reads differently is refused.
 */
export function isInstagramAuthorizeUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(AUTHORIZE_PREFIX)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.host === 'www.instagram.com' && url.pathname === '/oauth/authorize'
  } catch {
    return false
  }
}

export type ConnectTarget = { brandId: string } | { accountId: string }

/** Starts a connect (a brand) or a reconnect (an account). `authorizeUrl` is NOT yet vetted: use `isInstagramAuthorizeUrl`. */
export async function startConnection(target: ConnectTarget): Promise<{ authorizeUrl: unknown; expiresAt: unknown }> {
  const body = await sendJson<unknown>('/v1/connections', 'POST', { platform: 'instagram', ...target })
  const record = isRecord(body) ? body : {}
  return { authorizeUrl: record.authorizeUrl, expiresAt: record.expiresAt }
}

export type CompleteRequest = { state: string; code: string } | { state: string; error: string; errorReason?: string }

export async function completeConnection(request: CompleteRequest): Promise<ConnectionCompleted> {
  const body = await sendJson<unknown>('/v1/connections/complete', 'POST', request)
  if (
    !isRecord(body) ||
    (body.outcome !== 'connected' && body.outcome !== 'reconnected') ||
    !isRecord(body.account) ||
    typeof body.account.id !== 'string' ||
    typeof body.account.username !== 'string' ||
    !isRecord(body.account.brand) ||
    typeof body.account.brand.name !== 'string' ||
    typeof body.brandKept !== 'boolean'
  ) {
    throw new Error('unreadable_answer')
  }
  return body as unknown as ConnectionCompleted
}
