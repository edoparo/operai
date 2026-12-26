/**
 * @vitest-environment jsdom
 *
 * AccountsPage (design F2 to F6, F8, S1; AC-1.1, AC-1.2, AC-1.5, AC-2.1, AC-2.3, AC-2.9, AC-2.14, AC-2.15). It is rendered in its
 * real frame (`SocialShell`) over `fakeApi`, so a write that reads a list again, a 409 reload and a 403 that reads `/v1/me` again
 * are the real ones. Only the browser's navigation to Instagram is replaced (`lib/navigate`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from '../components/SocialShell'
import { clearFlash, setFlash } from '../lib/flash'
import { createAppRouter } from '../router'
import { expectNoAxeViolations } from '../test-support/axe'
import {
  accountView,
  accountsAnswer,
  brandView,
  brandsAnswer,
  fakeApi,
  meAnswer,
  problem,
} from '../test-support/fakeApi'
import type { FakeAnswer, FakeHandler } from '../test-support/fakeApi'
import type { AccountView, BrandView } from '../lib/types'
import { strings } from '../strings'

const { apiFetch, navigateTo } = vi.hoisted(() => ({ apiFetch: vi.fn(), navigateTo: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))
vi.mock('../lib/navigate', () => ({ navigateTo }))

const AUTHORIZE = 'https://www.instagram.com/oauth/authorize?client_id=1&state=s'

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
  navigateTo.mockReset()
  clearFlash()
})
afterEach(cleanup)

interface World {
  me: () => FakeAnswer
  brands: BrandView[]
  accounts: AccountView[]
  extra: Record<string, FakeHandler>
}

/** The frame, the Accounts page and a backend whose lists the test can change between reads. */
function mount(world: Partial<World> = {}) {
  const state: World = {
    me: () => meAnswer(),
    brands: [brandView({ id: 'b1', name: 'Bytes With Benefits' })],
    accounts: [accountView()],
    extra: {},
    ...world,
  }
  apiFetch.mockImplementation(
    fakeApi({
      'GET /v1/me': () => state.me(),
      'GET /v1/accounts': () => accountsAnswer(...state.accounts),
      'GET /v1/brands': () => brandsAnswer(...state.brands),
      ...state.extra,
    }),
  )
  const router = createAppRouter(undefined, SocialShell)
  router.update({ history: createMemoryHistory({ initialEntries: ['/accounts'] }) })
  const view = render(<RouterProvider router={router} />)
  return { state, router, ...view }
}

const calls = (method: string, path: string) =>
  apiFetch.mock.calls.filter(
    ([url, init]) => new URL(String(url)).pathname === path && (init?.method ?? 'GET') === method,
  )
const lastBody = (method: string, path: string) =>
  JSON.parse(String((calls(method, path).at(-1)?.[1] as RequestInit).body)) as unknown
const lastHeader = (method: string, path: string, name: string) =>
  ((calls(method, path).at(-1)?.[1] as RequestInit).headers as Record<string, string>)[name]

const page = async () => screen.findByTestId('social-accounts-page')
const noNestedForms = () => expect(document.querySelectorAll('form form')).toHaveLength(0)
const rowNames = () =>
  within(screen.getByTestId('social-brands-table'))
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent)

describe('brands table (AC-1.2, design F2, plan R-D20)', () => {
  const brands = [
    brandView({ id: 'bz', name: 'Zeta', version: 3 }),
    brandView({ id: 'ba', name: 'alpha', version: 2 }),
    brandView({ id: 'bo', name: 'Old', archived: true, archivedAt: '2026-12-02T09:00:00.000Z', version: 5 }),
  ]

  it('lists the brands in the SERVER order, never re-sorted, archived ones flagged', async () => {
    mount({ brands })
    await page()
    await screen.findByTestId('social-brands-table')
    expect(rowNames()).toEqual(['Zeta', 'alpha', 'Old'])
    const archivedRow = screen.getByTestId('social-brand-row-bo')
    expect(within(archivedRow).getByText(strings.brands.archived)).not.toBeNull()
  })

  it('offers Rename and Archive on active brands only: an archived row has no action at all', async () => {
    mount({ brands })
    await screen.findByTestId('social-brands-table')
    expect(screen.getByRole('button', { name: strings.brands.renameAria('Zeta') })).not.toBeNull()
    expect(screen.getByRole('button', { name: strings.brands.archiveAria('alpha') })).not.toBeNull()
    const archivedRow = screen.getByTestId('social-brand-row-bo')
    expect(within(archivedRow).queryAllByRole('button')).toHaveLength(0)
    // The actions cell is not empty to a screen reader.
    expect(within(archivedRow).getByText(strings.brands.noActions)).not.toBeNull()
    expect(screen.queryByRole('button', { name: strings.brands.renameAria('Old') })).toBeNull()
  })

  it('contains every hidden text of the brands table in its own cell, so a wide table cannot widen the page (QE D6)', async () => {
    mount({ brands })
    const table = await screen.findByTestId('social-brands-table')
    // The hidden text is absolutely positioned: its containing block must be a `relative` ancestor below the cell or header, inside
    // the table's scroll region, or `main` scrolls sideways into blank space at 360 px.
    // (The library's own hidden caption is the table's, at its top-left, not in a cell: not part of this rule.)
    const hidden = Array.from(table.querySelectorAll('td .visually-hidden, th .visually-hidden'))
    // The "Actions" header and the "No actions available" cell of the one archived brand.
    expect(hidden.map((el) => el.textContent)).toEqual([strings.brands.actions, strings.brands.noActions])
    for (const el of hidden) {
      const anchor = el.parentElement?.closest('.relative')
      expect(anchor, `a positioned ancestor for "${el.textContent}"`).not.toBeNull()
      expect(el.closest('td, th')?.contains(anchor as Element)).toBe(true)
    }
  })

  it('shows a person without account:manage the table and no control anywhere on the page', async () => {
    mount({ brands, me: () => meAnswer({ manageAccounts: false }) })
    await screen.findByTestId('social-brands-table')
    expect(rowNames()).toEqual(['Zeta', 'alpha', 'Old'])
    expect(screen.queryByRole('columnheader', { name: strings.brands.actions })).toBeNull()
    expect(within(page_()).queryAllByRole('button')).toHaveLength(0)
  })

  it('says a brands load failed inside the brands card only, with Retry, and the accounts stay', async () => {
    let fail = true
    mount({
      extra: {
        'GET /v1/brands': () => (fail ? problem(500, 'internal_error') : brandsAnswer(brandView({ name: 'Back' }))),
      },
    })
    const card = await screen.findByTestId('social-brands-card')
    await within(card).findByTestId('social-load-error')
    expect(screen.getByTestId('social-account-acc_1')).not.toBeNull()
    fail = false
    await userEvent.click(within(card).getByRole('button', { name: strings.common.retry }))
    await within(card).findByText('Back')
  })
})

const page_ = () => screen.getByTestId('social-accounts-page')

describe('empty states (design S1)', () => {
  it('no brands and no accounts, for a manager: one panel with New brand, and no brands card', async () => {
    mount({ brands: [], accounts: [] })
    const panel = await screen.findByTestId('social-accounts-empty')
    expect(within(panel).getByText(strings.accounts.empty.noBrand)).not.toBeNull()
    expect(within(panel).getByRole('button', { name: strings.brands.new })).not.toBeNull()
    expect(screen.queryByTestId('social-brands-card')).toBeNull()
    expect(screen.getAllByRole('button', { name: strings.brands.new })).toHaveLength(1)
  })

  it('no accounts and no manager: says an account manager connects them, with no button', async () => {
    mount({ brands: [], accounts: [], me: () => meAnswer({ manageAccounts: false }) })
    const panel = await screen.findByTestId('social-accounts-empty')
    expect(within(panel).getByText(strings.accounts.empty.other)).not.toBeNull()
    expect(within(page_()).queryAllByRole('button')).toHaveLength(0)
  })

  it('brands but no accounts, for a manager: the panel offers Connect Instagram and the brands card is there', async () => {
    mount({ accounts: [] })
    const panel = await screen.findByTestId('social-accounts-empty')
    expect(within(panel).getByText(strings.accounts.empty.hasBrand)).not.toBeNull()
    expect(within(panel).getByRole('button', { name: strings.accounts.connect })).not.toBeNull()
    await screen.findByTestId('social-brands-table')
  })

  it('the primary action is New brand until one active brand exists, in the header while accounts exist, and then Connect Instagram', async () => {
    mount({ brands: [brandView({ id: 'bo', name: 'Old', archived: true })] })
    await screen.findByTestId('social-brands-table')
    expect(screen.getByTestId('social-new-brand-primary')).not.toBeNull()
    expect(screen.queryByRole('button', { name: strings.accounts.connect })).toBeNull()
    // …and the brands card does not carry a second New brand.
    expect(
      within(screen.getByTestId('social-brands-card')).queryByRole('button', { name: strings.brands.new }),
    ).toBeNull()
    expect(screen.getAllByRole('button', { name: strings.brands.new })).toHaveLength(1)
  })
})

describe('the one New brand (design F3b: one primary per view; the page says "never twice")', () => {
  it('no accounts and only archived brands, for a manager: New brand is in the panel and not also in the brands card', async () => {
    mount({ brands: [brandView({ id: 'bo', name: 'Old', archived: true })], accounts: [] })
    const panel = await screen.findByTestId('social-accounts-empty')
    await screen.findByTestId('social-brands-table')
    expect(within(panel).getByRole('button', { name: strings.brands.new })).not.toBeNull()
    expect(screen.getAllByRole('button', { name: strings.brands.new })).toHaveLength(1)
    expect(
      within(screen.getByTestId('social-brands-card')).queryByRole('button', { name: strings.brands.new }),
    ).toBeNull()
  })

  it('an active brand exists: Connect Instagram is the primary action and the brands card carries New brand, once each', async () => {
    mount({})
    await screen.findByTestId('social-brands-table')
    expect(screen.getAllByRole('button', { name: strings.accounts.connect })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: strings.brands.new })).toHaveLength(1)
    expect(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    ).not.toBeNull()
  })

  it('the primary New brand opens the New brand dialog, from the panel and from the header', async () => {
    mount({ brands: [], accounts: [] })
    await userEvent.click(await screen.findByTestId('social-new-brand-primary'))
    expect(
      within(await screen.findByRole('dialog')).getByRole('button', { name: strings.brands.create }),
    ).not.toBeNull()
    cleanup()
    apiFetch.mockReset()
    mount({ brands: [brandView({ id: 'bo', name: 'Old', archived: true })] })
    await userEvent.click(await screen.findByTestId('social-new-brand-primary'))
    expect(
      within(await screen.findByRole('dialog')).getByRole('button', { name: strings.brands.create }),
    ).not.toBeNull()
  })

  it('shows the brands card, empty, beside the accounts when there are accounts and no brand at all', async () => {
    mount({ brands: [] })
    // The primary action (New brand) appears once the brands are known to be none.
    await screen.findByTestId('social-new-brand-primary')
    expect(screen.getByTestId('social-brands-card')).not.toBeNull()
    expect(screen.getByTestId('social-account-acc_1')).not.toBeNull()
  })
})

describe('while the brands are being read (design S1)', () => {
  const pendingBrands = () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    return {
      release,
      extra: {
        'GET /v1/brands': async () => {
          await gate
          return brandsAnswer(brandView({ id: 'b1', name: 'Bytes With Benefits' }))
        },
      } satisfies Record<string, FakeHandler>,
    }
  }

  it('with no account yet: a loading line, no empty panel, no action; then the page', async () => {
    const held = pendingBrands()
    mount({ accounts: [], extra: held.extra })
    await page()
    expect(await screen.findByText(strings.brands.loading)).not.toBeNull()
    expect(screen.queryByTestId('social-accounts-empty')).toBeNull()
    expect(screen.queryByRole('button', { name: strings.brands.new })).toBeNull()
    expect(screen.queryByRole('button', { name: strings.accounts.connect })).toBeNull()
    held.release()
    expect(await screen.findByTestId('social-accounts-empty')).not.toBeNull()
  })

  it('with accounts: the cards at once, and no primary action until the brands are known (it depends on them)', async () => {
    const held = pendingBrands()
    mount({ extra: held.extra })
    await screen.findByTestId('social-account-acc_1')
    expect(screen.queryByTestId('social-new-brand-primary')).toBeNull()
    expect(screen.queryByTestId('social-connect-instagram')).toBeNull()
    held.release()
    expect(await screen.findByTestId('social-connect-instagram')).not.toBeNull()
  })

  it('Change brand offers no brand to move to before they are known, and nothing made up', async () => {
    const held = pendingBrands()
    mount({ extra: held.extra })
    await userEvent.click(await screen.findByTestId('social-account-change-brand-acc_1'))
    const dialog = await screen.findByRole('dialog')
    const select = within(dialog).getByTestId('social-change-brand-select') as HTMLSelectElement
    expect(select.options).toHaveLength(0)
    held.release()
    await waitFor(() => expect(select.options.length).toBeGreaterThan(0))
    expect([...select.options].map((option) => option.textContent)).toEqual(['Bytes With Benefits'])
  })
})

describe('what the page tells once, and how it is put away', () => {
  it('puts the confirmation away when it is dismissed', async () => {
    setFlash({ outcome: 'connected', brandKept: false, account: accountView({ username: 'new' }) })
    mount({})
    const saved = await screen.findByTestId('social-saved')
    await userEvent.click(within(saved).getByRole('button', { name: strings.common.dismiss }))
    expect(screen.queryByTestId('social-saved')).toBeNull()
  })

  it('puts the access note away when it is dismissed', async () => {
    let manage = true
    mount({
      me: () => meAnswer({ manageAccounts: manage }),
      extra: { 'POST /v1/brands': () => problem(403, 'account_manage_required') },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/Name/), 'Nope')
    manage = false
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.create }))
    const note = await screen.findByTestId('social-access-changed')
    await userEvent.click(within(note).getByRole('button', { name: strings.common.dismiss }))
    expect(screen.queryByTestId('social-access-changed')).toBeNull()
  })
})

describe('account cards (AC-2.2, AC-2.10, design S1)', () => {
  it('shows the facts and never a credential, and the controls only for a manager', async () => {
    mount({
      accounts: [
        accountView({
          lastRun: {
            id: 'r1',
            accountId: 'acc_1',
            trigger: 'scheduled',
            startedAt: '2026-12-22T13:00:00.000Z',
            endedAt: '2026-12-22T13:05:00.000Z',
            outcome: 'ok',
            mediaSeen: 1,
            storiesSeen: 0,
            snapshotsWritten: 1,
            mediaSkipped: 0,
            thumbnailsStored: 0,
            warningCode: null,
            errorCode: null,
          },
        }),
      ],
    })
    const card = await screen.findByTestId('social-account-acc_1')
    expect(within(card).getByRole('heading', { level: 3, name: '@welldsagl' })).not.toBeNull()
    expect(within(card).getByText('Bytes With Benefits')).not.toBeNull()
    expect(within(card).getByText(strings.token.state.connected)).not.toBeNull()
    expect(within(card).getByText('20.02.2027')).not.toBeNull()
    expect(within(card).getByText(strings.runs.outcome.ok)).not.toBeNull()
    expect(
      within(card).getByRole('button', { name: strings.accounts.reconnectAria('@welldsagl (Bytes With Benefits)') }),
    ).not.toBeNull()
    expect(card.textContent).not.toMatch(/access_token|secret|credential/i)
  })

  it('marks a disconnected-on-purpose account and a last error with its code in monospace and its sentence', async () => {
    mount({
      accounts: [
        accountView({
          token: {
            state: 'disconnected',
            reason: 'disconnected_by_user',
            expiresAt: null,
            lastRefreshedAt: null,
            lastErrorCode: 'token_invalid',
            lastErrorAt: '2026-12-22T13:05:00.000Z',
          },
        }),
      ],
    })
    const card = await screen.findByTestId('social-account-acc_1')
    expect(within(card).getAllByText(strings.token.reason.disconnected_by_user).length).toBeGreaterThan(0)
    expect(within(card).getByText('token_invalid').className).toContain('font-mono')
    expect(within(card).getByText(strings.runError.token_invalid)).not.toBeNull()
    // Nothing left to disconnect.
    expect(within(card).queryByRole('button', { name: /^Disconnect/ })).toBeNull()
  })

  it('shows an archived brand beside its name', async () => {
    mount({ accounts: [accountView({ brand: { id: 'bo', name: 'Old', archived: true } })] })
    const card = await screen.findByTestId('social-account-acc_1')
    expect(within(card).getByText(strings.accounts.archivedBrand)).not.toBeNull()
  })
})

describe('token banners (AC-2.14, design F8)', () => {
  const expiring = accountView({
    id: 'acc_e',
    username: 'soon',
    token: {
      ...accountView().token,
      state: 'expiring',
      expiresAt: '2026-12-30T10:00:00.000Z',
      lastErrorCode: 'refresh_failed',
    },
  })
  const gone = accountView({
    id: 'acc_d',
    username: 'gone',
    token: { ...accountView().token, state: 'disconnected', reason: 'token_invalid', expiresAt: null },
  })

  it('has one banner per account needing attention, none for a connected one, in the server order', async () => {
    mount({ accounts: [accountView({ id: 'acc_ok', username: 'fine' }), expiring, gone] })
    const banners = await screen.findByTestId('social-token-banners')
    const found = within(banners).getAllByRole('note')
    expect(found).toHaveLength(2)
    expect(found[0].textContent).toContain('30.12.2026')
    expect(found[0].textContent).toContain(strings.token.banner.lastError('refresh_failed'))
    expect(found[1].textContent).toContain(strings.token.reason.token_invalid)
    expect(banners.textContent).not.toContain('@fine')
  })

  it('offers Reconnect in the banner to a manager only; others are told to ask one (AC-2.14)', async () => {
    mount({ accounts: [expiring] })
    const banner = await screen.findByTestId('social-token-banner-acc_e')
    expect(within(banner).getByRole('button', { name: /Reconnect/ })).not.toBeNull()
    expect(banner.textContent).not.toContain(strings.token.banner.askManager)
    cleanup()
    apiFetch.mockReset()
    mount({ accounts: [expiring], me: () => meAnswer({ manageAccounts: false }) })
    const readOnly = await screen.findByTestId('social-token-banner-acc_e')
    expect(within(readOnly).queryByRole('button')).toBeNull()
    expect(readOnly.textContent).toContain(strings.token.banner.askManager)
  })

  it('keeps the stored data on screen beneath a banner (AC-2.11)', async () => {
    mount({ accounts: [gone] })
    await screen.findByTestId('social-token-banner-acc_d')
    expect(screen.getByTestId('social-account-acc_d')).not.toBeNull()
  })
})

describe('Connect Instagram (AC-2.1, AC-2.9, AC-1.2, design F3)', () => {
  const brands = [
    brandView({ id: 'b1', name: 'Alpha' }),
    brandView({ id: 'bo', name: 'Old brand', archived: true }),
    brandView({ id: 'b2', name: 'Beta' }),
  ]
  const openConnect = async () => {
    await screen.findByTestId('social-brands-table')
    await userEvent.click(screen.getByRole('button', { name: strings.accounts.connect }))
    return screen.findByRole('dialog', { name: strings.connect.title })
  }

  it('offers the active brands only, says what will be asked, and sends the browser to Instagram for the chosen brand', async () => {
    mount({
      brands,
      extra: {
        'POST /v1/connections': () => ({
          status: 201,
          body: { authorizeUrl: AUTHORIZE, expiresAt: '2026-12-23T12:10:00.000Z' },
        }),
      },
    })
    const dialog = await openConnect()
    noNestedForms()
    const options = within(dialog)
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options).toEqual(['Alpha', 'Beta'])
    expect(dialog.textContent).toContain(strings.connect.body)
    await userEvent.selectOptions(within(dialog).getByLabelText(new RegExp(strings.connect.brand)), 'b2')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(AUTHORIZE))
    expect(lastBody('POST', '/v1/connections')).toEqual({ platform: 'instagram', brandId: 'b2' })
    // The dialog stays busy: the page is going away.
    expect(within(dialog).getByRole('button', { name: strings.connect.busy })).not.toBeNull()
  })

  it('never navigates to an address that is not Instagram’s authorization page', async () => {
    mount({
      brands,
      extra: {
        'POST /v1/connections': () => ({
          status: 201,
          body: { authorizeUrl: 'https://evil.example/oauth/authorize?x=1', expiresAt: 'x' },
        }),
      },
    })
    const dialog = await openConnect()
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.common.unknownError)
    expect(navigateTo).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('button', { name: strings.connect.submit })).not.toBeNull()
  })

  it('shows a refusal inline and keeps the dialog open (503 oauth_not_configured, 422 brand_archived reads the brands again)', async () => {
    let code = 'oauth_not_configured'
    mount({
      brands,
      extra: { 'POST /v1/connections': () => problem(code === 'oauth_not_configured' ? 503 : 422, code) },
    })
    const dialog = await openConnect()
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.problem.oauth_not_configured)
    code = 'brand_archived'
    const before = calls('GET', '/v1/brands').length
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe(strings.problem.brand_archived))
    await waitFor(() => expect(calls('GET', '/v1/brands').length).toBeGreaterThan(before))
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('resets the busy state when the browser restores the page from its cache (Back from Instagram)', async () => {
    mount({
      brands,
      extra: { 'POST /v1/connections': () => ({ status: 201, body: { authorizeUrl: AUTHORIZE, expiresAt: 'x' } }) },
    })
    const dialog = await openConnect()
    await userEvent.click(within(dialog).getByRole('button', { name: strings.connect.submit }))
    await within(dialog).findByRole('button', { name: strings.connect.busy })
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await within(dialog).findByRole('button', { name: strings.connect.submit })
  })

  it('is disabled with its explanation when the Meta app is not set up (AC-2.9): reachable, described, and a press does nothing', async () => {
    mount({ brands, me: () => meAnswer({ instagramConnect: { configured: false } }) })
    await screen.findByTestId('social-brands-table')
    const note = screen.getByTestId('social-not-configured')
    expect(note.textContent).toContain(strings.accounts.notConfigured)
    expect(note.id).toBe('social-not-configured')
    for (const button of [
      screen.getByRole('button', { name: strings.accounts.connect }),
      screen.getByRole('button', { name: strings.accounts.reconnectAria('@welldsagl (Bytes With Benefits)') }),
    ]) {
      expect(button.getAttribute('aria-disabled')).toBe('true')
      expect(button.hasAttribute('disabled')).toBe(false)
      expect(button.getAttribute('aria-describedby')).toBe(note.id)
      await userEvent.click(button)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('alertdialog')).toBeNull()
    }
    expect(calls('POST', '/v1/connections')).toHaveLength(0)
  })

  it('says nothing about the Meta app to a person who cannot connect', async () => {
    mount({ brands, me: () => meAnswer({ manageAccounts: false, instagramConnect: { configured: false } }) })
    await screen.findByTestId('social-brands-table')
    expect(screen.queryByTestId('social-not-configured')).toBeNull()
  })
})

describe('Reconnect (AC-2.3, AC-2.4, design F5)', () => {
  it('names the account to sign in as and sends the browser to Instagram for that account', async () => {
    mount({
      extra: { 'POST /v1/connections': () => ({ status: 201, body: { authorizeUrl: AUTHORIZE, expiresAt: 'x' } }) },
    })
    await screen.findByTestId('social-account-acc_1')
    await userEvent.click(screen.getByTestId('social-account-reconnect-acc_1'))
    const dialog = await screen.findByRole('alertdialog')
    noNestedForms()
    expect(dialog.textContent).toContain(strings.reconnect.body('@welldsagl'))
    await userEvent.click(within(dialog).getByRole('button', { name: strings.reconnect.confirm }))
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(AUTHORIZE))
    expect(lastBody('POST', '/v1/connections')).toEqual({ platform: 'instagram', accountId: 'acc_1' })
  })

  it('opens from a banner too', async () => {
    mount({ accounts: [accountView({ token: { ...accountView().token, state: 'expiring' } })] })
    await userEvent.click(await screen.findByTestId('social-banner-reconnect-acc_1'))
    expect(await screen.findByRole('alertdialog')).not.toBeNull()
  })
})

describe('Disconnect (AC-2.15, design F5)', () => {
  it('confirms, sends If-Match of the account version, then shows the confirmation and reads the accounts again', async () => {
    const state: { accounts: AccountView[] } = { accounts: [accountView({ version: 4 })] }
    mount({
      accounts: state.accounts,
      extra: {
        'POST /v1/accounts/acc_1/disconnect': () => {
          return { status: 200, body: accountView({ version: 5 }) }
        },
      },
    })
    await screen.findByTestId('social-account-acc_1')
    await userEvent.click(screen.getByTestId('social-account-disconnect-acc_1'))
    const dialog = await screen.findByRole('alertdialog')
    noNestedForms()
    expect(dialog.textContent).toContain(strings.disconnect.body)
    const before = calls('GET', '/v1/accounts').length
    await userEvent.click(within(dialog).getByRole('button', { name: strings.disconnect.confirm }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(lastHeader('POST', '/v1/accounts/acc_1/disconnect', 'If-Match')).toBe('"4"')
    expect(calls('GET', '/v1/accounts').length).toBe(before + 1)
    expect(screen.getByText(strings.flash.disconnected('@welldsagl'))).not.toBeNull()
  })

  it('on a 409 shows "changed by someone else", reads the list again and succeeds on the next try with the fresh version', async () => {
    let version = 1
    let answers: FakeAnswer[] = [
      problem(409, 'version_conflict', { currentVersion: 2 }),
      { status: 200, body: accountView() },
    ]
    const { state } = mount({
      accounts: [accountView({ version: 1 })],
      extra: { 'POST /v1/accounts/acc_1/disconnect': () => answers.shift()! },
    })
    await screen.findByTestId('social-account-acc_1')
    await userEvent.click(screen.getByTestId('social-account-disconnect-acc_1'))
    const dialog = await screen.findByRole('alertdialog')
    state.accounts = [accountView({ version: (version = 2) })]
    await userEvent.click(within(dialog).getByRole('button', { name: strings.disconnect.confirm }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.brands.conflict)
    // The list was read again behind the dialog; the dialog stays open and its next try carries the new version.
    await waitFor(() => expect(calls('GET', '/v1/accounts').length).toBe(2))
    await new Promise((resolve) => setTimeout(resolve, 20))
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: strings.disconnect.confirm }),
    )
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(lastHeader('POST', '/v1/accounts/acc_1/disconnect', 'If-Match')).toBe(`"${version}"`)
    answers = []
  })
})

describe('Change brand (AC-1.5, design F6)', () => {
  const brands = [
    brandView({ id: 'b1', name: 'Alpha' }),
    brandView({ id: 'b2', name: 'Beta' }),
    brandView({ id: 'bo', name: 'Old', archived: true }),
  ]

  it('offers the active brands, keeps Save disabled until the choice differs, and sends If-Match and the brand id', async () => {
    mount({
      brands,
      accounts: [accountView({ version: 6, brand: { id: 'b1', name: 'Alpha', archived: false } })],
      extra: { 'PATCH /v1/accounts/acc_1': () => ({ status: 200, body: accountView() }) },
    })
    await screen.findByTestId('social-account-acc_1')
    await userEvent.click(screen.getByTestId('social-account-change-brand-acc_1'))
    const dialog = await screen.findByRole('dialog')
    noNestedForms()
    const save = within(dialog).getByRole('button', { name: strings.changeBrand.save })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Alpha', 'Beta'])
    await userEvent.selectOptions(within(dialog).getByTestId('social-change-brand-select'), 'b2')
    expect((save as HTMLButtonElement).disabled).toBe(false)
    await userEvent.click(save)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(lastHeader('PATCH', '/v1/accounts/acc_1', 'If-Match')).toBe('"6"')
    expect(lastBody('PATCH', '/v1/accounts/acc_1')).toEqual({ brandId: 'b2' })
    expect(screen.getByText(strings.flash.brandChanged('@welldsagl', 'Beta'))).not.toBeNull()
  })

  it('lists an archived current brand first and marked, and shows a 422 brand_archived inline', async () => {
    mount({
      brands,
      accounts: [accountView({ brand: { id: 'bo', name: 'Old', archived: true } })],
      extra: { 'PATCH /v1/accounts/acc_1': () => problem(422, 'brand_archived') },
    })
    await screen.findByTestId('social-account-acc_1')
    await userEvent.click(screen.getByTestId('social-account-change-brand-acc_1'))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([strings.changeBrand.archivedOption('Old'), 'Alpha', 'Beta'])
    await userEvent.selectOptions(within(dialog).getByTestId('social-change-brand-select'), 'b1')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.changeBrand.save }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.problem.brand_archived)
    expect(screen.getByRole('dialog')).not.toBeNull()
  })
})

describe('brand writes (AC-1.1, AC-1.2, design F2)', () => {
  it('creates a brand: the trimmed name, then the list is read again and a confirmation shows', async () => {
    const { state } = mount({
      extra: { 'POST /v1/brands': () => ({ status: 201, body: brandView({ id: 'bn', name: 'Fresh' }) }) },
    })
    await screen.findByTestId('social-brands-table')
    // With an active brand the header holds Connect Instagram; the card holds New brand.
    await userEvent.click(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    )
    const dialog = await screen.findByRole('dialog', { name: strings.brands.newTitle })
    noNestedForms()
    state.brands = [...state.brands, brandView({ id: 'bn', name: 'Fresh' })]
    await userEvent.type(within(dialog).getByLabelText(/Name/), '  Fresh  ')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.create }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(lastBody('POST', '/v1/brands')).toEqual({ name: 'Fresh' })
    expect(screen.getByText(strings.brands.created('Fresh'))).not.toBeNull()
    await waitFor(() => expect(rowNames()).toContain('Fresh'))
  })

  it('refuses an empty name before any request, as a field error', async () => {
    mount({})
    await screen.findByTestId('social-brands-table')
    await userEvent.click(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/Name/), '   ')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.create }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.brands.nameRequired)
    expect(calls('POST', '/v1/brands')).toHaveLength(0)
  })

  it('shows a name already used as a field error, keeps the dialog open and the typed value, creates nothing (AC-1.1)', async () => {
    mount({ extra: { 'POST /v1/brands': () => problem(409, 'brand_name_taken') } })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    )
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByLabelText(/Name/) as HTMLInputElement
    await userEvent.type(input, 'bytes with benefits')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.create }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.brands.nameTaken)
    expect(input.value).toBe('bytes with benefits')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('dialog')).not.toBeNull()
  })

  it('renames with If-Match and the new name only; a 409 reloads behind the dialog and the next try uses the new version', async () => {
    const answers: FakeAnswer[] = [
      problem(409, 'version_conflict', { currentVersion: 3 }),
      { status: 200, body: brandView() },
    ]
    const { state } = mount({
      brands: [brandView({ id: 'b1', name: 'Alpha', version: 2 })],
      extra: { 'PATCH /v1/brands/b1': () => answers.shift()! },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(screen.getByRole('button', { name: strings.brands.renameAria('Alpha') }))
    const dialog = await screen.findByRole('dialog', { name: strings.brands.renameTitle('Alpha') })
    noNestedForms()
    const input = within(dialog).getByLabelText(/Name/) as HTMLInputElement
    expect((within(dialog).getByRole('button', { name: strings.brands.save }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.clear(input)
    await userEvent.type(input, 'Gamma')
    state.brands = [brandView({ id: 'b1', name: 'Alpha', version: 3 })]
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.save }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(strings.brands.conflict)
    expect(lastHeader('PATCH', '/v1/brands/b1', 'If-Match')).toBe('"2"')
    expect(input.value).toBe('Gamma')
    await waitFor(() => expect(calls('GET', '/v1/brands').length).toBe(2))
    await new Promise((resolve) => setTimeout(resolve, 20))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: strings.brands.save }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(lastHeader('PATCH', '/v1/brands/b1', 'If-Match')).toBe('"3"')
    expect(lastBody('PATCH', '/v1/brands/b1')).toEqual({ name: 'Gamma' })
  })

  it('archives after a danger confirmation that says it cannot be undone, with If-Match and archived: true only', async () => {
    mount({
      brands: [brandView({ id: 'b1', name: 'Alpha', version: 4 }), brandView({ id: 'b2', name: 'Beta' })],
      extra: {
        'PATCH /v1/brands/b1': () => ({ status: 200, body: brandView({ id: 'b1', name: 'Alpha', archived: true }) }),
      },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(screen.getByRole('button', { name: strings.brands.archiveAria('Alpha') }))
    const dialog = await screen.findByRole('alertdialog', { name: strings.brands.archiveTitle('Alpha') })
    noNestedForms()
    expect(dialog.textContent).toContain(strings.brands.archiveBody)
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.archive }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(lastHeader('PATCH', '/v1/brands/b1', 'If-Match')).toBe('"4"')
    expect(lastBody('PATCH', '/v1/brands/b1')).toEqual({ archived: true })
    expect(screen.getByText(strings.brands.archivedDone('Alpha'))).not.toBeNull()
  })

  it('renames the brand whose row was pressed, not the first one: its name in the dialog, its path and its own If-Match (AC-1.2)', async () => {
    mount({
      brands: [brandView({ id: 'b1', name: 'Alpha', version: 2 }), brandView({ id: 'b2', name: 'Beta', version: 7 })],
      extra: {
        'PATCH /v1/brands/b1': () => ({ status: 200, body: brandView({ id: 'b1', name: 'Alpha' }) }),
        'PATCH /v1/brands/b2': () => ({ status: 200, body: brandView({ id: 'b2', name: 'Gamma', version: 8 }) }),
      },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(screen.getByRole('button', { name: strings.brands.renameAria('Beta') }))
    const dialog = await screen.findByRole('dialog', { name: strings.brands.renameTitle('Beta') })
    expect(screen.queryByRole('dialog', { name: strings.brands.renameTitle('Alpha') })).toBeNull()
    const input = within(dialog).getByLabelText(/Name/) as HTMLInputElement
    expect(input.value).toBe('Beta')
    await userEvent.clear(input)
    await userEvent.type(input, 'Gamma')
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.save }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(calls('PATCH', '/v1/brands/b1')).toHaveLength(0)
    expect(calls('PATCH', '/v1/brands/b2')).toHaveLength(1)
    expect(lastHeader('PATCH', '/v1/brands/b2', 'If-Match')).toBe('"7"')
    expect(lastBody('PATCH', '/v1/brands/b2')).toEqual({ name: 'Gamma' })
  })

  it('archives the brand whose row was pressed, not the first one: its name in the dialog, its path and its own If-Match (AC-1.2)', async () => {
    mount({
      brands: [brandView({ id: 'b1', name: 'Alpha', version: 2 }), brandView({ id: 'b2', name: 'Beta', version: 7 })],
      extra: {
        'PATCH /v1/brands/b1': () => ({ status: 200, body: brandView({ id: 'b1', name: 'Alpha', archived: true }) }),
        'PATCH /v1/brands/b2': () => ({ status: 200, body: brandView({ id: 'b2', name: 'Beta', archived: true }) }),
      },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(screen.getByRole('button', { name: strings.brands.archiveAria('Beta') }))
    const dialog = await screen.findByRole('alertdialog', { name: strings.brands.archiveTitle('Beta') })
    expect(screen.queryByRole('alertdialog', { name: strings.brands.archiveTitle('Alpha') })).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.archive }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(calls('PATCH', '/v1/brands/b1')).toHaveLength(0)
    expect(calls('PATCH', '/v1/brands/b2')).toHaveLength(1)
    expect(lastHeader('PATCH', '/v1/brands/b2', 'If-Match')).toBe('"7"')
    expect(lastBody('PATCH', '/v1/brands/b2')).toEqual({ archived: true })
  })
})

describe('a write the server refuses with 403 (design S1)', () => {
  it('says so in the dialog, reads /v1/me again, and the controls leave with a one-time note', async () => {
    let manage = true
    mount({
      me: () => meAnswer({ manageAccounts: manage }),
      extra: { 'POST /v1/brands': () => problem(403, 'account_manage_required') },
    })
    await screen.findByTestId('social-brands-table')
    await userEvent.click(
      within(screen.getByTestId('social-brands-card')).getByRole('button', { name: strings.brands.new }),
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/Name/), 'Nope')
    manage = false
    await userEvent.click(within(dialog).getByRole('button', { name: strings.brands.create }))
    await waitFor(() => expect(calls('GET', '/v1/me')).toHaveLength(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByTestId('social-access-changed')).not.toBeNull()
    expect(within(page_()).queryByRole('button', { name: strings.brands.new })).toBeNull()
    expect(screen.queryByTestId('social-account-reconnect-acc_1')).toBeNull()
  })
})

describe('the confirmation of a connect (AC-2.2, design F5)', () => {
  it.each([
    ['connected', false, strings.flash.connected('@new', 'Bytes With Benefits')],
    ['reconnected', false, strings.flash.reconnected('@new')],
    // A reconnect keeps its account's brand: it reads as a reconnect, never as "already connected".
    ['reconnected', true, strings.flash.reconnected('@new')],
    ['connected', true, strings.flash.already('@new', 'Bytes With Benefits')],
  ] as const)('says %s (brand kept: %s) from the return page, once', async (outcome, brandKept, text) => {
    setFlash({ outcome, brandKept, account: accountView({ username: 'new' }) })
    mount({})
    expect(await screen.findByText(text)).not.toBeNull()
    cleanup()
    apiFetch.mockReset()
    mount({})
    await page()
    await screen.findByTestId('social-brands-table')
    expect(screen.queryByText(text)).toBeNull()
  })
})

describe('the page is accessible, in every dialog state', () => {
  it('loaded, and with each dialog open', async () => {
    const { container } = mount({
      accounts: [accountView({ token: { ...accountView().token, state: 'expiring' } })],
      brands: [brandView({ id: 'b1', name: 'Alpha' }), brandView({ id: 'bo', name: 'Old', archived: true })],
    })
    await screen.findByTestId('social-brands-table')
    await expectNoAxeViolations(container)
    for (const [trigger, role] of [
      [() => screen.getByTestId('social-account-reconnect-acc_1'), 'alertdialog'],
      [() => screen.getByTestId('social-account-change-brand-acc_1'), 'dialog'],
      [() => screen.getByTestId('social-account-disconnect-acc_1'), 'alertdialog'],
      [() => screen.getByRole('button', { name: strings.brands.renameAria('Alpha') }), 'dialog'],
      [() => screen.getByRole('button', { name: strings.brands.archiveAria('Alpha') }), 'alertdialog'],
      [() => screen.getByRole('button', { name: strings.accounts.connect }), 'dialog'],
    ] as const) {
      await userEvent.click(trigger())
      const dialog = await screen.findByRole(role)
      noNestedForms()
      await expectNoAxeViolations(document.body)
      await userEvent.click(within(dialog).getByRole('button', { name: strings.common.cancel }))
      await waitFor(() => expect(screen.queryByRole(role)).toBeNull())
    }
  })
})
