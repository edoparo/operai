import { createRootRoute, createRoute, createRouter, Outlet, redirect } from '@tanstack/react-router'
import type { RouteComponent } from '@tanstack/react-router'
import AccountsPage from './pages/AccountsPage'
import ConnectReturnPage from './pages/ConnectReturnPage'
import MetricsPage from './pages/MetricsPage'
import NotFoundPage from './pages/NotFoundPage'

/**
 * social-ui's inner router (specs/20261222-postforge), basepath `/social` — the shell mounts this remote at its gated
 * `/social/$` route (task T18):
 *
 *   /social                    redirects to /social/metrics (`?account=` kept)
 *   /social/metrics            `?account=<id>&period=30|60|90|365` (the type filter is not in the address)
 *   /social/accounts           brands and accounts (T15)
 *
 *   /social/connect/instagram  the OAuth return (T15): not a tab; its query is read by the page and the route keeps none
 *
 * The routes below are relative to the basepath. Any other path is the
 * not-found panel (design S6). No auth guard and no chrome (ADR 20260709-suite-frontend-module-federation). `Root` is the
 * layout seam: App.tsx passes `SocialShell`; tests may render a page under a bare `<Outlet/>`.
 */

/** The search parameters of the Metrics page that the frame carries. */
export type MetricsSearch = { account?: string; period?: unknown }

/**
 * `?account=` is kept only as a non-empty string; whether it names an account is the page's to decide (design F7). `?period=` is
 * kept as the router parsed it (a number, a string, a repeated parameter's array): which value it is, and whether the address
 * must be corrected, is `readPeriod`'s, because the page has to know the address WAS wrong to rewrite it (design F7c, R-D18).
 */
export const validateMetricsSearch = (raw: Record<string, unknown>): MetricsSearch => ({
  account: typeof raw.account === 'string' && raw.account !== '' ? raw.account : undefined,
  period: raw.period,
})

export function createAppRouter(basepath?: string, Root: RouteComponent = Outlet) {
  const rootRoute = createRootRoute({ component: Root })

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: validateMetricsSearch,
    beforeLoad: ({ search }) => {
      throw redirect({ to: '/metrics', search: { account: search.account, period: search.period }, replace: true })
    },
  })
  const metricsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/metrics',
    validateSearch: validateMetricsSearch,
    component: MetricsPage,
  })
  const accountsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/accounts',
    component: AccountsPage,
  })

  const connectReturnRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/connect/instagram',
    // The route keeps NO search: `code` and `state` are single-use secrets of one person's flow, and the router must never carry
    // them in its state or its links (AC-2.8). The page reads them from the address itself, once (`lib/returnQuery.ts`).
    validateSearch: (): Record<string, never> => ({}),
    component: ConnectReturnPage,
  })

  const routeTree = rootRoute.addChildren([indexRoute, metricsRoute, accountsRoute, connectReturnRoute])

  return createRouter({ routeTree, basepath, defaultNotFoundComponent: NotFoundPage })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
