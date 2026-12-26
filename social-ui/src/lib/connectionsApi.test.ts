import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { completeConnection, isInstagramAuthorizeUrl, startConnection } from './connectionsApi'
import { accountView, fakeApi, problem } from '../test-support/fakeApi'

beforeEach(() => {
  apiFetch.mockReset()
})

const AUTHORIZE = 'https://www.instagram.com/oauth/authorize?client_id=1&state=s'

describe('isInstagramAuthorizeUrl (AC-2.1: the only place the browser is ever sent)', () => {
  it('accepts Instagram’s authorization page', () => {
    expect(isInstagramAuthorizeUrl(AUTHORIZE)).toBe(true)
  })

  it.each([
    ['another host', 'https://evil.example/oauth/authorize?x=1'],
    ['a look-alike host', 'https://www.instagram.com.evil.example/oauth/authorize?x=1'],
    ['userinfo naming Instagram', 'https://www.instagram.com@evil.example/oauth/authorize?x=1'],
    ['plain http', 'http://www.instagram.com/oauth/authorize?x=1'],
    ['another path', 'https://www.instagram.com/accounts/login?x=1'],
    ['a script URL', 'javascript:alert(1)'],
    ['no query', 'https://www.instagram.com/oauth/authorize'],
    ['not a string', 42],
    ['nothing', undefined],
  ])('refuses %s', (_name, url) => {
    expect(isInstagramAuthorizeUrl(url)).toBe(false)
  })
})

describe('startConnection', () => {
  it('connects a brand: platform and brandId only', async () => {
    apiFetch.mockImplementation(
      fakeApi({ 'POST /v1/connections': () => ({ status: 201, body: { authorizeUrl: AUTHORIZE, expiresAt: 'x' } }) }),
    )
    const answer = await startConnection({ brandId: 'b1' })
    expect(answer.authorizeUrl).toBe(AUTHORIZE)
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ platform: 'instagram', brandId: 'b1' })
  })

  it('reconnects an account: platform and accountId only', async () => {
    apiFetch.mockImplementation(
      fakeApi({ 'POST /v1/connections': () => ({ status: 201, body: { authorizeUrl: AUTHORIZE, expiresAt: 'x' } }) }),
    )
    await startConnection({ accountId: 'a1' })
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ platform: 'instagram', accountId: 'a1' })
  })

  it('throws the Problem (503 oauth_not_configured, AC-2.9)', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => problem(503, 'oauth_not_configured') }))
    await expect(startConnection({ brandId: 'b1' })).rejects.toMatchObject({
      status: 503,
      code: 'oauth_not_configured',
    })
  })

  it('treats an answer without a URL as no URL, never as one to follow', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections': () => ({ status: 201, body: { nope: 1 } }) }))
    const answer = await startConnection({ brandId: 'b1' })
    expect(isInstagramAuthorizeUrl(answer.authorizeUrl)).toBe(false)
  })
})

describe('completeConnection', () => {
  it('posts the state and the code', async () => {
    const account = accountView()
    apiFetch.mockImplementation(
      fakeApi({
        'POST /v1/connections/complete': () => ({
          status: 200,
          body: { outcome: 'connected', account, brandKept: false },
        }),
      }),
    )
    const done = await completeConnection({ state: 's', code: 'c' })
    expect(done).toEqual({ outcome: 'connected', account, brandKept: false })
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ state: 's', code: 'c' })
  })

  it('posts the state and the error, with the reason', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections/complete': () => problem(422, 'connect_cancelled') }))
    await expect(
      completeConnection({ state: 's', error: 'access_denied', errorReason: 'user_denied' }),
    ).rejects.toMatchObject({ code: 'connect_cancelled' })
    const [, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ state: 's', error: 'access_denied', errorReason: 'user_denied' })
  })

  it('refuses an answer it cannot read, so the page says it could not confirm', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections/complete': () => ({ status: 200, body: { x: 1 } }) }))
    await expect(completeConnection({ state: 's', code: 'c' })).rejects.toThrow()
  })
})
