/**
 * @vitest-environment jsdom
 *
 * Deal categories (2026-12-22, owner): consulting (default), training or licence. A create sends the category only
 * when it is not consulting; an edit only when it changed; the server's `estimate_linked` lands on the category field;
 * an edit of a deal from a server that predates the category neither shows nor sends it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import DealFormDialog from './DealFormDialog'
import { ScopeContext } from '../hooks/scopeContext'
import { ADA, fakeApi, problemAnswer } from '../test-support/fakeApi'
import type { FakeHandler } from '../test-support/fakeApi'
import type { Deal } from '../lib/types'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({
  apiFetch,
  getCrmApiBaseUrl: () => 'http://crm-api.test',
  getAuthBaseUrl: () => 'http://auth.test',
  useSession: () => ({ data: { user: { id: 'u-ada' } } }),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const DEAL = {
  id: 'd1',
  title: 'Kotlin course',
  company: { id: 'c1', name: 'Acme SA' },
  entity: 'welld_ch',
  currency: 'CHF',
  amountCents: null,
  owner: ADA,
  version: 4,
  expectedCloseDate: null,
  source: null,
  sourceDetail: null,
  kind: 'standard',
  submissionDeadline: null,
  category: 'consulting',
} as unknown as Deal

const withScope = (node: ReactElement) => (
  <ScopeContext.Provider value={{ deal: ['welld_ch'], canErase: false }}>{node}</ScopeContext.Provider>
)
const sent = (method: 'POST' | 'PATCH') => {
  const call = apiFetch.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === method)
  return call ? (JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>) : null
}
const category = () => screen.getByTestId('crm-deal-form-category').querySelector('select')!
const submit = () => userEvent.click(screen.getByTestId('crm-deal-form-submit'))

const create = () => {
  apiFetch.mockImplementation(fakeApi({ 'POST /deals': () => ({ status: 201, body: DEAL }) }))
  const onSaved = vi.fn()
  render(
    withScope(
      <DealFormDialog
        company={{ id: 'c1', name: 'Acme SA', entity: 'welld_ch' }}
        onSaved={onSaved}
        onCancel={() => undefined}
        onStale={() => undefined}
      />,
    ),
  )
  return onSaved
}
const fill = async () => {
  await userEvent.type(screen.getByTestId('crm-deal-form-title').querySelector('input')!, DEAL.title)
  fireEvent.change(screen.getByTestId('crm-deal-form-currency').querySelector('select')!, { target: { value: 'CHF' } })
}
const edit = (deal: Deal, routes: Record<string, FakeHandler> = {}) => {
  apiFetch.mockImplementation(
    fakeApi({ 'PATCH /deals/d1': () => ({ status: 200, body: { ...deal, version: 5 } }), ...routes }),
  )
  const onSaved = vi.fn()
  render(
    withScope(<DealFormDialog deal={deal} onSaved={onSaved} onCancel={() => undefined} onStale={() => undefined} />),
  )
  return onSaved
}

describe('the category, on create', () => {
  it('defaults to consulting and is not sent', async () => {
    const onSaved = create()
    expect(category().value).toBe('consulting')
    await fill()
    await submit()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent('POST')).not.toHaveProperty('category')
  })

  it('sends training when chosen', async () => {
    const onSaved = create()
    await fill()
    fireEvent.change(category(), { target: { value: 'training' } })
    await submit()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent('POST')).toMatchObject({ category: 'training' })
  })
})

describe('the category, on edit', () => {
  it('sends it only when it changed', async () => {
    const onSaved = edit(DEAL)
    fireEvent.change(category(), { target: { value: 'licence' } })
    await submit()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent('PATCH')).toMatchObject({ category: 'licence' })
  })

  it('shows the estimate_linked refusal on the category field', async () => {
    edit(DEAL, {
      'PATCH /deals/d1': () =>
        problemAnswer(409, 'estimate_linked', { detail: 'Unlink the estimate first' }),
    })
    fireEvent.change(category(), { target: { value: 'training' } })
    await submit()
    expect(await screen.findByText('Unlink the estimate first')).toBeTruthy()
    expect(category().getAttribute('aria-invalid')).toBe('true')
  })

  it('is neither shown nor sent for a deal from a server that predates it', async () => {
    const old: Partial<Deal> = { ...DEAL }
    delete old.category
    const onSaved = edit(old as Deal)
    expect(screen.queryByTestId('crm-deal-form-category')).toBeNull()
    await userEvent.type(screen.getByTestId('crm-deal-form-title').querySelector('input')!, '!')
    await submit()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent('PATCH')).not.toHaveProperty('category')
  })
})
