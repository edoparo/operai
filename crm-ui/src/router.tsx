import { createRootRoute, createRoute, createRouter, Outlet, redirect } from '@tanstack/react-router'
import type { RouteComponent } from '@tanstack/react-router'
import type { WizardStep } from './components/offerWizard/steps'
import { ENTITIES } from './lib/types'
import { DEAL_CATEGORIES, type DealCategory, type DealKind, type Entity } from './lib/types'
import CompaniesPage from './pages/CompaniesPage'
import CompanyDetailPage from './pages/CompanyDetailPage'
import ContactDetailPage from './pages/ContactDetailPage'
import ContactsPage from './pages/ContactsPage'
import DealDetailPage from './pages/DealDetailPage'
import NotFoundPage from './pages/NotFoundPage'
import OfferWizardPage from './pages/OfferWizardPage'
import PipelinePage from './pages/PipelinePage'
import SettingsPage from './pages/SettingsPage'
import TasksPage from './pages/TasksPage'
import { TemplateEditPage, TemplateNewPage } from './pages/TemplateEditorPage'

/** The wizard's address: `?step=` (the step shown), and `?kind=&offer=` when it was opened to edit or revise an offer that needs a template first. */
export type OfferWizardSearch = { step?: WizardStep; kind?: 'edit' | 'revision'; offer?: string }

const WIZARD_STEPS: readonly string[] = ['template', 'client', 'scope', 'conditions', 'costs', 'annexes', 'preview']

const offerWizardSearch = (search: Record<string, unknown>): OfferWizardSearch => ({
  ...(typeof search['step'] === 'string' && WIZARD_STEPS.includes(search['step'])
    ? { step: search['step'] as WizardStep }
    : {}),
  ...((search['kind'] === 'edit' || search['kind'] === 'revision') && typeof search['offer'] === 'string' && search['offer'] !== ''
    ? { kind: search['kind'], offer: search['offer'] }
    : {}),
})

/**
 * The pipeline's filters, kept in its address so the browser's back from a deal (and a reload, or a shared link)
 * shows the board as it was filtered. Absent = the filter's default; `owner=all` = everyone's deals (absent = the
 * default owner, Mine for a person who manages deals). `companyName` only labels the picker; `company` filters.
 */
export type PipelineSearch = {
  entity?: Entity
  company?: string
  companyName?: string
  owner?: string
  kind?: DealKind
  category?: DealCategory
  year?: number
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max ? value : undefined

export const pipelineSearch = (search: Record<string, unknown>): PipelineSearch => {
  const company = text(search['company'], 64)
  const owner = text(search['owner'], 64)
  // A router may hand back a numeric-looking value as a number or as a string.
  const year = Number(search['year'])
  return {
    ...(ENTITIES.includes(search['entity'] as Entity) ? { entity: search['entity'] as Entity } : {}),
    ...(company ? { company, companyName: text(search['companyName'], 200) ?? company } : {}),
    ...(owner ? { owner } : {}),
    ...(search['kind'] === 'tender' || search['kind'] === 'standard' ? { kind: search['kind'] } : {}),
    ...(DEAL_CATEGORIES.includes(search['category'] as DealCategory) ? { category: search['category'] as DealCategory } : {}),
    ...(Number.isInteger(year) && year >= 2000 && year <= 2100 ? { year } : {}),
  }
}

/**
 * crm-ui's inner router (specs/20261101-crm plan.md § UI), basepath `/crm`:
 *
 *   /companies          Companies list         /contacts/$id   Contact detail
 *   /companies/$id      Company detail         /pipeline       Pipeline board (?entity=&company=&owner=&kind=&category=&year=)
 *   /contacts           Contacts list          /deals/$id      Deal detail
 *   /deals/$id/offer    Offer wizard (?step=, ?kind=&offer=)
 *   /tasks              Tasks                  /settings       Settings (deal:manage)
 *                                              /settings/templates/new/$entity  New offer template
 *                                              /settings/templates/$templateId  Offer template editor
 *                                              /               → /companies
 *
 * No auth guard and no chrome (ADR 20260709-suite-frontend-module-federation). `Root` is the layout seam: App.tsx
 * passes `CrmShell`; tests may render a page under a bare `<Outlet/>`.
 */
export function createAppRouter(basepath?: string, Root: RouteComponent = Outlet) {
  const rootRoute = createRootRoute({ component: Root })

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/companies' })
    },
  })
  const companiesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/companies', component: CompaniesPage })
  const companyRoute = createRoute({ getParentRoute: () => rootRoute, path: '/companies/$id', component: CompanyDetailPage })
  const contactsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/contacts', component: ContactsPage })
  const contactRoute = createRoute({ getParentRoute: () => rootRoute, path: '/contacts/$id', component: ContactDetailPage })
  const pipelineRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pipeline',
    component: PipelinePage,
    validateSearch: pipelineSearch,
  })
  const dealRoute = createRoute({ getParentRoute: () => rootRoute, path: '/deals/$id', component: DealDetailPage })
  const offerRoute = createRoute({ getParentRoute: () => rootRoute, path: '/deals/$id/offer',
    component: OfferWizardPage,
    validateSearch: offerWizardSearch,
  })
  const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: SettingsPage })
  const templateNewRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/templates/new/$entity',
    component: TemplateNewPage,
  })
  const templateRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/templates/$templateId',
    component: TemplateEditPage,
  })
  const tasksRoute = createRoute({ getParentRoute: () => rootRoute, path: '/tasks', component: TasksPage })

  const routeTree = rootRoute.addChildren([
    indexRoute,
    companiesRoute,
    companyRoute,
    contactsRoute,
    contactRoute,
    pipelineRoute,
    dealRoute,
    offerRoute,
    tasksRoute,
    settingsRoute,
    templateNewRoute,
    templateRoute,
  ])

  return createRouter({ routeTree, basepath, defaultNotFoundComponent: NotFoundPage })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
  /** What a navigation to the deal after generating an offer carries, for the deal page's confirmation. */
  interface HistoryState {
    generated?: string
    proposePrompt?: boolean
  }
}
