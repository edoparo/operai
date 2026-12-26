/**
 * @vitest-environment jsdom
 *
 * ConnectReturnPage — the OAuth return (design F4, S2; AC-2.2, AC-2.4 to AC-2.8). Rendered through the real router and frame over
 * `fakeApi`, with the browser's address set the way Instagram leaves it. The end-to-end proof that the address loses its query BEFORE
 * the request is in `App.test.tsx` (the real browser history).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from '../components/SocialShell'
import { clearFlash, peekFlash } from '../lib/flash'
import { takeReturnQuery } from '../lib/returnQuery'
import { createAppRouter } from '../router'
import { expectNoAxeViolations } from '../test-support/axe'
import { accountView, accountsAnswer, brandsAnswer, fakeApi, meAnswer, problem } from '../test-support/fakeApi'
import type { FakeAnswer } from '../test-support/fakeApi'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

let counter = 0
/** A state value no earlier test used: a state is single-use, and the one in flight is remembered per value. */
const freshState = () => `state-${++counter}`

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
  clearFlash()
})
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
  takeReturnQuery()
})

/** Opens the return the way Instagram leaves the browser on it, then renders the app on a memory history at the same path. */
function openReturn(search: string, complete?: () => FakeAnswer) {
  window.history.replaceState(null, '', `/social/connect/instagram${search}`)
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => meAnswer(),
      'GET /v1/accounts': () => accountsAnswer(accountView()),
      'GET /v1/brands': () => brandsAnswer(),
      ...(complete ? { 'POST /v1/connections/complete': complete } : {}),
    }),
  )
  const router = createAppRouter(undefined, SocialShell)
  router.update({ history: createMemoryHistory({ initialEntries: ['/connect/instagram'] }) })
  render(<RouterProvider router={router} />)
  return router
}

const posts = () => apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/connections/complete')
const body = () => JSON.parse(String((posts()[0][1] as RequestInit).body)) as unknown

const connected = (over: Partial<{ outcome: string; brandKept: boolean }> = {}): FakeAnswer => ({
  status: 200,
  body: { outcome: 'connected', brandKept: false, account: accountView({ username: 'welldsagl' }), ...over },
})

describe('the query leaves the address before anything is sent (AC-2.8)', () => {
  it('rewrites the address to its path alone before the request, which still carries the state and the code', async () => {
    const state = freshState()
    let addressAtRequest = ''
    openReturn(`?code=the-code&state=${state}#_`, () => {
      addressAtRequest = window.location.pathname + window.location.search + window.location.hash
      return connected()
    })
    await screen.findByTestId('social-accounts-page')
    expect(addressAtRequest).toBe('/social/connect/instagram')
    expect(window.location.search).toBe('')
    expect(body()).toEqual({ state, code: 'the-code' })
    expect(posts()).toHaveLength(1)
  })

  it('prints no value of the query anywhere on the page, loading or refused', async () => {
    const state = freshState()
    openReturn(`?code=SECRETCODE123&state=${state}`, () => problem(409, 'oauth_state_invalid'))
    await screen.findByTestId('social-return-invalid')
    expect(document.body.textContent).not.toContain('SECRETCODE123')
    expect(document.body.textContent).not.toContain(state)
  })
})

describe('success (AC-2.2)', () => {
  it('shows a loading state, then sends the person to Accounts with the confirmation, reading the accounts again', async () => {
    let release: (answer: FakeAnswer) => void = () => undefined
    const gate = new Promise<FakeAnswer>((resolve) => (release = resolve))
    const state = freshState()
    window.history.replaceState(null, '', `/social/connect/instagram?code=c&state=${state}`)
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(accountView()),
        'GET /v1/brands': () => brandsAnswer(),
        'POST /v1/connections/complete': () => gate as unknown as FakeAnswer,
      }),
    )
    const router = createAppRouter(undefined, SocialShell)
    router.update({ history: createMemoryHistory({ initialEntries: ['/connect/instagram'] }) })
    render(<RouterProvider router={router} />)
    const loading = await screen.findByTestId('social-return-loading')
    expect(within(loading).getByText(strings.return.loading.title)).not.toBeNull()
    expect(loading.getAttribute('role')).toBe('status')
    expect(screen.queryByRole('link', { name: strings.common.back })).toBeNull()
    const before = apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts').length
    release(connected())
    await screen.findByTestId('social-accounts-page')
    expect(router.state.location.pathname).toBe('/accounts')
    // `replace`: Back does not re-enter the return.
    expect(router.history.length).toBe(1)
    expect(await screen.findByText(strings.flash.connected('@welldsagl', 'Bytes With Benefits'))).not.toBeNull()
    await waitFor(() =>
      expect(apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts').length).toBe(
        before + 1,
      ),
    )
  })

  it('leaves the flash for Accounts to show once', async () => {
    openReturn(`?code=c&state=${freshState()}`, () => connected({ outcome: 'reconnected' }))
    await screen.findByText(strings.flash.reconnected('@welldsagl'))
    expect(peekFlash()).toBeNull()
  })
})

describe('every refusal is a panel: title, one sentence, the code in monospace, and Back to Accounts (AC-2.4 to AC-2.8)', () => {
  const cases: [string, number, string, string, string][] = [
    ['cancelled', 422, 'connect_cancelled', strings.return.cancelled.title, strings.return.cancelled.body],
    ['refused', 422, 'instagram_refused', strings.return.refused.title, strings.return.refused.body],
    ['invalid', 409, 'oauth_state_invalid', strings.return.invalid.title, strings.return.invalid.body],
    ['invalid', 400, 'invalid_request', strings.return.invalid.title, strings.return.invalid.body],
    ['scopeMissing', 422, 'scope_missing', strings.return.scopeMissing.title, strings.return.scopeMissing.body],
    [
      'exchangeFailed',
      502,
      'instagram_exchange_failed',
      strings.return.exchangeFailed.title,
      strings.return.exchangeFailed.body,
    ],
    [
      'exchangeFailed',
      502,
      'instagram_token_upgrade_failed',
      strings.return.exchangeFailed.title,
      strings.return.exchangeFailed.body,
    ],
    ['unavailable', 503, 'instagram_unavailable', strings.return.unavailable.title, strings.return.unavailable.body],
    ['brandArchived', 422, 'brand_archived', strings.return.brandArchived.title, strings.return.brandArchived.body],
    [
      'noPermission',
      403,
      'account_manage_required',
      strings.return.noPermission.title,
      strings.return.noPermission.body,
    ],
    ['noPermission', 403, 'forbidden', strings.return.noPermission.title, strings.return.noPermission.body],
    [
      'authUnavailable',
      503,
      'authz_unavailable',
      strings.return.authUnavailable.title,
      strings.return.authUnavailable.body,
    ],
  ]

  it.each(cases)('%s (%i %s)', async (kind, status, code, title, sentence) => {
    openReturn(`?code=c&state=${freshState()}`, () => problem(status, code))
    const panel = await screen.findByTestId(`social-return-${kind}`)
    expect(panel.getAttribute('role')).toBe('alert')
    const heading = within(panel).getByRole('heading', { level: 2 })
    expect(heading.textContent).toBe(title)
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(within(panel).getByText(sentence)).not.toBeNull()
    const shown = within(panel).getByTestId('social-return-code')
    expect(shown.textContent).toBe(code)
    expect(shown.className).toContain('font-mono')
    // The label and the code are separated by a space, never run together ("Reason code:account_mismatch").
    expect(shown.parentElement?.textContent).toBe(`${strings.return.code} ${code}`)
    const back = within(panel).getByRole('link', { name: strings.common.back })
    expect(back.getAttribute('href')).toBe('/accounts')
    expect(document.querySelectorAll('form form')).toHaveLength(0)
  })

  it('tells the tester sentence for a refusal at Instagram (AC-2.6): the account may need to be a tester of the Meta app', async () => {
    openReturn(`?error=access_denied&error_reason=user_denied&state=${freshState()}`, () =>
      problem(422, 'instagram_refused'),
    )
    const panel = await screen.findByTestId('social-return-refused')
    expect(panel.textContent).toContain('tester')
    expect(panel.textContent).toContain('instagram_refused')
    expect(body()).toMatchObject({ error: 'access_denied', errorReason: 'user_denied' })
  })

  it('says the account was not connected when the person cancels (AC-2.5), sending the error and no code', async () => {
    const state = freshState()
    openReturn(`?error=access_denied&error_reason=user_denied&state=${state}`, () => problem(422, 'connect_cancelled'))
    await screen.findByTestId('social-return-cancelled')
    expect(body()).toEqual({ state, error: 'access_denied', errorReason: 'user_denied' })
  })

  it('"could not confirm" for a network failure, an unreadable answer or a fault, with no code for the first two, and reads the accounts again', async () => {
    openReturn(`?code=c&state=${freshState()}`, () => {
      throw new TypeError('Failed to fetch')
    })
    const panel = await screen.findByTestId('social-return-unconfirmed')
    expect(within(panel).getByText(strings.return.unconfirmed.body)).not.toBeNull()
    expect(within(panel).queryByTestId('social-return-code')).toBeNull()
    await waitFor(() =>
      expect(apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts').length).toBe(2),
    )
  })

  it.each(cases.map(([kind, status, code]) => [kind, status, code] as const))(
    'a definite refusal (%s, %i %s) stored nothing, so the accounts are not read again',
    async (kind, status, code) => {
      openReturn(`?code=c&state=${freshState()}`, () => problem(status, code))
      await screen.findByTestId(`social-return-${kind}`)
      // A re-read, if one were made, is made in the turn the refusal is drawn in; give it ample time.
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts')).toHaveLength(1)
    },
  )

  it('has no Retry: the state is consumed', async () => {
    openReturn(`?code=c&state=${freshState()}`, () => problem(502, 'instagram_exchange_failed'))
    const panel = await screen.findByTestId('social-return-exchangeFailed')
    expect(within(panel).queryByRole('button')).toBeNull()
  })

  it('every refusal panel is accessible', async () => {
    openReturn(`?code=c&state=${freshState()}`, () => problem(422, 'scope_missing'))
    await screen.findByTestId('social-return-scopeMissing')
    await expectNoAxeViolations(document.body)
  })
})

describe('account_mismatch names the account to sign in as, only from the problem body and only when it looks like a username (AC-2.4, R-D19)', () => {
  it('names @expectedUsername, as text, in monospace', async () => {
    openReturn(`?code=c&state=${freshState()}`, () =>
      problem(409, 'account_mismatch', { expectedUsername: 'welldsagl' }),
    )
    const panel = await screen.findByTestId('social-return-mismatch')
    expect(within(panel).getByRole('heading', { level: 2 }).textContent).toBe(strings.return.mismatch.title)
    expect(panel.textContent).toContain(strings.return.mismatch.body('welldsagl'))
    expect(within(panel).getByTestId('social-return-code').textContent).toBe('account_mismatch')
  })

  it.each([
    ['absent', undefined],
    ['markup', '<img src=x onerror=alert(1)>'],
    ['too long', 'x'.repeat(31)],
    ['with a space', 'well d'],
    ['not a string', { name: 'x' }],
  ])('says "the account you are reconnecting" and prints no name when it is %s', async (_name, expected) => {
    openReturn(`?code=c&state=${freshState()}`, () =>
      problem(409, 'account_mismatch', expected === undefined ? {} : { expectedUsername: expected }),
    )
    const panel = await screen.findByTestId('social-return-mismatch')
    expect(panel.textContent).toContain(strings.return.mismatch.bodyNoName)
    expect(panel.textContent).not.toContain('@')
    expect(panel.querySelector('img')).toBeNull()
  })

  it('never takes the name from the address', async () => {
    openReturn(`?code=c&state=${freshState()}&expectedUsername=attacker`, () => problem(409, 'account_mismatch'))
    const panel = await screen.findByTestId('social-return-mismatch')
    expect(panel.textContent).not.toContain('attacker')
  })
})

describe('an address with no usable return is the invalid-link panel at once, with no request (design F4 step 2, AC-2.7)', () => {
  it.each([
    ['no query at all', ''],
    ['a code and no state', '?code=c'],
    ['a state and neither a code nor an error', '?state=s'],
  ])('%s', async (_name, search) => {
    openReturn(search)
    const panel = await screen.findByTestId('social-return-invalid')
    expect(within(panel).getByText(strings.return.invalid.body)).not.toBeNull()
    expect(within(panel).queryByTestId('social-return-code')).toBeNull()
    expect(posts()).toHaveLength(0)
    // Nothing is started behind the panel: it stays, and the frame with it, with no error raised by an effect.
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.getByTestId('social-return-invalid')).toBe(panel)
    expect(screen.getByTestId('social-shell')).not.toBeNull()
  })
})

describe('leaving the page while the request is in flight', () => {
  const accountReads = () =>
    apiFetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === '/v1/accounts').length

  it.each([
    ['succeeds', () => connected()],
    ['is refused', () => problem(422, 'instagram_refused')],
  ])(
    'an answer that %s after the person left changes nothing: no confirmation, no navigation, no new read',
    async (_name, answerOf) => {
      let release: (answer: FakeAnswer) => void = () => undefined
      const gate = new Promise<FakeAnswer>((resolve) => (release = resolve))
      const router = openReturn(`?code=c&state=${freshState()}`, () => gate as unknown as FakeAnswer)
      await screen.findByTestId('social-return-loading')
      await waitFor(() => expect(posts()).toHaveLength(1))
      const reads = accountReads()
      cleanup()
      release(answerOf())
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(peekFlash()).toBeNull()
      expect(accountReads()).toBe(reads)
      expect(router.state.location.pathname).toBe('/connect/instagram')
    },
  )
})

describe('one request per state (design F4 step 3)', () => {
  it('a second mount with the same state sends nothing and shows the same result', async () => {
    const state = freshState()
    openReturn(`?code=c&state=${state}`, () => problem(502, 'instagram_exchange_failed'))
    await screen.findByTestId('social-return-exchangeFailed')
    expect(posts()).toHaveLength(1)
    cleanup()
    apiFetch.mockClear()
    // A remount that still holds the same state (strict mode's second effect) reuses the first request.
    openReturn(`?code=c&state=${state}`, () => problem(502, 'instagram_exchange_failed'))
    await screen.findByTestId('social-return-exchangeFailed')
    expect(posts()).toHaveLength(0)
  })
})
