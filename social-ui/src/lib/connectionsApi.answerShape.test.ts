/**
 * completeConnection's reading of the answer (specs/20261222-postforge QE pass at a0ae8038; AC-2.2, AC-2.3, AC-2.8): the page shows
 * a confirmation only from an answer that says what it must (outcome, account id, username, brand name, brandKept); anything else is
 * "unreadable", never a half-drawn success.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import { completeConnection } from './connectionsApi'
import { accountView, fakeApi } from '../test-support/fakeApi'

beforeEach(() => {
  apiFetch.mockReset()
})

const good = () => ({ outcome: 'connected', account: { ...accountView() }, brandKept: false })
const answering = (body: unknown) =>
  apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections/complete': () => ({ status: 200, body }) }))
const request = { state: 's'.repeat(43), code: 'c' }

describe('completeConnection reads only a complete answer', () => {
  it('returns a connected and a reconnected answer as it is', async () => {
    answering(good())
    expect(await completeConnection(request)).toMatchObject({ outcome: 'connected', brandKept: false })
    answering({ ...good(), outcome: 'reconnected', brandKept: true })
    expect(await completeConnection(request)).toMatchObject({ outcome: 'reconnected', brandKept: true })
  })

  const broken: Array<[string, () => unknown]> = [
    ['not an object', () => 'ok'],
    ['an array', () => []],
    ['null', () => null],
    ['an unknown outcome', () => ({ ...good(), outcome: 'created' })],
    ['no outcome', () => ({ account: good().account, brandKept: true })],
    ['no account', () => ({ outcome: 'connected', brandKept: true })],
    ['an account that is an array', () => ({ ...good(), account: [] })],
    ['an account without an id', () => ({ ...good(), account: { ...good().account, id: 7 } })],
    ['an account without a username', () => ({ ...good(), account: { ...good().account, username: undefined } })],
    ['an account without a brand', () => ({ ...good(), account: { ...good().account, brand: null } })],
    ['a brand that is an array', () => ({ ...good(), account: { ...good().account, brand: [] } })],
    ['a brand without a name', () => ({ ...good(), account: { ...good().account, brand: { id: 'b' } } })],
    ['no brandKept', () => ({ outcome: 'connected', account: good().account })],
    ['a brandKept that is not a boolean', () => ({ ...good(), brandKept: 'yes' })],
  ]
  it.each(broken)('refuses %s as an unreadable answer', async (_name, body) => {
    answering(body())
    await expect(completeConnection(request)).rejects.toThrow('unreadable_answer')
  })
})
