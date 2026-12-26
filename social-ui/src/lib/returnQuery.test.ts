/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

import {
  clearReturnQuery,
  completeOnce,
  parseReturnQuery,
  refusalOf,
  stashReturnQuery,
  takeReturnQuery,
} from './returnQuery'
import { ApiError } from './api'
import { accountView, fakeApi, problem } from '../test-support/fakeApi'

beforeEach(() => {
  apiFetch.mockReset()
})
afterEach(() => {
  window.history.replaceState(null, '', '/')
  takeReturnQuery()
})

describe('parseReturnQuery (design F4 step 1 and 2)', () => {
  it('reads state and code', () => {
    expect(parseReturnQuery('?code=abc&state=st')).toEqual({ state: 'st', code: 'abc' })
  })

  it('reads state, error and error_reason (Instagram’s names), and never a code beside an error', () => {
    expect(parseReturnQuery('?error=access_denied&error_reason=user_denied&state=st&code=zz')).toEqual({
      state: 'st',
      error: 'access_denied',
      errorReason: 'user_denied',
    })
    expect(parseReturnQuery('?error=access_denied&state=st')).toEqual({ state: 'st', error: 'access_denied' })
  })

  it('ignores an empty error and an empty error_reason: the code, or the error alone, is what is read', () => {
    expect(parseReturnQuery('?state=st&error=&code=abc')).toStrictEqual({ state: 'st', code: 'abc' })
    expect(parseReturnQuery('?state=st&error=access_denied&error_reason=')).toStrictEqual({
      state: 'st',
      error: 'access_denied',
    })
    expect(parseReturnQuery('?state=st&error=')).toBeNull()
  })

  it.each([
    ['nothing', ''],
    ['no state', '?code=abc'],
    ['an empty state', '?code=abc&state='],
    ['neither a code nor an error', '?state=st'],
    ['an empty code and no error', '?state=st&code='],
  ])('is no request for %s: the invalid-link panel, with no call', (_name, search) => {
    expect(parseReturnQuery(search)).toBeNull()
  })
})

describe('the query is taken once and removed from the address (AC-2.8)', () => {
  it('recognises the return path through any number of trailing slashes and in any case, and no other path', () => {
    for (const pathname of [
      '/social/connect/instagram//',
      '/social/connect/instagram///',
      '/Social/Connect/Instagram/',
    ]) {
      stashReturnQuery({ pathname, search: '?code=c&state=s' })
      expect([pathname, takeReturnQuery()]).toEqual([pathname, '?code=c&state=s'])
    }
    for (const pathname of ['/social/connect/instagram/x', '/social/connect', '/x/social/connect/instagram']) {
      stashReturnQuery({ pathname, search: '?code=c&state=s' })
      expect([pathname, takeReturnQuery()]).toEqual([pathname, ''])
    }
  })

  it('stashes the query only for the return path, and a taken query is gone', () => {
    stashReturnQuery({ pathname: '/social/connect/instagram', search: '?code=c&state=s' })
    expect(takeReturnQuery()).toBe('?code=c&state=s')
    expect(takeReturnQuery()).toBe('')
    stashReturnQuery({ pathname: '/social/accounts', search: '?x=1' })
    expect(takeReturnQuery()).toBe('')
  })

  it('falls back to the address itself when nothing was stashed', () => {
    window.history.replaceState(null, '', '/social/connect/instagram?code=c&state=s')
    expect(takeReturnQuery()).toBe('?code=c&state=s')
  })

  it('clearReturnQuery rewrites the address without the query or the fragment, keeping the history state', () => {
    window.history.replaceState({ keep: 1 }, '', '/social/connect/instagram?code=c&state=s#_')
    const replace = vi.spyOn(window.history, 'replaceState')
    clearReturnQuery()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/social/connect/instagram')
    expect(window.history.state).toEqual({ keep: 1 })
    replace.mockRestore()
  })
})

describe('refusalOf (design F4 table)', () => {
  const problemError = (code: string | undefined, extras: Record<string, unknown> = {}) =>
    new ApiError({ status: 422, title: 't', code, extras })

  it.each([
    ['connect_cancelled', 'cancelled'],
    ['instagram_refused', 'refused'],
    ['oauth_state_invalid', 'invalid'],
    ['invalid_request', 'invalid'],
    ['account_mismatch', 'mismatch'],
    ['scope_missing', 'scopeMissing'],
    ['instagram_exchange_failed', 'exchangeFailed'],
    ['instagram_token_upgrade_failed', 'exchangeFailed'],
    ['instagram_unavailable', 'unavailable'],
    ['brand_archived', 'brandArchived'],
    ['account_manage_required', 'noPermission'],
    ['forbidden', 'noPermission'],
    ['authz_unavailable', 'authUnavailable'],
  ])('%s is the %s panel and shows its code', (code, kind) => {
    expect(refusalOf(problemError(code))).toMatchObject({ kind, code })
  })

  it.each([
    ['a network failure', new TypeError('Failed to fetch')],
    ['an unreadable answer', new Error('unreadable_answer')],
    ['a Problem with no code', problemError(undefined)],
    ['a code this build does not know', problemError('teapot')],
    ['a fault', new ApiError({ status: 500, title: 't', code: 'internal_error' })],
  ])('is "could not confirm" for %s', (_name, error) => {
    expect(refusalOf(error).kind).toBe('unconfirmed')
  })

  it('is "could not confirm" for anything that is not an ApiError, null and undefined included, and carries no code key at all', () => {
    for (const error of [null, undefined, 'boom', 42, {}, { code: 'scope_missing' }]) {
      expect([error, refusalOf(error)]).toStrictEqual([error, { kind: 'unconfirmed' }])
    }
    expect(refusalOf(problemError(undefined))).toStrictEqual({ kind: 'unconfirmed' })
  })

  it('prints a code only when the whole of it looks like one of ours: lower-case words joined by underscores, at most 64 characters', () => {
    for (const code of [
      'ok_code!',
      '!ok_code',
      'ok code',
      'ok-code',
      'Ok_code',
      '_ok',
      '1ok',
      'a'.repeat(65),
      'ok_code\n<b>',
    ]) {
      expect([code, refusalOf(problemError(code)).code]).toEqual([code, undefined])
    }
    for (const code of ['teapot', 'scope_missing', 'a', 'a'.repeat(64)]) {
      expect([code, refusalOf(problemError(code)).code]).toEqual([code, code])
    }
  })

  it('shows no code for a failure that has none, and never a code that does not look like one', () => {
    expect(refusalOf(new TypeError('x')).code).toBeUndefined()
    expect(refusalOf(problemError('<img src=x>')).code).toBeUndefined()
  })

  describe('account_mismatch names the account to sign in as, only when it looks like an Instagram username (R-D19)', () => {
    it.each(['welldsagl', 'a.b_c', 'A', 'x'.repeat(30)])('keeps %s', (name) => {
      expect(refusalOf(problemError('account_mismatch', { expectedUsername: name })).expectedUsername).toBe(name)
    })

    it.each([
      ['empty', ''],
      ['31 characters', 'x'.repeat(31)],
      ['a space', 'well d'],
      ['markup', '<b>x</b>'],
      ['an at sign', '@welldsagl'],
      ['a number', 42],
      ['absent', undefined],
    ])('drops %s', (_name, name) => {
      const extras = name === undefined ? {} : { expectedUsername: name }
      expect(refusalOf(problemError('account_mismatch', extras)).expectedUsername).toBeUndefined()
    })

    it('carries a name for no other code', () => {
      expect(
        refusalOf(problemError('scope_missing', { expectedUsername: 'welldsagl' })).expectedUsername,
      ).toBeUndefined()
    })
  })
})

describe('completeOnce (a state is single-use: one request per state value, design F4 step 3)', () => {
  it('sends one request for the same state however often it is asked, and answers each with the same result', async () => {
    const account = accountView()
    apiFetch.mockImplementation(
      fakeApi({
        'POST /v1/connections/complete': () => ({
          status: 200,
          body: { outcome: 'connected', account, brandKept: false },
        }),
      }),
    )
    const [a, b] = await Promise.all([
      completeOnce({ state: 'same', code: 'c' }),
      completeOnce({ state: 'same', code: 'c' }),
    ])
    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(a).toEqual({ ok: true, completed: { outcome: 'connected', account, brandKept: false } })
    expect(b).toBe(a)
    await completeOnce({ state: 'same', code: 'c' })
    expect(apiFetch).toHaveBeenCalledTimes(1)
  })

  it('sends a new request for a new state', async () => {
    apiFetch.mockImplementation(fakeApi({ 'POST /v1/connections/complete': () => problem(409, 'oauth_state_invalid') }))
    await completeOnce({ state: 'one', code: 'c' })
    await completeOnce({ state: 'two', code: 'c' })
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })

  it('turns a refusal into a value, never a rejection', async () => {
    apiFetch.mockImplementation(
      fakeApi({
        'POST /v1/connections/complete': () => problem(409, 'account_mismatch', { expectedUsername: 'welldsagl' }),
      }),
    )
    const result = await completeOnce({ state: 'mismatch', code: 'c' })
    expect(result).toEqual({
      ok: false,
      refusal: { kind: 'mismatch', code: 'account_mismatch', expectedUsername: 'welldsagl' },
    })
  })
})
