/**
 * e2e of connecting an Instagram account (specs/20261222-postforge, T20; plan § Test strategy, E level), through the REAL shell,
 * social-ui and social-api, against the FAKE Instagram (`SOCIAL_INSTAGRAM_MODE=fake`, loopback :4999): its authorize page offers
 * four buttons, "allow as welldsagl", "allow as another account", "allow as non-tester" and "cancel", and every one of them
 * sends the browser back to Operai the way Instagram would.
 *
 *   AC-2.1  Connect Instagram sends the browser to Instagram's authorization page, asking for exactly the two permissions
 *   AC-2.2  consent returns to Operai, the account exists (username, Instagram id, brand, `connected`, ~60-day expiry) and the
 *           Accounts page confirms it
 *   AC-2.4  Reconnect, signed in as another Instagram account: refused (`account_mismatch`), the panel names @welldsagl, the
 *           account is unchanged and none is made for the other
 *   AC-2.5  cancelling at Instagram: nothing stored, the page says the account was not connected
 *   AC-2.6  an Instagram account that is not a tester: nothing stored, `instagram_refused`, the sentence about adding a tester
 *
 * The seam, stated plainly: in fake mode social-api answers an authorize URL on the FAKE's origin, and social-ui (design F3) sends
 * the browser only to `https://www.instagram.com/oauth/authorize?…`. So the journey asks the browser for exactly what a person's
 * browser would do in production: the answer of `POST /v1/connections` is rewritten to the www address (same path and query), and
 * the browser's navigation to that address is answered with a redirect to the fake's authorize page (same path and query).
 * Everything else, the dialog, the click, the return, the completion and the page that follows, is the real thing.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  E2E_BRAND_NAME,
  FAKE_INSTAGRAM_URL,
  FAKE_PERSONAS,
  SOCIAL_API_URL,
  accountOf,
  accountsViaApi,
  cleanupPeople,
  ensureBrand,
  fakeCalls,
  newRunId,
  requireSocialStack,
  signInContext,
  socialAdmin,
  type AccountView,
  type SeededSession,
} from './helpers/socialFixtures'

test.describe.configure({ mode: 'serial' })

const RUN = newRunId()
const FAKE = new URL(FAKE_INSTAGRAM_URL)
const API_ORIGIN = new URL(SOCIAL_API_URL).origin

let admin: SeededSession
let shellOrigin: string
let context: BrowserContext
let page: Page
/** The authorize URLs the browser asked Instagram for, in order (query strings are not logged anywhere else). */
let authorizeRequests: URL[] = []
/** What was stored before the journeys: the first one's expectation depends on whether welldsagl was connected by an earlier run. */
let beforeWelldsagl: AccountView | undefined
let beforeOther: AccountView | undefined

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000)
  shellOrigin = new URL(test.info().project.use.baseURL ?? 'http://localhost:5173').origin
  admin = await socialAdmin(RUN)
  await requireSocialStack(admin)
  await ensureBrand(admin)
  beforeWelldsagl = await accountOf(admin, 'welldsagl')
  beforeOther = await accountOf(admin, 'other')

  context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  await signInContext(context, admin)

  // The answer of "start a connect": the address social-ui is willing to navigate to (see the header).
  await context.route(
    (url) => url.origin === API_ORIGIN && url.pathname === '/v1/connections',
    async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      const response = await route.fetch()
      const body = (await response.json().catch(() => null)) as { authorizeUrl?: string } | null
      if (response.status() === 201 && body?.authorizeUrl && new URL(body.authorizeUrl).origin === FAKE.origin) {
        const real = new URL(body.authorizeUrl)
        body.authorizeUrl = `https://www.instagram.com${real.pathname}${real.search}`
      }
      return route.fulfill({ response, json: body })
    },
  )
  // The browser's navigation to Instagram: recorded, and sent on to the fake's authorize page.
  await context.route('https://www.instagram.com/**', (route) => {
    const asked = new URL(route.request().url())
    authorizeRequests.push(asked)
    return route.fulfill({ status: 302, headers: { location: `${FAKE.origin}${asked.pathname}${asked.search}` } })
  })
  page = await context.newPage()
})

test.afterAll(async () => {
  await context?.close()
  await cleanupPeople(RUN)
})

test.beforeEach(() => {
  authorizeRequests = []
})

/** Accounts page → Connect Instagram → the one brand → Continue to Instagram → the fake's authorize page. */
async function startConnect(): Promise<URL> {
  await page.goto('/social/accounts')
  await page.getByTestId('social-connect-instagram').click({ timeout: 30_000 })
  const dialog = page.getByRole('dialog', { name: 'Connect Instagram' })
  await expect(dialog).toBeVisible()
  await dialog.getByTestId('social-connect-brand').selectOption({ label: E2E_BRAND_NAME })
  await dialog.getByTestId('social-connect-submit').click()
  return landOnFake()
}

/** Waits for the browser to be on the fake's authorize page and returns what Instagram was asked for. */
async function landOnFake(): Promise<URL> {
  await page.waitForURL((url) => url.origin === FAKE.origin && url.pathname === '/oauth/authorize', { timeout: 30_000 })
  expect(authorizeRequests, 'the browser went to Instagram exactly once').toHaveLength(1)
  return authorizeRequests[0]!
}

/** What a connect could change on an account, read from the API: the sync's own bookkeeping (last run, throttle) moves by itself and is left out. */
const stored = async () =>
  (await accountsViaApi(admin)).map((a) => ({
    id: a.id,
    brand: a.brand.id,
    state: a.token.state,
    expiresAt: a.token.expiresAt,
  }))

const expiryDays = (account: AccountView): number =>
  (Date.parse(account.token.expiresAt ?? '') - Date.now()) / 86_400_000

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('specs/20261222-postforge T20: connect an Instagram account', () => {
  test("Connect Instagram lands on Instagram's authorization page asking for exactly two permissions, and consent ends in a connected account and a confirmation (AC-2.1, AC-2.2)", async () => {
    test.setTimeout(120_000)
    const asked = await startConnect()

    // AC-2.1: what Instagram was asked for, from the address the browser used.
    expect(asked.origin + asked.pathname).toBe('https://www.instagram.com/oauth/authorize')
    const query = asked.searchParams
    expect(new Set(query.get('scope')?.split(/[ ,]+/))).toEqual(
      new Set(['instagram_business_basic', 'instagram_business_manage_insights']),
    )
    expect(query.get('response_type')).toBe('code')
    expect(query.get('client_id') ?? '').not.toBe('')
    expect(query.get('state') ?? '', 'the state is 43 base64url characters').toMatch(/^[A-Za-z0-9_-]{43}$/)
    const redirect = new URL(query.get('redirect_uri') ?? 'x:')
    expect(redirect.pathname).toBe('/social/connect/instagram')
    expect(redirect.origin, "the configured redirect URI is the shell's own origin").toBe(shellOrigin)
    // The fake saw the same request, and its page offers the four ways out.
    const seenByFake = (await fakeCalls()).filter((call) => call.endpoint === 'authorize').at(-1)
    expect(seenByFake?.params?.['scope']).toBe(query.get('scope'))
    expect(seenByFake?.params?.['redirect_uri']).toBe(query.get('redirect_uri'))
    for (const name of ['allow as welldsagl', 'allow as another account', 'allow as non-tester', 'cancel']) {
      await expect(page.getByRole('button', { name })).toBeVisible()
    }

    // AC-2.2: consent, and the return.
    await page.getByRole('button', { name: 'allow as welldsagl' }).click()
    await page.waitForURL((url) => url.pathname === '/social/accounts', { timeout: 60_000 })
    const saved = page.getByTestId('social-saved')
    await expect(saved).toBeVisible({ timeout: 30_000 })
    if (beforeWelldsagl === undefined) {
      await expect(saved).toContainText(`Connected @welldsagl under ${E2E_BRAND_NAME}.`)
    } else {
      // An earlier run made the account (Connect never makes a second one, AC-2.3): its access is renewed and it keeps its brand.
      await expect(saved).toContainText(
        `@welldsagl was already connected. Its access was renewed and it keeps its brand ${beforeWelldsagl.brand.name}`,
      )
    }

    const account = await accountOf(admin, 'welldsagl')
    expect(account, 'the account exists').toBeDefined()
    expect(account!.username).toBe('welldsagl')
    expect(account!.platformAccountId).toBe(FAKE_PERSONAS.welldsagl.userId)
    expect(account!.brand.name).toBe(beforeWelldsagl?.brand.name ?? E2E_BRAND_NAME)
    expect(account!.token.state).toBe('connected')
    expect(expiryDays(account!), 'the token expires in about 60 days').toBeGreaterThan(59)
    expect(expiryDays(account!)).toBeLessThan(61)
    expect(
      (await accountsViaApi(admin)).filter((a) => a.platformAccountId === FAKE_PERSONAS.welldsagl.userId),
    ).toHaveLength(1)
    // The page shows it too, and the address holds nothing of the return.
    await expect(page.getByTestId(`social-account-${account!.id}`)).toContainText('@welldsagl')
    await expect(page.getByTestId(`social-token-state-${account!.id}`)).toHaveText('Connected')
    expect(page.url()).not.toMatch(/[?&](code|state|error)=/)
  })

  test('Reconnect, signed in as another Instagram account, is refused naming the account to sign in as; nothing changes and nothing is made for the other (AC-2.4)', async () => {
    test.setTimeout(120_000)
    const before = (await accountOf(admin, 'welldsagl'))!
    const countBefore = (await accountsViaApi(admin)).length

    await page.goto('/social/accounts')
    await page.getByTestId(`social-account-reconnect-${before.id}`).click({ timeout: 30_000 })
    const dialog = page.getByRole('alertdialog', { name: `Reconnect @welldsagl (${E2E_BRAND_NAME})?` })
    await expect(dialog).toBeVisible()
    await dialog.getByTestId('social-reconnect-confirm').click()
    await landOnFake()
    await page.getByRole('button', { name: 'allow as another account' }).click()

    const panel = page.getByTestId('social-return-mismatch')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(panel).toContainText('Wrong Instagram account')
    await expect(panel).toContainText('sign in as @welldsagl')
    await expect(page.getByTestId('social-return-code')).toHaveText('account_mismatch')
    // The account the person was reconnecting is named, and the other Instagram account is not.
    await expect(page.getByTestId('social-return-page')).not.toContainText(FAKE_PERSONAS.other.username)
    expect(page.url()).not.toMatch(/[?&](code|state|error)=/)

    const after = (await accountOf(admin, 'welldsagl'))!
    expect(after.id, 'the account is unchanged').toBe(before.id)
    expect(after.token.lastRefreshedAt).toBe(before.token.lastRefreshedAt)
    expect(after.token.expiresAt).toBe(before.token.expiresAt)
    expect(after.token.state).toBe('connected')
    expect(await accountsViaApi(admin), 'no account was made for the other Instagram account').toHaveLength(countBefore)
    expect((await accountOf(admin, 'other'))?.id).toBe(beforeOther?.id)

    // The one way out leads back to Accounts.
    await page.getByTestId('social-return-back').click()
    await expect(page).toHaveURL(/\/social\/accounts$/)
  })

  test('an Instagram account that is not a tester is refused: nothing is stored and the page says the account may need to be added as a tester (AC-2.6)', async () => {
    test.setTimeout(120_000)
    const before = await stored()
    await startConnect()
    await page.getByRole('button', { name: 'allow as non-tester' }).click()

    const panel = page.getByTestId('social-return-refused')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(panel).toContainText('Instagram refused the sign-in')
    await expect(panel).toContainText('the account may need to be added as a tester of the Meta app')
    await expect(page.getByTestId('social-return-code')).toHaveText('instagram_refused')
    expect(page.url()).not.toMatch(/[?&](code|state|error)=/)
    expect(await stored(), 'nothing was stored or changed').toEqual(before)
  })

  test('cancelling at Instagram stores nothing and the page says the account was not connected (AC-2.5)', async () => {
    test.setTimeout(120_000)
    const before = await stored()
    await startConnect()
    await page.getByRole('button', { name: 'cancel' }).click()

    const panel = page.getByTestId('social-return-cancelled')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(panel).toContainText('Instagram account not connected')
    await expect(panel).toContainText('so nothing was saved')
    await expect(page.getByTestId('social-return-code')).toHaveText('connect_cancelled')
    expect(page.url()).not.toMatch(/[?&](code|state|error)=/)
    expect(await stored(), 'nothing was stored or changed').toEqual(before)

    // A return is single use and leaves nothing in the address: reloading the page lands on the invalid-link panel, with no request to complete it.
    const completes: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/v1/connections/complete')) completes.push(request.url())
    })
    await page.reload()
    await expect(page.getByTestId('social-return-invalid')).toBeVisible({ timeout: 30_000 })
    expect(completes).toEqual([])
  })
})
