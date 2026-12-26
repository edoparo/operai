/**
 * @vitest-environment jsdom
 *
 * WCAG 2.5.3 Label in Name on the Accounts page (specs/20261222-postforge, QE pass at a0ae8038; AC-7.11, design § a11y): a button
 * that shows a visible label and carries an `aria-label` must have an accessible name that CONTAINS the visible text, so that a
 * person who says what they see ("Change brand") reaches the control. axe reports it as `label-content-name-mismatch`.
 * Every account and brand action is checked in the active (English) catalog; the Italian catalog has the same shape
 * (`Cambia marchio` / `Cambia il marchio di …`) and fails the same way.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import SocialShell from '../components/SocialShell'
import { clearFlash } from '../lib/flash'
import { createAppRouter } from '../router'
import { accountView, accountsAnswer, brandView, brandsAnswer, fakeApi, meAnswer } from '../test-support/fakeApi'
import { strings } from '../strings'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))
vi.mock('../lib/navigate', () => ({ navigateTo: vi.fn() }))

beforeEach(() => {
  window.scrollTo = () => undefined
  apiFetch.mockReset()
  clearFlash()
})
afterEach(cleanup)

describe('Label in Name on the Accounts page (WCAG 2.5.3)', () => {
  it('every labelled button keeps its visible text inside its accessible name', async () => {
    apiFetch.mockImplementation(
      fakeApi({
        'GET /v1/me': () => meAnswer(),
        'GET /v1/accounts': () => accountsAnswer(accountView()),
        'GET /v1/brands': () => brandsAnswer(brandView({ id: 'brand_1', name: 'Bytes With Benefits' })),
      }),
    )
    const router = createAppRouter(undefined, SocialShell)
    router.update({ history: createMemoryHistory({ initialEntries: ['/accounts'] }) })
    render(<RouterProvider router={router} />)
    await screen.findByTestId('social-brands-table')
    await screen.findByRole('button', { name: new RegExp(strings.accounts.reconnect, 'i') })

    const offenders = screen
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-label'))
      .filter((button) => {
        const visible = (button.textContent ?? '').trim().toLowerCase()
        return visible.length > 0 && !(button.getAttribute('aria-label') ?? '').toLowerCase().includes(visible)
      })
      .map((button) => `"${(button.textContent ?? '').trim()}" -> aria-label "${button.getAttribute('aria-label')}"`)
    expect(offenders).toEqual([])
  })

  it('holds for the English catalog itself, for every aria-label builder that sits on a visible label', () => {
    const pairs: Array<[string, string]> = [
      [strings.accounts.reconnect, strings.accounts.reconnectAria('@x')],
      [strings.accounts.changeBrand, strings.accounts.changeBrandAria('@x')],
      [strings.accounts.disconnect, strings.accounts.disconnectAria('@x')],
      [strings.brands.rename, strings.brands.renameAria('X')],
      [strings.brands.archive, strings.brands.archiveAria('X')],
    ]
    for (const [visible, aria] of pairs)
      expect(aria.toLowerCase(), `"${aria}" must contain "${visible}"`).toContain(visible.toLowerCase())
  })
})
