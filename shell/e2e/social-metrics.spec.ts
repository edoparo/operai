/**
 * e2e of the metrics page (specs/20261222-postforge, T20; plan § Test strategy, E level), through the REAL shell, social-ui and
 * social-api, against the FAKE Instagram. The account is the fake's `welldsagl`, connected through the API when no earlier run
 * did it, and given the time social-api's own scheduler needs to read it (a 60-second tick).
 *
 *   AC-6.4   the whole journey (the page, the type filter, the period, the detail panel, Sync now, Recent runs) makes no request
 *            from the browser to an Instagram, Facebook, fbcdn, cdninstagram or fake-Instagram host: every Meta byte is social-api's
 *   AC-6.5   a stored thumbnail still shows after the fake CDN answers 404 (the picture is the bucket's, by a short-lived link),
 *            and the link is issued only to a `social:access` holder
 *   AC-7.4   the type filter selects within what was loaded
 *   AC-7.11  the detail panel opens, traps focus, closes and gives focus back by keyboard alone; the page has no axe violation
 *   AC-7.12  the period is 60 days when none is chosen, 30, 60, 90 and 365 are offered, the choice is kept in the address across a
 *            reload, and a media older than the period is only left out: the 45-day-old one ("mid") is absent at 30 and present at
 *            60 and 90 (the fake's 200-day-old "old" is outside the 60-day tracking window, so a sync never stores it)
 *   AC-4.12  Sync now starts a run, its end is announced, and the card and the runs list show it
 *
 * Reading order matters only for the last test: Sync now waits for the 5-minute gap (AC-4.13) the scheduler's own runs and the
 * previous run of this journey leave, which can take up to five minutes; it is last so that nothing else waits on it.
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import {
  FAKE_INSTAGRAM_URL,
  accountsViaApi,
  cleanupPeople,
  ensureBrand,
  ensureConnected,
  fakeReset,
  fakeSetFailure,
  metricsViaApi,
  newRunId,
  requireSocialStack,
  seedSocialPerson,
  signInContext,
  socialAdmin,
  socialCall,
  syncViaApi,
  waitForMeasured,
  waitUntilSyncAllowed,
  watchMetaRequests,
  type AccountView,
  type MetricsView,
  type RunView,
  type SeededSession,
  type SocialPerson,
} from './helpers/socialFixtures'
import { axeViolations } from './helpers/meetingsFixtures'

test.describe.configure({ mode: 'serial' })

const RUN = newRunId()

let admin: SeededSession
let outsider: SocialPerson
let account: AccountView
let context: BrowserContext
let page: Page
let watch: { seen: string[] }
/** What the API holds, per period, once the account has its first measurements. */
let api60: MetricsView
let api365: MetricsView

const CAPTIONS = {
  r1: 'Byte per Byte ep. 3',
  r2: 'Rust #1',
  r3: 'Rust #2',
  c1: 'Foto della serata',
  mid: 'di un mese e mezzo fa',
  old: 'vecchio',
} as const

const metricsAddress = (query = ''): string => `/social/metrics?account=${account.id}${query}`
const row = (caption: string): Locator => page.getByRole('row').filter({ hasText: caption })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(600_000)
  admin = await socialAdmin(RUN)
  await requireSocialStack(admin)
  await fakeReset()
  outsider = await seedSocialPerson('employee', ['employee'], RUN)
  account = await ensureConnected(admin, 'welldsagl', await ensureBrand(admin))
  // The account has something to show once a run has read it AND its media are in (the 45-day-old one included), with their pictures stored.
  const measured = (m: MetricsView): boolean =>
    m.media.some((r) => r.captionFirstLine === CAPTIONS.mid) &&
    m.media.some((r) => r.captionFirstLine === CAPTIONS.r1 && r.latest !== null && r.thumbnail !== null)
  // An account that an earlier run read before the fake's dataset changed is read again now, not at the scheduler's next tick.
  if (!measured(await metricsViaApi(admin, account.id, 365))) {
    expect((await syncViaApi(admin, account.id)).outcome, 'the setup sync ended ok').toBe('ok')
  }
  api365 = await waitForMeasured(admin, account.id, measured)
  api60 = await metricsViaApi(admin, account.id, 60)

  context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 1100 } })
  await signInContext(context, admin)
  watch = watchMetaRequests(context)
  page = await context.newPage()
})

test.afterEach(() => {
  // AC-6.4, after every test, passed or failed: the browser never asked Meta (or the fake that plays it) for anything.
  expect(
    watch.seen,
    'requests from the browser to an Instagram, Facebook, fbcdn, cdninstagram or fake-Instagram host',
  ).toEqual([])
})

test.afterAll(async () => {
  await fakeSetFailure('cdn', null).catch(() => undefined)
  await context?.close()
  await cleanupPeople(RUN)
})

async function openMetrics(query = ''): Promise<void> {
  await page.goto(metricsAddress(query))
  await expect(page.getByTestId('social-media-table')).toBeVisible({ timeout: 45_000 })
}

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
test.describe('specs/20261222-postforge T20: the metrics page', () => {
  test('shows the account, its three figures and its media of the last 60 days when no period is chosen (AC-7.12)', async () => {
    test.setTimeout(120_000)
    await openMetrics()
    await expect(page.getByTestId('social-kpi-followers')).toBeVisible()
    await expect(page.getByTestId('social-kpi-views')).toBeVisible()
    await expect(page.getByTestId('social-kpi-saves-shares')).toBeVisible()
    await expect(page.getByTestId('social-period')).toHaveValue('60')
    expect(new URL(page.url()).searchParams.has('period'), 'a missing period is read as 60 and not rewritten').toBe(
      false,
    )
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(`${api60.media.length} media in the last 60 days`)
    for (const caption of [CAPTIONS.r1, CAPTIONS.r2, CAPTIONS.r3, CAPTIONS.c1, CAPTIONS.mid])
      await expect(row(caption)).toHaveCount(1)
    await expect(
      row(CAPTIONS.old),
      'a media of 200 days ago is outside the tracking window and never stored',
    ).toHaveCount(0)
    // The four periods the page offers.
    expect(await page.getByTestId('social-period').locator('option').allTextContents()).toEqual([
      'Last 30 days',
      'Last 60 days',
      'Last 90 days',
      'Last 365 days',
    ])
  })

  test('the type filter selects within what was loaded and announces what it shows (AC-7.4)', async () => {
    test.setTimeout(120_000)
    await openMetrics()
    await page.getByTestId('social-filter-reel').check()
    await expect(page.getByTestId('social-filter-status')).toHaveText(/^Showing \d+ reels$/)
    for (const caption of [CAPTIONS.r1, CAPTIONS.r2, CAPTIONS.r3]) await expect(row(caption)).toHaveCount(1)
    await expect(row(CAPTIONS.c1)).toHaveCount(0)

    await page.getByTestId('social-filter-post').check()
    await expect(row(CAPTIONS.c1)).toHaveCount(1)
    await expect(row(CAPTIONS.r1)).toHaveCount(0)

    await page.getByTestId('social-filter-all').check()
    for (const caption of [CAPTIONS.r1, CAPTIONS.c1]) await expect(row(caption)).toHaveCount(1)
    // The figures above are the server's and do not move with the filter: the address and the lead are untouched too.
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(`${api60.media.length} media in the last 60 days`)
  })

  test('the period is kept in the address with the account across a reload, and an older media only comes back with a longer period (AC-7.12)', async () => {
    test.setTimeout(180_000)
    await openMetrics()
    await expect(row(CAPTIONS.mid), 'a media of 45 days ago is inside the default 60').toHaveCount(1)

    // 30 leaves it out (it is only left out: the API still holds it) ...
    await page.getByTestId('social-period').selectOption('30')
    await expect.poll(() => new URL(page.url()).searchParams.get('period'), { timeout: 15_000 }).toBe('30')
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(
      `${(await metricsViaApi(admin, account.id, 30)).media.length} media in the last 30 days`,
      { timeout: 30_000 },
    )
    await expect(row(CAPTIONS.mid)).toHaveCount(0)
    await expect(row(CAPTIONS.r1)).toHaveCount(1)
    expect((await metricsViaApi(admin, account.id, 30)).media.some((r) => r.captionFirstLine === CAPTIONS.mid)).toBe(
      false,
    )

    // ... and 90 brings it back, kept in the address with the account.
    await page.getByTestId('social-period').selectOption('90')
    await expect.poll(() => new URL(page.url()).searchParams.get('period'), { timeout: 15_000 }).toBe('90')
    expect(new URL(page.url()).searchParams.get('account')).toBe(account.id)
    await expect(page.getByTestId('social-media-table')).toContainText('Media published in the last 90 days', {
      timeout: 30_000,
    })
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(
      `${(await metricsViaApi(admin, account.id, 90)).media.length} media in the last 90 days`,
    )
    await expect(row(CAPTIONS.mid)).toHaveCount(1)

    // Reload: the choice is the address's.
    await page.reload()
    await expect(page.getByTestId('social-media-table')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId('social-period')).toHaveValue('90')
    expect(new URL(page.url()).searchParams.get('period')).toBe('90')
    await expect(page.getByTestId('social-media-table')).toContainText('Media published in the last 90 days')
    await expect(row(CAPTIONS.mid)).toHaveCount(1)

    // 365 shows what the tracking window holds (the 200-day-old media is never stored); back to 60 keeps the 45-day-old one.
    await page.getByTestId('social-period').selectOption('365')
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(
      `${api365.media.length} media in the last 365 days`,
      { timeout: 30_000 },
    )
    await expect(row(CAPTIONS.old)).toHaveCount(0)
    await page.getByTestId('social-period').selectOption('60')
    await expect(page.getByTestId('social-metrics-lead')).toHaveText(
      `${api60.media.length} media in the last 60 days`,
      {
        timeout: 30_000,
      },
    )
    await expect(row(CAPTIONS.mid)).toHaveCount(1)
    expect(new URL(page.url()).searchParams.get('period')).toBe('60')

    // A value the page does not offer is read as 60 and the address is corrected, before the API is ever asked for it.
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/metrics')) asked.push(new URL(request.url()).searchParams.get('periodDays') ?? '')
    })
    await page.goto(metricsAddress('&period=45'))
    await expect(page.getByTestId('social-period')).toHaveValue('60', { timeout: 45_000 })
    await expect.poll(() => new URL(page.url()).searchParams.get('period')).toBe('60')
    expect(asked).not.toContain('45')
  })

  test('the detail panel opens, holds focus, closes and gives focus back by keyboard alone (AC-7.11)', async () => {
    test.setTimeout(120_000)
    await openMetrics()
    const opener = page.getByRole('button', { name: new RegExp(`^Open details: .*${CAPTIONS.r1}`) })
    await opener.focus()
    await expect(opener).toBeFocused()
    await page.keyboard.press('Enter')

    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    // Focus moved into the panel (its heading), and Tab never leaves it.
    await expect(drawer.locator(':focus')).toHaveCount(1)
    for (let step = 0; step < 14; step++) {
      await page.keyboard.press('Tab')
      expect(
        await drawer.evaluate((node) => node.contains(document.activeElement)),
        `Tab ${step + 1} stays inside the panel`,
      ).toBe(true)
    }
    // The full caption as text, a link to the post as a new-tab link that the test never follows, and the chart's own section.
    await expect(page.getByTestId('social-detail-caption')).toContainText(CAPTIONS.r1)
    await expect(page.getByTestId('social-detail-caption')).toContainText("Come nasce un'immagine")
    const link = drawer.getByRole('link', { name: /Open on Instagram/ })
    await expect(link).toHaveAttribute('href', 'https://www.instagram.com/reel/r1/')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
    await expect(drawer.getByRole('heading', { name: 'Views over time' })).toBeVisible()
    await expect(page.getByTestId('social-detail-chart-loading')).toHaveCount(0, { timeout: 30_000 })

    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(opener, 'focus returns to the control that opened the panel').toBeFocused()
  })

  test('the page has no axe violation (AC-7.11)', async () => {
    test.setTimeout(120_000)
    await openMetrics()
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))),
    )
    const violations = await axeViolations(page, 'main')
    expect(
      violations.map(
        (v) =>
          `${v.id} (${v.impact}): ${v.nodes.map((n) => `${n.target.join(' ')} ${n.html.slice(0, 140)}`).join(' | ')}`,
      ),
      'axe violations on the metrics page',
    ).toEqual([])
  })

  test('a stored thumbnail still shows after the fake CDN answers 404, and its link is issued only to a social:access holder (AC-6.5)', async () => {
    test.setTimeout(120_000)
    const withPicture = api365.media.find((r) => r.captionFirstLine === CAPTIONS.r1)
    expect(
      withPicture?.thumbnail,
      'the media has a stored thumbnail (is the social bucket set up in social-api?)',
    ).not.toBeNull()

    // The original address is gone: the CDN no longer has the picture. (A fake older than the code under test does not know `http404`
    // and answers its own failure; either way the original is not served, which is the premise.)
    await fakeSetFailure('cdn', 'http404')
    try {
      const gone = await fetch(`${FAKE_INSTAGRAM_URL}/cdn/r1.jpg`)
      expect(gone.ok, 'the CDN no longer serves the original').toBe(false)

      await openMetrics()
      const picture = row(CAPTIONS.r1).getByTestId('social-thumb')
      await expect(picture, 'the stored picture is shown, not the placeholder').toBeVisible({ timeout: 30_000 })
      await expect(row(CAPTIONS.r1).getByTestId('social-thumb-placeholder')).toHaveCount(0)
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
          timeout: 30_000,
          message: 'the picture decoded',
        })
        .toBe(true)
      // Its address is the bucket's short-lived link, not an Instagram or CDN address (and the afterEach proves it was fetched from there).
      const src = (await picture.getAttribute('src')) ?? ''
      expect(new URL(src).port).not.toBe(new URL(FAKE_INSTAGRAM_URL).port)
      expect(new URL(src).hostname).not.toMatch(/instagram|facebook|fbcdn/i)
    } finally {
      await fakeSetFailure('cdn', null)
    }

    // Who may be given a link: a holder gets one that expires within 15 minutes; anyone else is refused, and nothing else is in the answer.
    const mediaId = withPicture!.id
    const issued = await socialCall<{ url?: string; expiresAt?: string }>(
      admin,
      'GET',
      `/v1/media/${mediaId}/thumbnail`,
    )
    expect(issued.status).toBe(200)
    expect(Date.parse(issued.body.expiresAt ?? '') - Date.now()).toBeLessThanOrEqual(16 * 60_000)
    expect(Date.parse(issued.body.expiresAt ?? '') - Date.now()).toBeGreaterThan(0)
    const refused = await socialCall<{ code?: string; url?: string }>(outsider, 'GET', `/v1/media/${mediaId}/thumbnail`)
    expect(refused.status).toBe(403)
    expect(refused.body.code).toBe('forbidden')
    expect(refused.body.url).toBeUndefined()
    expect((await socialCall(null, 'GET', `/v1/media/${mediaId}/thumbnail`)).status).toBe(401)
  })

  test('Sync now starts a run that ends and is announced, and Recent runs lists it (AC-4.12)', async () => {
    test.setTimeout(480_000)
    // The scheduler's own runs and the previous run of this journey keep a manual sync out for 5 minutes (AC-4.13): wait for the gap
    // rather than skipping the click, and say so in the report.
    const ready = await waitUntilSyncAllowed(admin, account.id)
    const newestBefore: RunView | null = ready.lastRun

    await openMetrics()
    const syncNow = page.getByTestId('social-sync-now')
    await expect(syncNow).toBeVisible()
    await expect(syncNow).not.toHaveAttribute('aria-disabled', 'true')
    await syncNow.click()

    await expect(page.getByTestId('social-sync-status')).toHaveText('Sync finished.', { timeout: 90_000 })
    await expect(page.getByTestId('social-sync-last')).toContainText('Completed', { timeout: 30_000 })
    // The service agrees: a manual run, ended well, and a new one.
    const after = (await accountsViaApi(admin)).find((a) => a.id === account.id)!
    expect(after.lastRun?.trigger).toBe('manual')
    expect(after.lastRun?.outcome).toBe('ok')
    expect(after.lastRun?.id).not.toBe(newestBefore?.id)
    // While the gap runs, the button says why it is not available, and stays reachable.
    await expect(syncNow).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('social-sync-reason')).toContainText('Available again at')

    await page.getByTestId('social-runs-open').click()
    const runs = page.getByTestId('social-runs-table')
    await expect(runs).toBeVisible({ timeout: 30_000 })
    await expect(runs).toContainText('Manual')
    await expect(runs).toContainText('Completed')
    await page.keyboard.press('Escape')
    await expect(runs).toHaveCount(0)

    // The same account, read again after the run: still measured, nothing lost.
    expect((await metricsViaApi(admin, account.id, 365)).media.length).toBeGreaterThanOrEqual(api365.media.length)
    expect((await socialCall(admin, 'GET', `/v1/runs/${after.lastRun!.id}`)).status).toBe(200)
  })
})
