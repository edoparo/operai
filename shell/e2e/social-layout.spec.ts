/**
 * e2e of the narrow layout of Postforge (specs/20261222-postforge, QE pass at a0ae8038; AC-7.11, design § responsive).
 *
 * At 360 px the media table scrolls inside its own region and NOTHING else may widen the page: the shell's `main` (the tool's scroll
 * container) must not scroll sideways. The table's "Not measured" dashes carry a `.visually-hidden` span (position: absolute) whose
 * containing block is outside the table's scroll region, so a span in a cell that is scrolled out of view still counts toward the
 * scrollable overflow of `main` and the page can be dragged sideways into an empty area (observed: scrollWidth 658 for a 291 px box).
 *
 * The REAL stack, one admin, the account the metrics journeys use; it needs a media with a dash in a column that is out of view at
 * 360 px (the fake's story has no saves: a dash). Read only: it changes nothing.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  cleanupPeople,
  ensureBrand,
  ensureConnected,
  newRunId,
  requireSocialStack,
  signInContext,
  socialAdmin,
  waitForMeasured,
  type AccountView,
  type SeededSession,
} from './helpers/socialFixtures'

test.describe.configure({ mode: 'serial' })

const RUN = newRunId()
let admin: SeededSession
let account: AccountView
let context: BrowserContext
let page: Page

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000)
  admin = await socialAdmin(RUN)
  await requireSocialStack(admin)
  account = await ensureConnected(admin, 'welldsagl', await ensureBrand(admin))
  await waitForMeasured(admin, account.id)
  context = await browser.newContext({ locale: 'en-US', viewport: { width: 360, height: 780 } })
  await signInContext(context, admin)
  page = await context.newPage()
})

test.afterAll(async () => {
  await context?.close()
  await cleanupPeople(RUN)
})

test.describe('specs/20261222-postforge QE: the metrics page at 360 px', () => {
  test('the page does not scroll sideways: only the table region does (AC-7.11)', async () => {
    await page.goto(`/social/metrics?account=${account.id}`)
    await expect(page.getByTestId('social-media-table')).toBeVisible({ timeout: 45_000 })
    // The dash cells are what widen it: make sure the page has some.
    await expect(page.getByText('Not measured', { exact: true }).first()).toBeAttached()
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement
      return { scrollWidth: main.scrollWidth, clientWidth: main.clientWidth }
    })
    expect(
      overflow.scrollWidth,
      `main scrolls sideways: scrollWidth ${overflow.scrollWidth} against a ${overflow.clientWidth} px box`,
    ).toBeLessThanOrEqual(overflow.clientWidth + 1)
  })

  // QE pass 2 (at d8e7577f): the same cause on the Accounts page. The brands table has `.visually-hidden` spans (the "Actions" header, the
  // "No actions available" cell of an archived brand) whose containing block is outside the table's scroll region, so once a brand name
  // makes the table wider than the region (a brand name is free text up to 80 characters: an unbroken
  // word of 20 or more characters does it; a name with spaces wraps and does not), `main` scrolls sideways into blank space (observed 500 px reachable at 360). The brands answer
  // is stubbed (the API has no delete route, so the page is not given real data of this shape): a 24-character single-word active brand and an
  // archived one, nothing is written.
  test('the Accounts page does not scroll sideways with a long brand name and an archived brand (AC-7.11)', async () => {
    const narrow = await context.newPage()
    await narrow.route(/\/v1\/brands(\?.*)?$/, async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as { brands: Array<Record<string, unknown>> }
      const base = body.brands[0] ?? {}
      body.brands = [
        { ...base, name: 'BytesWithBenefitsItalia24', archived: false },
        { ...base, id: 'qe-archived', name: 'Old brand', archived: true },
      ]
      await route.fulfill({ response, json: body })
    })
    await narrow.goto('/social/accounts')
    await expect(narrow.getByText('BytesWithBenefitsItalia24')).toBeVisible({ timeout: 45_000 })
    await expect(narrow.getByText('No actions available').first()).toBeAttached()
    const overflow = await narrow.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement
      return { scrollWidth: main.scrollWidth, clientWidth: main.clientWidth }
    })
    await narrow.close()
    expect(
      overflow.scrollWidth,
      `main scrolls sideways: scrollWidth ${overflow.scrollWidth} against a ${overflow.clientWidth} px box`,
    ).toBeLessThanOrEqual(overflow.clientWidth + 1)
  })
})
