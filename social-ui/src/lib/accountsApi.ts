/**
 * accountsApi — `GET /v1/accounts`, read once by the frame and shared with both pages (design F1; plan § API contracts).
 *
 *   200 { accounts: AccountView[] }   every account of every brand (AC-8.11), in the server's order: brand name, username, id
 *
 * The order is the server's and is never re-sorted in the browser (design F7: the default account and the order of the
 * attention banners follow it). The answer is read defensively: a list this build cannot read is no account, and an item without
 * a string `id` and `username` is dropped (no page can open it).
 */
import { getJson, sendJson } from './api'
import { ifMatch } from './ifMatch'
import type { AccountView } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function readAccounts(body: unknown): AccountView[] {
  const list = isRecord(body) && Array.isArray(body.accounts) ? body.accounts : []
  return list.filter(
    (item): item is AccountView => isRecord(item) && typeof item.id === 'string' && typeof item.username === 'string',
  )
}

export const getAccounts = async (init?: RequestInit): Promise<AccountView[]> =>
  readAccounts(await getJson<unknown>('/v1/accounts', init))

/** `PATCH /v1/accounts/{id}` `{ brandId }` with `If-Match` (AC-1.5, M): everything stored for the account follows the new brand. */
export const changeAccountBrand = (id: string, version: number, brandId: string): Promise<AccountView> =>
  sendJson<AccountView>(
    `/v1/accounts/${encodeURIComponent(id)}`,
    'PATCH',
    { brandId },
    {
      headers: { 'If-Match': ifMatch(version) },
    },
  )

/** `POST /v1/accounts/{id}/disconnect` with `If-Match` (AC-2.15, M): erases the stored credential, keeps the history. */
export const disconnectAccount = (id: string, version: number): Promise<AccountView> =>
  sendJson<AccountView>(`/v1/accounts/${encodeURIComponent(id)}/disconnect`, 'POST', undefined, {
    headers: { 'If-Match': ifMatch(version) },
  })
