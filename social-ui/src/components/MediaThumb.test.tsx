/**
 * @vitest-environment jsdom
 *
 * MediaThumb (design F10; AC-6.2, AC-6.4, AC-6.5): the placeholder without a thumbnail, the presigned bucket link as the only `src`,
 * and ONE re-read of `GET /v1/media/{id}/thumbnail` when the image fails (which is also how an expired 15-minute link shows itself:
 * lazy loading makes the failure happen exactly when the picture is wanted). A second failure, or an answer that says there is no
 * thumbnail, is the placeholder for the rest of the mount.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import MediaThumb from './MediaThumb'
import { fakeApi, problem } from '../test-support/fakeApi'
import type { FakeHandler } from '../test-support/fakeApi'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('shell/session', () => ({ apiFetch, getSocialApiBaseUrl: () => 'http://social-api.test' }))

beforeEach(() => {
  apiFetch.mockReset()
})
afterEach(cleanup)

const link = { url: 'https://bucket.test/a.jpg?sig=old', expiresAt: '2026-12-22T14:20:00.000Z' }
const fresh = { url: 'https://bucket.test/a.jpg?sig=new', expiresAt: '2026-12-22T14:40:00.000Z' }

const serve = (handler: FakeHandler) => apiFetch.mockImplementation(fakeApi({ 'GET /v1/media/m1/thumbnail': handler }))
const reads = () => apiFetch.mock.calls.length
const image = () => screen.queryByTestId('social-thumb') as HTMLImageElement | null
const placeholder = () => screen.queryByTestId('social-thumb-placeholder')

describe('MediaThumb', () => {
  it('shows the neutral placeholder with no link and asks the API for nothing (AC-6.2)', () => {
    render(<MediaThumb mediaId="m1" link={null} />)
    expect(placeholder()).not.toBeNull()
    expect(image()).toBeNull()
    expect(reads()).toBe(0)
  })

  it('shows the link it was given as the only src: lazy, no referrer, no alternative text (the caption carries the meaning)', () => {
    render(<MediaThumb mediaId="m1" link={link} />)
    const img = image()!
    expect(img.getAttribute('src')).toBe(link.url)
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(img.getAttribute('alt')).toBe('')
    expect(reads()).toBe(0)
  })

  it('on a failed image (an expired link) reads GET /thumbnail once and shows the picture again from the new link', async () => {
    serve(() => ({ status: 200, body: fresh }))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(image()?.getAttribute('src')).toBe(fresh.url))
    expect(reads()).toBe(1)
    expect(new URL(String(apiFetch.mock.calls[0][0])).pathname).toBe('/v1/media/m1/thumbnail')
  })

  it('shows the placeholder, not a broken image, while the new link is being read', async () => {
    let release: (answer: { status: number; body: unknown }) => void = () => undefined
    serve(() => new Promise((resolve) => (release = resolve)))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(placeholder()).not.toBeNull())
    expect(image()).toBeNull()
    release({ status: 200, body: fresh })
    await waitFor(() => expect(image()).not.toBeNull())
  })

  it('gives up for the rest of the mount when the new link fails too: one re-read, never a loop', async () => {
    serve(() => ({ status: 200, body: fresh }))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(image()?.getAttribute('src')).toBe(fresh.url))
    fireEvent.error(image()!)
    await waitFor(() => expect(placeholder()).not.toBeNull())
    expect(image()).toBeNull()
    expect(reads()).toBe(1)
  })

  it.each([
    ['thumbnail_not_stored', 404],
    ['media_not_found', 404],
    ['storage_unconfigured', 503],
    ['internal_error', 500],
  ])('shows the placeholder when the re-read answers %s (%i), without raising anything', async (code, status) => {
    serve(() => problem(status, code))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(placeholder()).not.toBeNull())
    expect(reads()).toBe(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the placeholder when the re-read cannot reach the server or answers something unreadable', async () => {
    apiFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(placeholder()).not.toBeNull())
    cleanup()
    serve(() => ({ status: 200, body: { nope: true } }))
    render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(placeholder()).not.toBeNull())
  })

  it('abandons a read in flight when it unmounts, so a late answer reaches nothing', async () => {
    let release: (answer: { status: number; body: unknown }) => void = () => undefined
    serve(() => new Promise((resolve) => (release = resolve)))
    const { unmount } = render(<MediaThumb mediaId="m1" link={link} />)
    fireEvent.error(image()!)
    await waitFor(() => expect(reads()).toBe(1))
    const signal = (apiFetch.mock.calls[0][1] as RequestInit).signal as AbortSignal
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
    release({ status: 200, body: fresh })
  })

  it('draws the larger size for the drawer', () => {
    render(<MediaThumb mediaId="m1" link={link} size="lg" />)
    expect(image()!.getAttribute('width')).toBe('96')
  })
})
