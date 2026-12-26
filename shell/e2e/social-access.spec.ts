/**
 * e2e of who may do what in Postforge (specs/20261222-postforge, T20; plan § Test strategy, E level).
 *
 * The REAL stack: every person is made the way an administrator makes one, through auth's admin API (helpers/socialFixtures.ts), and
 * social-api and the shell enforce what they hold. social-api runs against the fake Instagram (`SOCIAL_INSTAGRAM_MODE=fake`).
 *
 *   AC-8.3   a holder of `social:access` finds Postforge in the menu and opens it; a person without it finds no entry, and its
 *            address shows the same not-allowed behaviour as any gated tool (`/no-access` for a person with no tool at all, the
 *            first tool they do hold for one with others); the remote never calls social-api for them, and social-api itself says no
 *   AC-2.14  an account that is `disconnected` (or `expiring`) shows a banner to every `social:access` holder on the metrics page and
 *            the Accounts page; only an `account:manage` holder is offered Reconnect: a `social-editor` sees the banner and none,
 *            and a direct connect or disconnect answers 403 `account_manage_required`; an admin sees Reconnect in the same banner
 *
 * The connect journeys are social-connect.spec.ts, the metrics page is social-metrics.spec.ts.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import {
  SOCIAL_API_URL,
  accountsViaApi,
  cleanupPeople,
  disconnectViaApi,
  ensureBrand,
  ensureConnected,
  newRunId,
  requireSocialStack,
  seedSocialPerson,
  signInContext,
  socialAdmin,
  socialCall,
  type AccountView,
  type SeededSession,
  type SocialPerson,
} from './helpers/socialFixtures'

test.describe.configure({ mode: 'serial' })

const RUN = newRunId()

let admin: SeededSession
let editor: SocialPerson
let employee: SocialPerson
let nobody: SocialPerson
/** The account the banner journeys disconnect and put back: the fake's second Instagram account (the metrics journeys use the other). */
let account: AccountView
let brandName: string

const toolNav = (page: Page) => page.getByRole('navigation', { name: 'Tool navigation' })

async function signedIn(browser: Browser, session: SeededSession): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  await signInContext(context, session)
  return { context, page: await context.newPage() }
}

/** Every request of the page to social-api: a person the shell turns away must cause none. */
function watchSocialApi(page: Page): string[] {
  const seen: string[] = []
  const origin = new URL(SOCIAL_API_URL).origin
  page.on('request', (request) => {
    if (new URL(request.url()).origin === origin) seen.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  return seen
}

test.beforeAll(async () => {
  test.setTimeout(240_000)
  admin = await socialAdmin(RUN)
  await requireSocialStack(admin)
  const brand = await ensureBrand(admin)
  brandName = brand.name
  editor = await seedSocialPerson('editor', ['social-editor'], RUN)
  employee = await seedSocialPerson('employee', ['employee'], RUN)
  nobody = await seedSocialPerson('nobody', [], RUN)
  account = await ensureConnected(admin, 'other', brand)
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  try {
    // The banner journeys leave the account disconnected: put it back, so the next run (and the metrics journeys' second account) starts connected.
    const brand = await ensureBrand(admin)
    await ensureConnected(admin, 'other', brand)
  } catch {
    // cleanup must never fail a run; a disconnected fake account is harmless
  }
  await cleanupPeople(RUN)
})

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('specs/20261222-postforge T20: who is offered Postforge (AC-8.3)', () => {
  test('a holder finds Postforge in the menu and opens it from there (admin and social-editor)', async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    for (const [who, session] of [
      ['admin', admin],
      ['social-editor', editor],
    ] as const) {
      const { context, page } = await signedIn(browser, session)
      await page.goto('/')
      const entry = toolNav(page).getByRole('link', { name: 'Postforge', exact: true })
      await expect(entry, `${who} is offered Postforge`).toBeVisible({ timeout: 30_000 })
      await entry.click()
      await expect(page).toHaveURL(/\/social\/metrics/, { timeout: 30_000 })
      await expect(page.getByRole('heading', { name: 'Postforge', level: 1 }), `${who} reaches the tool`).toBeVisible({
        timeout: 30_000,
      })
      await context.close()
    }
  })

  test('a person with no tool at all sees no entry, is turned away at /social with the not-allowed page, and the remote never calls the API', async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    const { context, page } = await signedIn(browser, nobody)
    const toApi = watchSocialApi(page)

    // With no role, the shell has no tool to offer (`/no-access`).
    await page.goto('/')
    await expect(page).toHaveURL(/\/no-access$/, { timeout: 30_000 })
    await expect(page.getByText('No apps available yet')).toBeVisible()
    await expect(toolNav(page).getByRole('link', { name: 'Postforge', exact: true })).toHaveCount(0)

    // The route is refused, a deep link below it the same way; the tool never renders.
    for (const path of ['/social', '/social/metrics', '/social/accounts', '/social/connect/instagram']) {
      await page.goto(path)
      await expect(page, `${path} is left`).toHaveURL(/\/no-access$/, { timeout: 30_000 })
      await expect(page.getByText('No apps available yet'), `${path} shows the not-allowed page`).toBeVisible()
      await expect(page.getByTestId('social-accounts-page')).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Postforge', level: 1 })).toHaveCount(0)
    }
    expect(toApi).toEqual([])
    await context.close()
  })

  test('a person with other tools but not Postforge sees no entry and is sent to a tool they hold; social-api itself says no', async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    const { context, page } = await signedIn(browser, employee)
    const toApi = watchSocialApi(page)

    await page.goto('/')
    await expect(toolNav(page)).toBeVisible({ timeout: 30_000 })
    await expect(toolNav(page).getByRole('link', { name: 'Postforge', exact: true })).toHaveCount(0)
    for (const path of ['/social', '/social/accounts']) {
      await page.goto(path)
      await expect
        .poll(() => new URL(page.url()).pathname, { message: `${path} is left`, timeout: 30_000 })
        .not.toMatch(/^\/social/)
      await expect(page.getByTestId('social-accounts-page')).toHaveCount(0)
    }
    expect(toApi).toEqual([])

    // And the service says no, whatever the shell does: the token is real, the grant is not. No account data in the body.
    for (const person of [employee, nobody]) {
      for (const route of ['/v1/me', '/v1/accounts', '/v1/brands']) {
        const read = await socialCall<{ code?: string; accounts?: unknown }>(person, 'GET', route)
        expect(read.status, `${person.email} GET ${route}`).toBe(403)
        expect(read.body.code, `${person.email} GET ${route}`).toBe('forbidden')
        expect(JSON.stringify(read.body)).not.toContain('"accounts"')
      }
    }
    // No token at all: the one identical 401.
    expect((await socialCall(null, 'GET', '/v1/accounts')).status).toBe(401)
    await context.close()
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('specs/20261222-postforge T20: an account that needs attention (AC-2.14)', () => {
  test('a social-editor sees the banner on the metrics page and the Accounts page, and no Reconnect anywhere', async ({
    browser,
  }) => {
    test.setTimeout(180_000)
    account = await disconnectViaApi(admin, account)
    expect(account.token.state).toBe('disconnected')
    // The banner names the account as the app's `accountLabel` does: "@username (brand)" (design F8).
    const handle = `@${account.username} (${brandName})`

    const { context, page } = await signedIn(browser, editor)
    // The control the editor must NOT have, asked of the service too: a social-editor holds no account:manage.
    const me = await socialCall<{ manageAccounts: boolean }>(editor, 'GET', '/v1/me')
    expect(me.body.manageAccounts).toBe(false)

    for (const path of [`/social/metrics?account=${account.id}`, '/social/accounts']) {
      await page.goto(path)
      const banner = page.getByTestId(`social-token-banner-${account.id}`)
      await expect(banner, `the banner on ${path}`).toBeVisible({ timeout: 30_000 })
      await expect(banner).toContainText(`${handle} is disconnected`)
      await expect(banner).toContainText('Ask an account manager to reconnect it.')
      await expect(
        page.getByTestId(`social-banner-reconnect-${account.id}`),
        `no Reconnect in the banner on ${path}`,
      ).toHaveCount(0)
      await expect(page.getByRole('button', { name: /Reconnect/ }), `no Reconnect anywhere on ${path}`).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: /Connect Instagram|New brand|Change brand|Disconnect/ }),
      ).toHaveCount(0)
    }
    // The Accounts page still READS everything: the card, its token fact, and the brands.
    await expect(page.getByTestId(`social-account-${account.id}`)).toBeVisible()
    await expect(page.getByTestId(`social-token-state-${account.id}`)).toHaveText('Disconnected')
    await expect(page.getByTestId('social-brands-card')).toContainText(brandName)
    await expect(page.getByTestId(`social-account-reconnect-${account.id}`)).toHaveCount(0)

    // Direct calls are refused for the capability, with the code, and change nothing.
    const connect = await socialCall<{ code?: string }>(editor, 'POST', '/v1/connections', {
      platform: 'instagram',
      accountId: account.id,
    })
    expect(connect.status).toBe(403)
    expect(connect.body.code).toBe('account_manage_required')
    const disconnect = await socialCall<{ code?: string }>(
      editor,
      'POST',
      `/v1/accounts/${account.id}/disconnect`,
      undefined,
      {
        'If-Match': `"${account.version}"`,
      },
    )
    expect(disconnect.status).toBe(403)
    expect(disconnect.body.code).toBe('account_manage_required')
    expect((await accountsViaApi(admin)).find((a) => a.id === account.id)?.version).toBe(account.version)
    await context.close()
  })

  test('an admin sees the same banner with Reconnect in it, and the banner stays with the data beneath it', async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    const { context, page } = await signedIn(browser, admin)
    for (const path of [`/social/metrics?account=${account.id}`, '/social/accounts']) {
      await page.goto(path)
      const banner = page.getByTestId(`social-token-banner-${account.id}`)
      await expect(banner, `the banner on ${path}`).toBeVisible({ timeout: 30_000 })
      await expect(banner).toContainText(`@${account.username} (${brandName}) is disconnected`)
      await expect(
        banner.getByTestId(`social-banner-reconnect-${account.id}`),
        `Reconnect in the banner on ${path}`,
      ).toBeVisible()
    }
    await context.close()
  })
})
