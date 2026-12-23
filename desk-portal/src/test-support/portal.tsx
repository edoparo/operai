/** The portal as main.tsx builds it, at a given address, with projects-api answered by the test. */
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { LocaleProvider } from '../components/LocaleProvider'
import { SessionProvider } from '../components/SessionProvider'
import type { Me, PortalDesk } from '../lib/types'
import { createPortalRouter } from '../router'

export type Reply = Response | Error
type Handler = Reply | ((body: unknown) => Reply | Promise<Reply>)

export const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers })

export const problem = (status: number, code: string, headers?: Record<string, string>, extra: object = {}) =>
  reply(status, { code, ...extra }, headers)

export const ACME: PortalDesk = { id: 'desk-acme', name: 'Acme portal', acceptsTickets: true }
export const BETA: PortalDesk = { id: 'desk-beta', name: 'Beta app', acceptsTickets: true }
export const me = (...desks: PortalDesk[]): Me => ({
  email: 'ann@client.example',
  desks: desks.length ? desks : [ACME],
})

export const signedIn =
  (...desks: PortalDesk[]) =>
  () =>
    reply(200, me(...desks))
export const signedOut = () => problem(401, 'sign_in_required')

/**
 * `routes` is keyed `METHOD /path` (after `/portal/v1`) and may be changed while the test runs: that is how a
 * session ends or a desk closes. A request with no entry fails the test by name.
 */
export function fakeApi(routes: Record<string, Handler>) {
  const calls: { request: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      const request = `${init?.method ?? 'GET'} ${url.pathname.replace('/portal/v1', '')}`
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ request, body })
      const handler = routes[request]
      if (!handler) throw new Error(`no fake answer for ${request}`)
      const answer = await (typeof handler === 'function'
        ? handler(body)
        : handler instanceof Response
          ? handler.clone()
          : handler)
      if (answer instanceof Error) throw answer
      return answer
    }),
  )
  return { routes, calls, count: (request: string) => calls.filter((call) => call.request === request).length }
}

/** An answer the test lets go when it chooses. */
export function deferred() {
  let resolve!: (answer: Reply) => void
  const promise = new Promise<Reply>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/**
 * The portal's own header. jsdom also calls a page's heading area (`ToolLayout`'s `<header>`, inside `<main>`) a
 * banner, which a browser does not.
 */
export const frameHeader = () => screen.getAllByRole('banner').find((header) => !header.closest('main'))!

export function renderPortal(address = '/') {
  // jsdom has no layout; the router asks to scroll on every navigation.
  vi.stubGlobal('scrollTo', () => {})
  const router = createPortalRouter(createMemoryHistory({ initialEntries: [address] }))
  const view = render(
    <LocaleProvider>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </LocaleProvider>,
  )
  return { router, view, user: userEvent.setup() }
}
