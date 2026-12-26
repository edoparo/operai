/**
 * @vitest-environment jsdom
 *
 * useConnectStart (design F3, F5; AC-2.1, AC-2.9): the start of a connect or a reconnect. The browser is sent only to Instagram's
 * authorization page; a refused start says why in words and tells the page only what it must (a changed record: read again; a lost
 * permission: ask the frame), and an earlier error is gone while the next try is in flight.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { ApiError } from '../lib/api'
import { useConnectStart } from './useConnectStart'
import { strings } from '../strings'

const { startConnection, navigateTo } = vi.hoisted(() => ({ startConnection: vi.fn(), navigateTo: vi.fn() }))
vi.mock('../lib/connectionsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/connectionsApi')>()),
  startConnection,
}))
vi.mock('../lib/navigate', () => ({ navigateTo }))

const AUTHORIZE = 'https://www.instagram.com/oauth/authorize?client_id=1&state=s'

beforeEach(() => {
  startConnection.mockReset()
  navigateTo.mockReset()
})
afterEach(cleanup)

function setup() {
  const effects = { onStale: vi.fn(), onForbidden: vi.fn() }
  const hook = renderHook(() => useConnectStart(effects))
  return { ...hook, effects }
}

describe('a start that succeeds', () => {
  it('sends the browser to the authorization page and stays busy: the page is about to go away', async () => {
    startConnection.mockResolvedValue({ authorizeUrl: AUTHORIZE, expiresAt: 'x' })
    const { result, effects } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(startConnection).toHaveBeenCalledWith({ brandId: 'b1' })
    expect(navigateTo).toHaveBeenCalledWith(AUTHORIZE)
    expect(result.current.busy).toBe(true)
    expect(result.current.error).toBeNull()
    expect(effects.onStale).not.toHaveBeenCalled()
    expect(effects.onForbidden).not.toHaveBeenCalled()
  })

  it('is usable again when the browser restores the page from its cache (Back), and only then', async () => {
    startConnection.mockResolvedValue({ authorizeUrl: AUTHORIZE, expiresAt: 'x' })
    const { result } = setup()
    await act(() => result.current.start({ accountId: 'a1' }))
    act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false })))
    expect(result.current.busy).toBe(true)
    act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })))
    expect(result.current.busy).toBe(false)
  })
})

describe('the pageshow listener', () => {
  it('is added once and removed, the very same function, when the dialog unmounts (no listener left on window)', () => {
    const added = vi.spyOn(window, 'addEventListener')
    const removed = vi.spyOn(window, 'removeEventListener')
    const { unmount } = setup()
    const handlers = added.mock.calls.filter(([type]) => type === 'pageshow').map(([, handler]) => handler)
    expect(handlers).toHaveLength(1)
    expect(removed.mock.calls.filter(([type]) => type === 'pageshow')).toHaveLength(0)
    unmount()
    expect(removed.mock.calls.filter(([type]) => type === 'pageshow').map(([, handler]) => handler)).toEqual(handlers)
    added.mockRestore()
    removed.mockRestore()
  })
})

describe('an answer that is not Instagram’s authorization page (AC-2.1)', () => {
  it.each([
    ['another host', 'https://evil.example/oauth/authorize?x=1'],
    ['nothing', undefined],
  ])('%s: the browser stays, and the person reads a generic error, not a busy dialog', async (_name, authorizeUrl) => {
    startConnection.mockResolvedValue({ authorizeUrl, expiresAt: 'x' })
    const { result, effects } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(navigateTo).not.toHaveBeenCalled()
    expect(result.current.busy).toBe(false)
    expect(result.current.error).toBe(strings.common.unknownError)
    expect(effects.onStale).not.toHaveBeenCalled()
    expect(effects.onForbidden).not.toHaveBeenCalled()
  })
})

describe('a start that is refused', () => {
  const refuse = (status: number, code: string) =>
    startConnection.mockRejectedValue(new ApiError({ status, title: 'x', code }))

  it('a changed or archived brand: says so, asks the page to read again, and nothing else', async () => {
    refuse(422, 'brand_archived')
    const { result, effects } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(result.current.error).toBe(strings.problem.brand_archived)
    expect(result.current.busy).toBe(false)
    expect(effects.onStale).toHaveBeenCalledTimes(1)
    expect(effects.onForbidden).not.toHaveBeenCalled()
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('a lost permission: says so and tells the frame, and nothing else', async () => {
    refuse(403, 'account_manage_required')
    const { result, effects } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(result.current.error).toBe(strings.accounts.noPermission)
    expect(effects.onForbidden).toHaveBeenCalledTimes(1)
    expect(effects.onStale).not.toHaveBeenCalled()
  })

  it('Instagram not set up (AC-2.9): says so and tells the page nothing', async () => {
    refuse(503, 'oauth_not_configured')
    const { result, effects } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(result.current.error).toBe(strings.problem.oauth_not_configured)
    expect(result.current.busy).toBe(false)
    expect(effects.onStale).not.toHaveBeenCalled()
    expect(effects.onForbidden).not.toHaveBeenCalled()
  })

  it('clears the error of the last try while the next one is in flight', async () => {
    refuse(503, 'oauth_not_configured')
    const { result } = setup()
    await act(() => result.current.start({ brandId: 'b1' }))
    expect(result.current.error).not.toBeNull()
    let release: (answer: { authorizeUrl: string; expiresAt: string }) => void = () => undefined
    startConnection.mockReturnValue(new Promise((resolve) => (release = resolve)))
    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.start({ brandId: 'b1' })
    })
    expect(result.current.error).toBeNull()
    expect(result.current.busy).toBe(true)
    await act(async () => {
      release({ authorizeUrl: AUTHORIZE, expiresAt: 'x' })
      await pending
    })
    expect(navigateTo).toHaveBeenCalledWith(AUTHORIZE)
  })
})
