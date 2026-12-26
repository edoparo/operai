/**
 * @vitest-environment jsdom
 *
 * The brand and account write dialogs on their own (design F2, F5, F6; AC-1.1, AC-1.2, AC-1.5, AC-2.15), over `fakeApi`: what each one
 * tells its page when the server refuses (`onStale` for a changed record, `onForbidden` for a lost permission, neither for anything
 * else), that it is busy while the request is in flight and usable again after a refusal, and that a retry clears the last error.
 * `AccountsPage.test.tsx` covers the same dialogs through the page; these are the cases it cannot tell apart.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { ChangeBrandDialog, DisconnectDialog } from './AccountDialogs'
import { ArchiveBrandDialog, NewBrandDialog, RenameBrandDialog } from './BrandDialogs'
import { accountView, brandView, fakeApi, problem } from '../test-support/fakeApi'
import type { FakeAnswer, FakeHandler } from '../test-support/fakeApi'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

beforeEach(() => {
  apiFetch.mockReset()
})
afterEach(cleanup)

const effects = () => ({ onStale: vi.fn(), onForbidden: vi.fn() })
const serve = (route: string, handler: FakeHandler) => apiFetch.mockImplementation(fakeApi({ [route]: handler }))
const hold = () => {
  let release: (answer: FakeAnswer) => void = () => undefined
  const pending = new Promise<FakeAnswer>((resolve) => {
    release = resolve
  })
  return { pending, release: (answer: FakeAnswer) => release(answer) }
}

interface Case {
  name: string
  route: string
  ui: (fx: ReturnType<typeof effects>) => ReactElement
  /** Types what the dialog needs before its submit is possible, and returns the button to press. */
  ready: () => Promise<HTMLElement>
  busy: string
}

const user = () => userEvent.setup()

const cases: Case[] = [
  {
    name: 'disconnect',
    route: 'POST /v1/accounts/acc_1/disconnect',
    ui: (fx) => <DisconnectDialog {...fx} account={accountView()} onDisconnected={vi.fn()} onCancel={vi.fn()} />,
    ready: async () => screen.getByRole('button', { name: strings.disconnect.confirm }),
    busy: strings.disconnect.busy,
  },
  {
    name: 'archive brand',
    route: 'PATCH /v1/brands/b1',
    ui: (fx) => <ArchiveBrandDialog {...fx} brand={brandView({ id: 'b1' })} onArchived={vi.fn()} onCancel={vi.fn()} />,
    ready: async () => screen.getByRole('button', { name: strings.brands.archive }),
    busy: strings.brands.archiving,
  },
  {
    name: 'change brand',
    route: 'PATCH /v1/accounts/acc_1',
    ui: (fx) => (
      <ChangeBrandDialog
        {...fx}
        account={accountView()}
        brands={[brandView({ id: 'brand_1' }), brandView({ id: 'b2', name: 'Beta' })]}
        onChanged={vi.fn()}
        onCancel={vi.fn()}
      />
    ),
    ready: async () => {
      await user().selectOptions(screen.getByTestId('social-change-brand-select'), 'b2')
      return screen.getByRole('button', { name: strings.changeBrand.save })
    },
    busy: strings.changeBrand.saving,
  },
  {
    name: 'rename brand',
    route: 'PATCH /v1/brands/b1',
    ui: (fx) => (
      <RenameBrandDialog
        {...fx}
        brand={brandView({ id: 'b1', name: 'Alpha' })}
        onRenamed={vi.fn()}
        onCancel={vi.fn()}
      />
    ),
    ready: async () => {
      await user().type(screen.getByLabelText(/Name/), 'x')
      return screen.getByRole('button', { name: strings.brands.save })
    },
    busy: strings.brands.saving,
  },
  {
    name: 'new brand',
    route: 'POST /v1/brands',
    ui: (fx) => <NewBrandDialog {...fx} onCreated={vi.fn()} onCancel={vi.fn()} />,
    ready: async () => {
      await user().type(screen.getByLabelText(/Name/), 'Fresh')
      return screen.getByRole('button', { name: strings.brands.create })
    },
    busy: strings.brands.saving,
  },
]

describe.each(cases)('$name: a refused write', (c) => {
  it('asks its page to read again, and only that, for a changed record (409 version_conflict)', async () => {
    serve(c.route, () => problem(409, 'version_conflict', { currentVersion: 9 }))
    const fx = effects()
    render(c.ui(fx))
    await user().click(await c.ready())
    expect((await screen.findByRole('alert')).textContent).toBe(strings.brands.conflict)
    expect(fx.onStale).toHaveBeenCalledTimes(1)
    expect(fx.onForbidden).not.toHaveBeenCalled()
  })

  it('tells its page the permission is gone, and only that, for a 403', async () => {
    serve(c.route, () => problem(403, 'account_manage_required'))
    const fx = effects()
    render(c.ui(fx))
    await user().click(await c.ready())
    expect((await screen.findByRole('alert')).textContent).toBe(strings.accounts.noPermission)
    expect(fx.onForbidden).toHaveBeenCalledTimes(1)
    expect(fx.onStale).not.toHaveBeenCalled()
  })

  it('tells its page nothing for any other failure, says it in words, and is usable again', async () => {
    serve(c.route, () => problem(500, 'internal_error'))
    const fx = effects()
    render(c.ui(fx))
    const press = await c.ready()
    await user().click(press)
    expect((await screen.findByRole('alert')).textContent).toBe(strings.problem.internal_error)
    expect(fx.onStale).not.toHaveBeenCalled()
    expect(fx.onForbidden).not.toHaveBeenCalled()
    expect((press as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByRole('button', { name: c.busy })).toBeNull()
  })

  it('is busy while the request is in flight, and a retry clears the error of the last try', async () => {
    serve(c.route, () => problem(500, 'internal_error'))
    render(c.ui(effects()))
    const press = await c.ready()
    await user().click(press)
    await screen.findByRole('alert')
    const held = hold()
    serve(c.route, () => held.pending)
    await user().click(press)
    const busy = await screen.findByRole('button', { name: c.busy })
    expect((busy as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
    held.release({ status: 200, body: brandView() })
  })
})

describe('the brand name dialogs', () => {
  const taken = () => serve('POST /v1/brands', () => problem(409, 'brand_name_taken'))

  it('a name already used is a field error, reads the list again, and puts the focus back in the field', async () => {
    taken()
    const fx = effects()
    render(<NewBrandDialog {...fx} onCreated={vi.fn()} onCancel={vi.fn()} />)
    const input = screen.getByLabelText(/Name/)
    await user().type(input, 'Bytes')
    await user().click(screen.getByRole('button', { name: strings.brands.create }))
    expect((await screen.findByRole('alert')).textContent).toBe(strings.brands.nameTaken)
    expect(fx.onStale).toHaveBeenCalledTimes(1)
    expect(fx.onForbidden).not.toHaveBeenCalled()
    await waitFor(() => expect(document.activeElement).toBe(input))
  })

  it('an empty name sends nothing, says so on the field and puts the focus there', async () => {
    serve('POST /v1/brands', () => ({ status: 201, body: brandView() }))
    render(<NewBrandDialog {...effects()} onCreated={vi.fn()} onCancel={vi.fn()} />)
    const input = screen.getByLabelText(/Name/)
    await user().type(input, '  ')
    ;(document.activeElement as HTMLElement | null)?.blur()
    await user().click(screen.getByRole('button', { name: strings.brands.create }))
    expect((await screen.findByRole('alert')).textContent).toBe(strings.brands.nameRequired)
    await waitFor(() => expect(document.activeElement).toBe(input))
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('typing clears the field error, and a new submit clears it while it is in flight', async () => {
    taken()
    render(<NewBrandDialog {...effects()} onCreated={vi.fn()} onCancel={vi.fn()} />)
    const input = screen.getByLabelText(/Name/)
    await user().type(input, 'Bytes')
    await user().click(screen.getByRole('button', { name: strings.brands.create }))
    await screen.findByRole('alert')
    await user().type(input, 's')
    expect(screen.queryByRole('alert')).toBeNull()
    await user().click(screen.getByRole('button', { name: strings.brands.create }))
    await screen.findByRole('alert')
    const held = hold()
    serve('POST /v1/brands', () => held.pending)
    await user().click(screen.getByRole('button', { name: strings.brands.create }))
    await screen.findByRole('button', { name: strings.brands.saving })
    expect(screen.queryByRole('alert')).toBeNull()
    held.release({ status: 201, body: brandView() })
  })

  it('offers Save to a rename only when the trimmed name differs from the current one', async () => {
    render(
      <RenameBrandDialog
        {...effects()}
        brand={brandView({ id: 'b1', name: 'Alpha' })}
        onRenamed={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    const save = screen.getByRole('button', { name: strings.brands.save }) as HTMLButtonElement
    const input = screen.getByLabelText(/Name/)
    expect(save.disabled).toBe(true)
    await user().type(input, '   ')
    expect(save.disabled).toBe(true)
    await user().type(input, 'x')
    expect(save.disabled).toBe(false)
  })
})

describe('the change brand dialog', () => {
  it("lists the account's brand first and marked when the brands list says it is archived, whatever the account carried", () => {
    render(
      <ChangeBrandDialog
        {...effects()}
        account={accountView({ brand: { id: 'brand_1', name: 'Old', archived: false } })}
        brands={[brandView({ id: 'brand_1', name: 'Old', archived: true }), brandView({ id: 'b2', name: 'Beta' })]}
        onChanged={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(
      within(screen.getByTestId('social-change-brand-select'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([strings.changeBrand.archivedOption('Old'), 'Beta'])
  })

  it("does not mark the account's brand when neither the account nor the list says it is archived, and leaves other brands unmarked", () => {
    render(
      <ChangeBrandDialog
        {...effects()}
        account={accountView()}
        brands={[brandView({ id: 'other', name: 'Other' }), brandView({ id: 'brand_1' })]}
        onChanged={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(
      within(screen.getByTestId('social-change-brand-select'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Other', 'Bytes With Benefits'])
  })

  it("does not mark the account's brand as archived because another brand in the list is", () => {
    render(
      <ChangeBrandDialog
        {...effects()}
        account={accountView()}
        brands={[brandView({ id: 'gone', name: 'Gone', archived: true }), brandView({ id: 'brand_1' })]}
        onChanged={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(
      within(screen.getByTestId('social-change-brand-select'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Bytes With Benefits'])
  })

  it("falls back to the account's own brand when the chosen one leaves the list behind the dialog", async () => {
    const props = { ...effects(), account: accountView(), onChanged: vi.fn(), onCancel: vi.fn() }
    const both = [brandView({ id: 'brand_1' }), brandView({ id: 'b2', name: 'Beta' })]
    const { rerender } = render(<ChangeBrandDialog {...props} brands={both} />)
    await user().selectOptions(screen.getByTestId('social-change-brand-select'), 'b2')
    expect((screen.getByRole('button', { name: strings.changeBrand.save }) as HTMLButtonElement).disabled).toBe(false)
    rerender(
      <ChangeBrandDialog
        {...props}
        brands={[brandView({ id: 'brand_1' }), brandView({ id: 'b2', name: 'Beta', archived: true })]}
      />,
    )
    expect((screen.getByTestId('social-change-brand-select') as HTMLSelectElement).value).toBe('brand_1')
    expect((screen.getByRole('button', { name: strings.changeBrand.save }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sends the chosen brand and names it in the confirmation', async () => {
    serve('PATCH /v1/accounts/acc_1', () => ({ status: 200, body: accountView() }))
    const onChanged = vi.fn()
    render(
      <ChangeBrandDialog
        {...effects()}
        account={accountView()}
        brands={[brandView({ id: 'brand_1' }), brandView({ id: 'b2', name: 'Beta' })]}
        onChanged={onChanged}
        onCancel={vi.fn()}
      />,
    )
    await user().selectOptions(screen.getByTestId('social-change-brand-select'), 'b2')
    await user().click(screen.getByRole('button', { name: strings.changeBrand.save }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(onChanged.mock.calls[0][1]).toBe('Beta')
  })
})
