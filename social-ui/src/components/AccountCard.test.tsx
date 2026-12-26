/**
 * @vitest-environment jsdom
 *
 * AccountCard (design S1; AC-2.10, AC-2.14, AC-2.15, AC-3.7, AC-1.5; specs/20261222-postforge, QE pass at a0ae8038, written after the
 * mutation run showed the card's token facts and controls were barely asserted). Each case fails when the line it is about is changed.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatDate, formatDateTime } from '@operai/ui'
import AccountCard from './AccountCard'
import { accountView } from '../test-support/fakeApi'
import { strings } from '../strings'
import type { AccountView } from '../lib/types'

afterEach(cleanup)

const handlers = () => ({ onReconnect: vi.fn(), onChangeBrand: vi.fn(), onDisconnect: vi.fn() })
const draw = (account: AccountView, over: { canManage?: boolean; configured?: boolean } = {}) => {
  const h = handlers()
  render(
    <AccountCard account={account} canManage={over.canManage ?? true} configured={over.configured ?? true} {...h} />,
  )
  return h
}
const withToken = (token: Partial<AccountView['token']>): AccountView => {
  const base = accountView()
  return { ...base, token: { ...base.token, ...token } }
}
const badge = () => screen.getByTestId('social-token-state-acc_1')

describe('the token badge: one meaning per state (design S1)', () => {
  it.each([
    ['connected', null, 'badge-success', strings.token.state.connected],
    ['expiring', null, 'badge-warning', strings.token.state.expiring],
    ['disconnected', 'token_invalid', 'badge-danger', strings.token.state.disconnected],
    ['disconnected', 'disconnected_by_user', 'badge-muted', strings.token.state.disconnected],
  ] as const)('%s / %s reads %s', (state, reason, tone, label) => {
    draw(withToken({ state, reason }))
    expect(badge().className).toContain(tone)
    expect(badge().textContent).toContain(label)
  })
})

describe('the facts of the token (AC-2.10)', () => {
  it('says why an account is disconnected, in words, and only then', () => {
    draw(withToken({ state: 'disconnected', reason: 'token_invalid' }))
    expect(screen.getByText(strings.token.reason.token_invalid)).not.toBeNull()
    cleanup()
    draw(withToken({ state: 'connected', reason: 'token_invalid' }))
    expect(screen.queryByText(strings.token.reason.token_invalid)).toBeNull()
  })

  it('shows the expiry date, the last refresh and the last error code with its sentence and time', () => {
    draw(
      withToken({
        expiresAt: '2027-02-20T10:00:00.000Z',
        lastRefreshedAt: '2026-12-22T13:05:00.000Z',
        lastErrorCode: 'refresh_failed',
        lastErrorAt: '2026-12-22T14:00:00.000Z',
      }),
    )
    const card = screen.getByTestId('social-account-acc_1')
    expect(within(card).getByText(formatDate('2027-02-20T10:00:00.000Z'))).not.toBeNull()
    expect(within(card).getByText(formatDateTime('2026-12-22T13:05:00.000Z'))).not.toBeNull()
    expect(within(card).getByText('refresh_failed')).not.toBeNull()
    expect(within(card).getByText(strings.runError.refresh_failed)).not.toBeNull()
    expect(within(card).getByText(formatDateTime('2026-12-22T14:00:00.000Z'))).not.toBeNull()
  })

  it('shows a dash for every fact it does not have, never a made-up value', () => {
    draw(withToken({ expiresAt: null, lastRefreshedAt: null, lastErrorCode: null, lastErrorAt: null }))
    expect(within(screen.getByTestId('social-account-acc_1')).getAllByText(strings.common.dash)).toHaveLength(3)
  })

  it('names the last run once there is one, and says "not synced yet" before', () => {
    draw(accountView({ lastRun: null }))
    expect(screen.getByText(strings.accounts.neverSynced)).not.toBeNull()
    cleanup()
    draw(
      accountView({
        lastRun: {
          id: 'r1',
          trigger: 'scheduled',
          startedAt: '2026-12-22T15:00:00.000Z',
          endedAt: '2026-12-22T15:02:00.000Z',
          outcome: 'ok',
          mediaSeen: 3,
          storiesSeen: 0,
          snapshotsWritten: 3,
          mediaSkipped: 0,
          errorCode: null,
          warningCode: null,
        } as NonNullable<AccountView['lastRun']>,
      }),
    )
    expect(screen.getByText(strings.runs.outcome.ok)).not.toBeNull()
    expect(screen.getByText(formatDateTime('2026-12-22T15:02:00.000Z'))).not.toBeNull()
  })

  it('flags an archived brand next to its name', () => {
    draw(accountView({ brand: { id: 'b', name: 'Old', archived: true } }))
    expect(screen.getByText(strings.accounts.archivedBrand)).not.toBeNull()
    cleanup()
    draw(accountView({ brand: { id: 'b', name: 'Live', archived: false } }))
    expect(screen.queryByText(strings.accounts.archivedBrand)).toBeNull()
  })
})

describe('what each fact reads (AC-2.10)', () => {
  const t = strings.accounts
  /** The `dd` of the fact called `term`, the way a reader meets it: the label, then its value. */
  const valueOf = (term: string) => {
    const label = within(screen.getByTestId('social-account-acc_1')).getByText(term)
    return label.closest('div')?.querySelector('dd') as HTMLElement
  }

  it('names the platform and the brand of the account', () => {
    draw(accountView({ brand: { id: 'b', name: 'Bytes With Benefits', archived: false } }))
    expect(valueOf(t.fact.platform).textContent).toBe(t.platform.instagram)
    expect(valueOf(t.fact.brand).textContent).toBe('Bytes With Benefits')
  })

  it('reads the token as its badge alone while the account is connected: no reason beside it', () => {
    draw(withToken({ state: 'connected', reason: null }))
    const value = valueOf(t.fact.token)
    expect(value.textContent).toBe(strings.token.state.connected)
    expect(value.querySelectorAll('.flex > span')).toHaveLength(1)
  })

  it('reads a disconnected token as its badge and the reason, and a reason this build does not know as the badge alone', () => {
    draw(withToken({ state: 'disconnected', reason: 'token_invalid' }))
    expect(valueOf(t.fact.token).textContent).toBe(
      strings.token.state.disconnected + strings.token.reason.token_invalid,
    )
    cleanup()
    draw(withToken({ state: 'disconnected', reason: 'a_reason_from_the_future' as never }))
    const value = valueOf(t.fact.token)
    expect(value.textContent).toBe(strings.token.state.disconnected)
    expect(value.querySelectorAll('.flex > span')).toHaveLength(1)
  })

  it('reads the last error as its code alone when this build has no sentence for it, and with no time when there is none', () => {
    draw(withToken({ lastErrorCode: 'a_code_from_the_future', lastErrorAt: null }))
    const value = valueOf(t.fact.lastError)
    expect(value.textContent).toBe('a_code_from_the_future')
    expect(value.querySelectorAll('.flex > span')).toHaveLength(1)
    cleanup()
    draw(withToken({ lastErrorCode: 'refresh_failed', lastErrorAt: '2026-12-22T14:00:00.000Z' }))
    expect([...valueOf(t.fact.lastError).querySelectorAll('.flex > span')].map((part) => part.textContent)).toEqual([
      'refresh_failed',
      strings.runError.refresh_failed,
      formatDateTime('2026-12-22T14:00:00.000Z'),
    ])
  })

  it('reads the dash for a last error that there is none of, and never an empty sentence', () => {
    draw(withToken({ lastErrorCode: null, lastErrorAt: null }))
    expect(valueOf(t.fact.lastError).textContent).toBe(strings.common.dash)
  })
})

describe('the controls (AC-2.14, AC-2.15, AC-1.5, AC-2.9)', () => {
  it('puts no control in the DOM for a person who cannot manage accounts', () => {
    draw(accountView(), { canManage: false })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('offers Reconnect, Change brand and Disconnect to a manager and each calls its own handler with the account', async () => {
    const account = accountView()
    const h = draw(account)
    await userEvent.click(
      screen.getByRole('button', { name: strings.accounts.reconnectAria('@welldsagl (Bytes With Benefits)') }),
    )
    await userEvent.click(screen.getByTestId('social-account-change-brand-acc_1'))
    await userEvent.click(screen.getByTestId('social-account-disconnect-acc_1'))
    expect(h.onReconnect).toHaveBeenCalledExactlyOnceWith(account)
    expect(h.onChangeBrand).toHaveBeenCalledExactlyOnceWith(account)
    expect(h.onDisconnect).toHaveBeenCalledExactlyOnceWith(account)
  })

  it('offers no Disconnect on an account that is already disconnected, but still Reconnect and Change brand', () => {
    draw(withToken({ state: 'disconnected', reason: 'disconnected_by_user' }))
    expect(screen.queryByTestId('social-account-disconnect-acc_1')).toBeNull()
    expect(screen.getByTestId('social-account-reconnect-acc_1')).not.toBeNull()
    expect(screen.getByTestId('social-account-change-brand-acc_1')).not.toBeNull()
  })

  it('keeps Reconnect reachable but inert while the Meta app is not configured', async () => {
    const h = draw(accountView(), { configured: false })
    const button = screen.getByTestId('social-account-reconnect-acc_1')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    await userEvent.click(button)
    expect(h.onReconnect).not.toHaveBeenCalled()
  })
})
