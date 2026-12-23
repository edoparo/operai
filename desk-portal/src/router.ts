/**
 * The portal's routes. A page is added as a child of `rootRoute` in `routeTree`, and with it a case in
 * router.test.tsx (AC-3.11: a route without one fails that test).
 */
import { createRootRoute, createRouter, type RouterHistory } from '@tanstack/react-router'
import { FailedView, NotFoundView, RootFailedView, RootStartingView, RootView, StartingView } from './components/views'

/** The frame, in each state the root itself can be in. */
export const rootOptions = {
  component: RootView,
  pendingComponent: RootStartingView,
  errorComponent: RootFailedView,
  notFoundComponent: NotFoundView,
}

export const rootRoute = createRootRoute(rootOptions)

export const routeTree = rootRoute

/** What every child route shows without saying so: these render inside the root's frame. */
export const routerDefaults = {
  defaultPendingComponent: StartingView,
  defaultErrorComponent: FailedView,
  defaultNotFoundComponent: NotFoundView,
}

export function createPortalRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history, ...routerDefaults })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createPortalRouter>
  }
}
