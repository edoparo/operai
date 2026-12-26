import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { changeAccountBrand, disconnectAccount, getAccounts, readAccounts } from './accountsApi'
import { accountView } from '../test-support/fakeApi'

beforeEach(() => apiFetch.mockReset())

describe('readAccounts', () => {
  it('keeps the server order and drops what is not an account with a string id and username', () => {
    const a = accountView({ id: 'a1', username: 'welldsagl' })
    const b = accountView({ id: 'a2', username: 'other' })
    expect(
      readAccounts({ accounts: [a, null, 'x', { id: 7 }, { id: 'a3' }, { id: 7, username: 'numeric-id' }, b] }),
    ).toEqual([a, b])
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['no list', {}],
    ['a non-list', { accounts: 'none' }],
  ])('reads %s as no accounts', (_name, body) => {
    expect(readAccounts(body)).toEqual([])
  })
})

describe('getAccounts', () => {
  it('calls GET /v1/accounts', async () => {
    const a = accountView()
    apiFetch.mockResolvedValue(new Response(JSON.stringify({ accounts: [a] }), { status: 200 }))
    await expect(getAccounts()).resolves.toEqual([a])
    expect(apiFetch).toHaveBeenCalledWith('http://social-api.test/v1/accounts', undefined)
  })
})

describe('writes (M)', () => {
  it('changes the brand with If-Match of the account version, and the brand id only', async () => {
    apiFetch.mockResolvedValue(new Response(JSON.stringify(accountView()), { status: 200 }))
    await changeAccountBrand('a 1', 7, 'b2')
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://social-api.test/v1/accounts/a%201')
    expect(init.method).toBe('PATCH')
    expect((init.headers as Record<string, string>)['If-Match']).toBe('"7"')
    expect(JSON.parse(String(init.body))).toEqual({ brandId: 'b2' })
  })

  it('disconnects with If-Match and no body', async () => {
    apiFetch.mockResolvedValue(new Response(JSON.stringify(accountView()), { status: 200 }))
    await disconnectAccount('a1', 3)
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://social-api.test/v1/accounts/a1/disconnect')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['If-Match']).toBe('"3"')
    expect(init.body).toBeUndefined()
  })
})
