/**
 * @vitest-environment jsdom
 *
 * Header — the calendar button (specs/20261126-meeting-scheduling, T51, AC-8.1; moved from the user menu
 * 2026-12-17): a link to `/meetings/calendar`, shown only to holders of `meetings:access`. The other header pieces
 * have their own tests and are stubbed here.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSyncExternalStore } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import type { PermissionsResult } from '../lib/session'

const { usePermissions } = vi.hoisted(() => ({ usePermissions: vi.fn() }))
vi.mock('../lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/session')>()),
  usePermissions,
  useSession: () => ({ data: null }),
}))
vi.mock('./Bell', () => ({ default: () => null }))
vi.mock('./ThemeToggle', () => ({ default: () => null }))
vi.mock('./LogoMenu', () => ({ default: () => null }))

import Header from './Header'

const permissionsWith = (apps: string[]): PermissionsResult => ({ epoch: 1, apps, roles: [], departments: [], permissions: [] })

async function renderHeader() {
  const rootRoute = createRootRoute({ component: () => <><Header /><span data-testid="ready" /></> })
  render(<RouterProvider router={createRouter({ routeTree: rootRoute })} />)
  await screen.findByTestId('ready')
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Header calendar button', () => {
  it('links to the Calendar page for a holder of meetings:access, named for assistive tech', async () => {
    usePermissions.mockReturnValue(permissionsWith(['meetings']))
    await renderHeader()
    const link = screen.getByRole('link', { name: 'Calendar' })
    expect(link.getAttribute('href')).toBe('/meetings/calendar')
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('is absent without meetings:access, and while permissions are still resolving', async () => {
    usePermissions.mockReturnValue(permissionsWith(['estimai', 'crm']))
    await renderHeader()
    expect(screen.queryByTestId('header-calendar')).toBeNull()
    cleanup()
    usePermissions.mockReturnValue(permissionsWith([]))
    await renderHeader()
    expect(screen.queryByTestId('header-calendar')).toBeNull()
  })

  it('appears when permissions resolve after the first render', async () => {
    let current = permissionsWith([])
    const listeners = new Set<() => void>()
    usePermissions.mockImplementation(() =>
      useSyncExternalStore(
        (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        () => current,
      ),
    )
    await renderHeader()
    expect(screen.queryByTestId('header-calendar')).toBeNull()
    act(() => {
      current = permissionsWith(['meetings'])
      listeners.forEach((listener) => listener())
    })
    expect((await screen.findByTestId('header-calendar')).getAttribute('href')).toBe('/meetings/calendar')
  })
})
