/**
 * returnQuery — what the OAuth return page does with the address it was opened on (specs/20261222-postforge design F4, plan § Connect
 * an Instagram account; AC-2.2, AC-2.4 to AC-2.8, ADR 20261222-a-third-party-account-is-connected-…).
 *
 * Instagram redirects the browser to `/social/connect/instagram?code=…&state=…` (or `?error=…&error_reason=…&state=…`). The `code` and
 * the `state` are single-use secrets of one person's flow: this module reads them ONCE, removes them from the address BEFORE the
 * request is made (so the back button, a reload, the history and a copied link never hold them), sends them in the body of ONE POST
 * and never prints, logs or stores them (AC-2.8). The only copy that outlives a render is the one in-flight request below.
 *
 *   stashReturnQuery()  App.tsx, before the router is created: TanStack Router rebuilds the address with the route's validated
 *                       search (`{}`) as soon as it mounts, which would strip the query before the page could read it.
 *   takeReturnQuery()   the page, once: the stash, else the address itself (standalone, tests); nothing is left behind.
 *   clearReturnQuery()  `history.replaceState` to the path alone, keeping the history state the router put there.
 *   completeOnce()      the request, one per state value: React StrictMode's second effect and a remount get the SAME answer, because
 *                       a second request with a used state would report a failure for a connection that succeeded.
 */
import { ApiError } from './api'
import { completeConnection } from './connectionsApi'
import type { CompleteRequest } from './connectionsApi'
import type { ConnectionCompleted } from './types'

export const RETURN_PATH = '/social/connect/instagram'

let stashed: string | null = null

/** Remembers the address's query when it is the OAuth return, and forgets any earlier one when it is not. */
export function stashReturnQuery(location: { pathname: string; search: string } = window.location): void {
  stashed = location.pathname.replace(/\/+$/, '').toLowerCase() === RETURN_PATH ? location.search : null
}

/** The query of the return, once: later calls (and a remount) read an address that no longer holds it. */
export function takeReturnQuery(): string {
  const search = stashed ?? window.location.search
  stashed = null
  return search
}

/** Rewrites the address to its path alone: no query, no fragment (the code arrives with a `#_` suffix). */
export function clearReturnQuery(): void {
  window.history.replaceState(window.history.state, '', window.location.pathname)
}

/** The request a return asks for, or null: no state, or neither a code nor an error, is the invalid-link panel with no call. */
export function parseReturnQuery(search: string): CompleteRequest | null {
  const params = new URLSearchParams(search)
  const state = params.get('state')
  if (state === null || state === '') return null
  const error = params.get('error')
  if (error !== null && error !== '') {
    const errorReason = params.get('error_reason')
    return errorReason !== null && errorReason !== '' ? { state, error, errorReason } : { state, error }
  }
  const code = params.get('code')
  return code !== null && code !== '' ? { state, code } : null
}

export type RefusalKind =
  | 'cancelled'
  | 'refused'
  | 'invalid'
  | 'mismatch'
  | 'scopeMissing'
  | 'exchangeFailed'
  | 'unavailable'
  | 'brandArchived'
  | 'noPermission'
  | 'authUnavailable'
  | 'unconfirmed'

export interface Refusal {
  kind: RefusalKind
  /** The Problem code, shown in monospace as the reason code (AC-2.6, AC-2.8); absent for a failure that never got an answer. */
  code?: string
  /** `account_mismatch` only: the username of the account being reconnected, and only when it looks like one (R-D19). */
  expectedUsername?: string
}

const KIND_OF_CODE: Record<string, RefusalKind> = {
  connect_cancelled: 'cancelled',
  instagram_refused: 'refused',
  oauth_state_invalid: 'invalid',
  invalid_request: 'invalid',
  account_mismatch: 'mismatch',
  scope_missing: 'scopeMissing',
  instagram_exchange_failed: 'exchangeFailed',
  instagram_token_upgrade_failed: 'exchangeFailed',
  instagram_unavailable: 'unavailable',
  brand_archived: 'brandArchived',
  account_manage_required: 'noPermission',
  forbidden: 'noPermission',
  authz_unavailable: 'authUnavailable',
}

/** What an Instagram username can be (1 to 30 letters, digits, dots and underscores). Anything else is never printed. */
const USERNAME = /^[A-Za-z0-9._]{1,30}$/
/** A code is printed only when it looks like one of ours: lower-case words joined by underscores. */
const SAFE_CODE = /^[a-z][a-z0-9_]{0,63}$/

/** Maps what went wrong to the panel to show. An answer this build cannot place is "could not confirm", never a guess. */
export function refusalOf(error: unknown): Refusal {
  if (!(error instanceof ApiError)) return { kind: 'unconfirmed' }
  const code = error.code !== undefined && SAFE_CODE.test(error.code) ? error.code : undefined
  const kind =
    error.code !== undefined && Object.hasOwn(KIND_OF_CODE, error.code) ? KIND_OF_CODE[error.code] : 'unconfirmed'
  const refusal: Refusal = code === undefined ? { kind } : { kind, code }
  if (kind === 'mismatch') {
    const name = error.extras.expectedUsername
    if (typeof name === 'string' && USERNAME.test(name)) refusal.expectedUsername = name
  }
  return refusal
}

export type CompleteResult = { ok: true; completed: ConnectionCompleted } | { ok: false; refusal: Refusal }

let inFlight: { state: string; result: Promise<CompleteResult> } | null = null

/** The one request of a state value. A refusal is a value, so there is no rejection to leave unhandled. */
export function completeOnce(request: CompleteRequest): Promise<CompleteResult> {
  if (inFlight !== null && inFlight.state === request.state) return inFlight.result
  const result: Promise<CompleteResult> = completeConnection(request).then(
    (completed): CompleteResult => ({ ok: true, completed }),
    (error: unknown): CompleteResult => ({ ok: false, refusal: refusalOf(error) }),
  )
  inFlight = { state: request.state, result }
  return result
}
