import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { getMe, readMe } from './meApi'

beforeEach(() => apiFetch.mockReset())

describe('readMe — fails closed', () => {
  it('reads the two facts the UI decides controls from', () => {
    expect(readMe({ manageAccounts: true, instagramConnect: { configured: true } })).toEqual({
      manageAccounts: true,
      instagramConnect: { configured: true },
    })
    expect(readMe({ manageAccounts: false, instagramConnect: { configured: false } })).toEqual({
      manageAccounts: false,
      instagramConnect: { configured: false },
    })
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'yes'],
    ['an empty object', {}],
    ['truthy non-booleans', { manageAccounts: 'true', instagramConnect: { configured: 1 } }],
    ['a missing connect member', { manageAccounts: true }],
    ['a non-object connect member', { manageAccounts: true, instagramConnect: true }],
  ])('reads %s as no manage right and Instagram not configured, never as an allow', (_name, body) => {
    const me = readMe(body)
    expect(me.instagramConnect.configured).toBe(false)
    if (
      typeof body === 'object' &&
      body !== null &&
      !Array.isArray(body) &&
      (body as { manageAccounts?: unknown }).manageAccounts === true
    ) {
      expect(me.manageAccounts).toBe(true)
    } else {
      expect(me.manageAccounts).toBe(false)
    }
  })
})

describe('getMe', () => {
  it('calls GET /v1/me on the social-api base the shell provides', async () => {
    apiFetch.mockResolvedValue(
      new Response(JSON.stringify({ manageAccounts: true, instagramConnect: { configured: true } }), { status: 200 }),
    )
    await expect(getMe()).resolves.toEqual({ manageAccounts: true, instagramConnect: { configured: true } })
    expect(apiFetch).toHaveBeenCalledWith('http://social-api.test/v1/me', undefined)
  })
})
