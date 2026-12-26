/**
 * @vitest-environment jsdom
 *
 * TokenBanners (design F8; AC-2.14, AC-2.11, AC-2.10; specs/20261222-postforge QE pass at a0ae8038): which account gets a banner, in
 * which order, what it says, and who is offered Reconnect.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatDate } from '@operai/ui'
import TokenBanners from './TokenBanners'
import { accountView } from '../test-support/fakeApi'
import { strings } from '../strings'
import type { AccountView } from '../lib/types'

afterEach(cleanup)

const account = (id: string, username: string, token: Partial<AccountView['token']>): AccountView => {
  const base = accountView({ id, username })
  return { ...base, token: { ...base.token, ...token } }
}
const draw = (
  accounts: AccountView[],
  over: { chosenId?: string | null; canManage?: boolean; configured?: boolean } = {},
) => {
  const onReconnect = vi.fn()
  render(
    <TokenBanners
      accounts={accounts}
      chosenId={over.chosenId ?? null}
      canManage={over.canManage ?? true}
      configured={over.configured ?? true}
      onReconnect={onReconnect}
    />,
  )
  return onReconnect
}
const label = (username: string) => `@${username} (Bytes With Benefits)`

describe('which accounts get a banner', () => {
  it('renders nothing when every account is connected', () => {
    draw([account('a', 'a', { state: 'connected' })])
    expect(screen.queryByTestId('social-token-banners')).toBeNull()
  })

  it('one banner per account needing attention, the chosen one first, then the server order (R-D20)', () => {
    draw(
      [
        account('a', 'first', { state: 'disconnected', reason: 'token_invalid' }),
        account('b', 'second', { state: 'connected' }),
        account('c', 'third', { state: 'expiring' }),
      ],
      { chosenId: 'c' },
    )
    const ids = screen.getAllByTestId(/^social-token-banner-/).map((el) => el.getAttribute('data-testid'))
    expect(ids).toEqual(['social-token-banner-c', 'social-token-banner-a'])
  })
})

describe('what a banner says', () => {
  it('an expiring account names its expiry date and has the warning tone, not the danger one', () => {
    draw([account('a', 'x', { state: 'expiring', expiresAt: '2027-01-03T10:00:00.000Z' })])
    const banner = screen.getByTestId('social-token-banner-a')
    expect(banner.textContent).toContain(
      strings.token.banner.expiring(label('x'), formatDate('2027-01-03T10:00:00.000Z')),
    )
    expect(banner.className).toContain('warning')
    expect(banner.className).not.toContain('danger')
  })

  it('an expiring account with no date says a dash, not "undefined" or "null"', () => {
    draw([account('a', 'x', { state: 'expiring', expiresAt: null })])
    expect(screen.getByTestId('social-token-banner-a').textContent).toContain(
      strings.token.banner.expiring(label('x'), strings.common.dash),
    )
  })

  it('a disconnected account gives its reason in words, the danger tone, and the last error code when there is one', () => {
    draw([account('a', 'x', { state: 'disconnected', reason: 'token_invalid', lastErrorCode: 'token_invalid' })])
    const banner = screen.getByTestId('social-token-banner-a')
    expect(banner.textContent).toContain(
      strings.token.banner.disconnected(label('x'), strings.token.reason.token_invalid),
    )
    expect(banner.textContent).toContain(strings.token.banner.lastError('token_invalid'))
    expect(banner.className).toContain('danger')
  })

  it('a reason outside the closed set falls back to the state word, and no error code adds no "last error" sentence', () => {
    draw([account('a', 'x', { state: 'disconnected', reason: null, lastErrorCode: null })])
    const banner = screen.getByTestId('social-token-banner-a')
    expect(banner.textContent).toContain(
      strings.token.banner.disconnected(label('x'), strings.token.state.disconnected),
    )
    expect(banner.textContent).not.toContain(strings.token.banner.lastError(''))
  })

  it('a reason this build does not know (not null) falls back to the state word, never to nothing', () => {
    draw([account('a', 'x', { state: 'disconnected', reason: 'brand_new_reason' as never, lastErrorCode: null })])
    const text = screen.getByTestId('social-token-banner-a').textContent ?? ''
    expect(text).toContain(strings.token.banner.disconnected(label('x'), strings.token.state.disconnected))
    expect(text).not.toContain('undefined')
  })

  it('says exactly the sentence, the last error when there is one, and "ask a manager" only to someone who cannot reconnect', () => {
    const { unmount } = render(
      <TokenBanners
        accounts={[account('a', 'x', { state: 'disconnected', reason: 'token_invalid', lastErrorCode: null })]}
        canManage={false}
        configured
        onReconnect={vi.fn()}
      />,
    )
    expect(screen.getByTestId('social-token-banner-a').textContent).toBe(
      `${strings.token.banner.disconnected(label('x'), strings.token.reason.token_invalid)} ${strings.token.banner.askManager}`,
    )
    unmount()
    render(
      <TokenBanners
        accounts={[
          account('a', 'x', { state: 'disconnected', reason: 'token_invalid', lastErrorCode: 'token_invalid' }),
        ]}
        canManage
        configured
        onReconnect={vi.fn()}
      />,
    )
    const managed = screen.getByTestId('social-token-banner-a').textContent ?? ''
    expect(managed).toContain(
      `${strings.token.banner.disconnected(label('x'), strings.token.reason.token_invalid)} ${strings.token.banner.lastError('token_invalid')}`,
    )
    expect(managed).not.toContain(strings.token.banner.askManager)
    expect(managed).toBe(
      `${strings.token.banner.disconnected(label('x'), strings.token.reason.token_invalid)} ${strings.token.banner.lastError('token_invalid')}${strings.accounts.reconnect}`,
    )
    expect(managed).not.toMatch(/null|undefined/)
  })

  it('a manager is told nothing but the sentence and offered Reconnect when there is no last error', () => {
    draw([account('a', 'x', { state: 'disconnected', reason: 'token_invalid', lastErrorCode: null })])
    expect(screen.getByTestId('social-token-banner-a').textContent).toBe(
      `${strings.token.banner.disconnected(label('x'), strings.token.reason.token_invalid)}${strings.accounts.reconnect}`,
    )
  })

  it('names the account for assistive technology and is not dismissible', () => {
    draw([account('a', 'x', { state: 'expiring' })])
    const banner = screen.getByTestId('social-token-banner-a')
    expect(banner.getAttribute('aria-label')).toBe(strings.token.banner.label(label('x')))
    expect(screen.queryByRole('button', { name: /dismiss|close|chiudi/i })).toBeNull()
  })
})

describe('who may reconnect (AC-2.14)', () => {
  it('a manager gets Reconnect in the banner, which calls back with that account', async () => {
    const a = account('a', 'x', { state: 'disconnected', reason: 'token_invalid' })
    const onReconnect = draw([a])
    expect(screen.getByTestId('social-token-banner-a').textContent).not.toContain(strings.token.banner.askManager)
    await userEvent.click(screen.getByTestId('social-banner-reconnect-a'))
    expect(onReconnect).toHaveBeenCalledExactlyOnceWith(a)
  })

  it('anyone else gets the "ask an account manager" sentence and no button at all', () => {
    draw([account('a', 'x', { state: 'disconnected', reason: 'token_invalid' })], { canManage: false })
    expect(screen.getByTestId('social-token-banner-a').textContent).toContain(strings.token.banner.askManager)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('Reconnect is inert while the Meta app is not configured', async () => {
    const onReconnect = draw([account('a', 'x', { state: 'expiring' })], { configured: false })
    const button = screen.getByTestId('social-banner-reconnect-a')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    await userEvent.click(button)
    expect(onReconnect).not.toHaveBeenCalled()
  })
})
