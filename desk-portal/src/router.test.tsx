// @vitest-environment jsdom
/**
 * AC-3.11: every page and every state of the portal shows "Service desk by wellD" and one link to wellD's privacy
 * notice; AC-3.10: no page shows an Operai navigation, name or link. A route added to the tree without a case here
 * fails, so a later page cannot be shipped without being held to both.
 */
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from './components/LocaleProvider'
import { SessionProvider } from './components/SessionProvider'
import { LOCALE_STORAGE_KEY } from './lib/locale'
import { createPortalRouter, rootOptions, routerDefaults } from './router'
import { catalogs } from './strings'
import { ACME, BETA, fakeApi, frameHeader, problem, reply, signedIn, signedOut } from './test-support/portal'
import { summary, ticket } from './test-support/tickets'

const PRIVACY = 'https://privacy.test/notice'

/** For every route id of the tree: an address, who is there, and the page's heading once it is shown. */
type RouteCase = { address: string; me: () => Response; heading: (words: Words) => string; level?: 2 }
const ROUTE_CASES: Record<string, RouteCase> = {
  __root__: { address: '/', me: signedOut, heading: (words) => words.signIn.title },
  '/sign-in': { address: '/sign-in', me: signedOut, heading: (words) => words.signIn.title },
  '/guest': { address: `/d/${ACME.id}`, me: signedIn(ACME, BETA), heading: () => ACME.name },
  '/guest/': { address: '/', me: signedIn(), heading: () => ACME.name },
  '/guest/d/$deskId': { address: `/d/${BETA.id}`, me: signedIn(ACME, BETA), heading: () => BETA.name },
  '/guest/d/$deskId/new': {
    address: `/d/${ACME.id}/new`,
    me: signedIn(),
    heading: (words) => words.tickets.newTicket,
    level: 2,
  },
  '/guest/d/$deskId/t/$ticketId': {
    address: `/d/${ACME.id}/t/tk-1`,
    me: signedIn(),
    heading: () => 'The export fails',
    level: 2,
  },
}

/** What the desk pages read besides `/me`. */
const TICKETS = {
  [`GET /desks/${ACME.id}/tickets`]: () => reply(200, { items: [summary()], nextCursor: null }),
  [`GET /desks/${ACME.id}/tickets/tk-1`]: () => reply(200, ticket()),
}

// jsdom has no layout; the router asks to scroll on every navigation.
beforeEach(() => vi.stubGlobal('scrollTo', () => {}))

const history = (address: string) => createMemoryHistory({ initialEntries: [address] })

const mount = (router: ReactNode) =>
  render(
    <LocaleProvider>
      <SessionProvider>{router}</SessionProvider>
    </LocaleProvider>,
  )

const h1 = (name: string) => screen.findByRole('heading', { level: 1, name })
/** The portal at an address, with `/me` answered. */
const at = (address: string, me: () => Response) => () => {
  fakeApi({ 'GET /me': me, ...TICKETS })
  return <RouterProvider router={createPortalRouter(history(address))} />
}

/** A root as the portal builds it, with a page the portal does not have, to reach the states a page can be in. */
function withPage(page: { loader: () => unknown }) {
  const root = createRootRoute(rootOptions)
  const child = createRoute({
    getParentRoute: () => root,
    path: '/page',
    component: () => <p>page content</p>,
    ...page,
  })
  return createRouter({
    routeTree: root.addChildren([child]),
    history: history('/page'),
    ...routerDefaults,
    defaultPendingMs: 0,
  })
}

const failing = () => {
  throw new Error('secret-detail')
}

type Words = (typeof catalogs)['en']
type State = [name: string, open: () => ReactNode, shown: (words: Words) => unknown]

/** A state reached without asking who is there. */
const quiet = (open: () => ReactNode) => () => {
  fakeApi({ 'GET /me': signedOut })
  return open()
}

const STATES: State[] = [
  ...Object.entries(ROUTE_CASES).map<State>(([id, route]) => [
    `route ${id}`,
    at(route.address, route.me),
    (words) => screen.findByRole('heading', { level: route.level ?? 1, name: route.heading(words) }),
  ]),
  [
    'an address that does not exist',
    quiet(() => <RouterProvider router={createPortalRouter(history('/no/such/page'))} />),
    (words) => h1(words.states.notFound),
  ],
  ['no access to any desk', at('/', () => problem(403, 'no_desk')), (words) => h1(words.desks.noAccess)],
  ['a desk that is not the guest’s', at('/d/other', signedIn()), (words) => h1(words.desks.unavailable)],
  [
    'who is there cannot be read',
    at('/', () => problem(500, 'internal')),
    (words) => screen.findByText(words.states.loadFailed),
  ],
  [
    'who is there is not known yet',
    () => {
      fakeApi({ 'GET /me': () => new Promise<Response>(() => {}) })
      return <RouterProvider router={createPortalRouter(history('/'))} />
    },
    (words) => screen.findByText(words.states.loading),
  ],
  [
    'signed in, with an address too long for the header',
    at('/', () => reply(200, { email: `${'a'.repeat(64)}@client.example`, desks: [ACME, BETA] })),
    () => h1(ACME.name),
  ],
  [
    'a page that is loading',
    quiet(() => <RouterProvider router={withPage({ loader: () => new Promise(() => {}) })} />),
    (words) => screen.findByText(words.states.loading),
  ],
  [
    'a page that failed',
    quiet(() => <RouterProvider router={withPage({ loader: failing })} />),
    (words) => screen.findByText(words.states.loadFailed),
  ],
  [
    'the portal itself loading',
    quiet(() => {
      const root = createRootRoute({ ...rootOptions, loader: () => new Promise(() => {}) })
      const router = createRouter({ routeTree: root, history: history('/'), ...routerDefaults, defaultPendingMs: 0 })
      return <RouterProvider router={router} />
    }),
    (words) => screen.findByText(words.states.loading),
  ],
  [
    'the portal itself failed',
    quiet(() => {
      const root = createRootRoute({ ...rootOptions, loader: failing })
      return <RouterProvider router={createRouter({ routeTree: root, history: history('/'), ...routerDefaults })} />
    }),
    (words) => screen.findByText(words.states.loadFailed),
  ],
]

it('has a case for every route', () => {
  const router = createPortalRouter(history('/'))
  expect(Object.keys(router.routesById).sort()).toEqual(Object.keys(ROUTE_CASES).sort())
})

describe.each(['en', 'it'] as const)('in %s', (locale) => {
  const words = catalogs[locale]

  it.each(STATES)('%s shows the name, the privacy link and nothing of Operai', async (_name, open, shown) => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    mount(open())

    await screen.findByRole('contentinfo')
    await shown(words)
    const header = frameHeader()

    expect(within(header).getByText('Service desk by wellD')).toBeTruthy()
    const privacy = within(screen.getByRole('contentinfo')).getByRole<HTMLAnchorElement>('link', {
      name: `${words.frame.privacyNotice} ${words.frame.opensInNewTab}`,
    })
    expect(privacy.getAttribute('href')).toBe(PRIVACY)
    expect(privacy.getAttribute('target')).toBe('_blank')
    expect(privacy.getAttribute('rel')).toBe('noreferrer')

    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(links.filter((href) => href === PRIVACY)).toHaveLength(1)
    // Only the portal's own addresses.
    expect(
      links.filter(
        (href) =>
          href !== PRIVACY && !/^(\/|\/d\/[\w-]+(\?state=done|\/new|\/t\/[\w-]+)?|#portal-main)$/.test(href ?? ''),
      ),
    ).toEqual([])
    expect(document.body.textContent).not.toMatch(/operai|secret-detail/i)

    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getAllByRole('banner').filter((element) => !element.closest('main'))).toHaveLength(1)
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1)
  })
})

describe('the frame', () => {
  // A page that takes no focus of its own, so the order is the frame's.
  const plainPage = () => withPage({ loader: () => null })
  beforeEach(() => {
    fakeApi({ 'GET /me': signedOut })
  })

  it('is reached with the keyboard in the order skip link, language, privacy link', async () => {
    mount(<RouterProvider router={plainPage()} />)
    await screen.findByText('page content')
    const user = userEvent.setup()
    await user.tab()
    expect(document.activeElement?.textContent).toBe('Skip to content')
    await user.tab()
    expect(document.activeElement?.textContent).toBe('Italiano')
    await user.tab()
    expect(document.activeElement?.textContent).toContain('Privacy notice')
  })

  it('skips to the content without adding to the address', async () => {
    const router = plainPage()
    mount(<RouterProvider router={router} />)
    await userEvent.click(await screen.findByRole('link', { name: 'Skip to content' }))
    expect(document.activeElement).toBe(screen.getByRole('main'))
    expect(router.state.location.href).toBe('/page')
  })

  it('switches the language in place, naming the other one in its own language', async () => {
    mount(<RouterProvider router={plainPage()} />)
    const button = await screen.findByRole('button', { name: 'Italiano' })
    expect(button.getAttribute('lang')).toBe('it')

    await userEvent.click(button)

    expect(screen.getByRole('button', { name: 'English' }).getAttribute('lang')).toBe('en')
    expect(document.documentElement.lang).toBe('it')
    expect(screen.getByRole('link', { name: /Informativa sulla privacy/ })).toBeTruthy()
  })

  it('leads from an unknown address back to the desks, moving focus to the heading first', async () => {
    const router = createPortalRouter(history('/nowhere'))
    mount(<RouterProvider router={router} />)
    const heading = await screen.findByRole('heading', { level: 1, name: 'Page not found' })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    const back = screen.getByRole('link', { name: 'Go to your desks' })
    expect(back.getAttribute('href')).toBe('/')
    await userEvent.click(back)
    // Signed out here, so the desks' address leads on to sign-in.
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
  })

  it('is reached in the order skip link, desk menu, language, sign out, for a guest with two desks', async () => {
    fakeApi({ 'GET /me': signedIn(ACME, BETA) })
    mount(<RouterProvider router={plainPage()} />)
    await screen.findByRole('button', { name: 'Sign out' })
    const user = userEvent.setup()
    const reached: (string | null | undefined)[] = []
    for (let step = 0; step < 4; step += 1) {
      await user.tab()
      reached.push(document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
    }
    expect(reached).toEqual(['Skip to content', 'Change desk', 'Italiano', 'Sign out'])
  })

  it('tries a failed page again', async () => {
    let calls = 0
    mount(
      <RouterProvider
        router={withPage({
          loader: () => {
            calls += 1
            if (calls === 1) failing()
            return null
          },
        })}
      />,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('page content')).toBeTruthy()
  })
})
