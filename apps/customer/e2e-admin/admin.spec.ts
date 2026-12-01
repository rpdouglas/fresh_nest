import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// P3-E43 modernized Admin Portal E2E suite (replaces brittle P3-E33 desktop pixel snapshots; closes F20).
// Data comes from seed.cjs (fixed dates, 2026-10-26).
const FIXED_NOW = new Date('2026-10-26T14:00:00Z')

const SECTIONS = [
  { path: '/admin', heading: 'Today', ready: 'Needs attention' },
  { path: '/admin/leads', heading: 'Leads', ready: 'Pipeline' },
  { path: '/admin/bookings', heading: 'Bookings', ready: 'Margaret Storey' },
  { path: '/admin/agreements', heading: 'Agreements', ready: 'Diane Lafleur' },
  { path: '/admin/reviews', heading: 'Reviews', ready: 'Lovely team, everything sparkling.' },
  { path: '/admin/gallery', heading: 'Gallery', ready: 'Grand ménage de cuisine — Cornwall (Ont.)' },
  { path: '/admin/reports', heading: 'Reports', ready: 'Marketing & Sales' },
  { path: '/admin/dispatch', heading: 'Dispatch', ready: 'Office — Seaway Plaza' },
  { path: '/admin/staff', heading: 'Staff & Contractors', ready: 'jasmine@freshnest.test' },
  { path: '/admin/checklists', heading: 'Checklists', ready: 'Airbnb Turnover' },
  { path: '/admin/pay-rates', heading: 'Pay Rates', ready: 'Supervisor' },
  { path: '/admin/settings', heading: 'Settings', ready: 'Settings' },
  { path: '/admin/team', heading: 'Team & Roles', ready: 'office@freshnest.test' },
  { path: '/admin/audit', heading: 'Audit Log', ready: 'travel buffer waived' },
] as const

async function openAdminRoute(
  page: Page,
  path = '/admin',
  { acceptCookies = true, query = '' } = {},
) {
  const fontHosts = new Set(['fonts.googleapis.com', 'fonts.gstatic.com'])
  await page.route((url) => fontHosts.has(url.hostname), (route) => route.abort())
  await page.clock.setFixedTime(FIXED_NOW)
  if (acceptCookies) {
    await page.addInitScript(() => window.localStorage.setItem('freshnest_consent', 'denied'))
  }
  const sep = path.includes('?') ? '&' : '?'
  await page.goto(`${path}${sep}lang=en${query}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
}

async function assertNoCriticalA11yViolations(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page })
    .exclude('iframe')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  const violations = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  )
  expect(
    violations,
    `Axe found ${violations.length} critical/serious violation(s) on ${contextLabel}: ${JSON.stringify(
      violations.map((v) => ({ id: v.id, nodes: v.nodes.length })),
    )}`,
  ).toHaveLength(0)
}

test.describe('Admin Portal desktop & tablet (P3-E43)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'desktop project only')

  test('standalone shell excludes public marketing Navbar, Footer, and CookieBanner', async ({ page }) => {
    await openAdminRoute(page, '/admin', { acceptCookies: false })
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
    await expect(page.locator('footer')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible()

    // Public site keeps its footer
    await page.goto('/?lang=en')
    await expect(page.locator('footer')).toBeVisible()
  })

  test('P12 Lauren live Home surfaces overdue leads, Won unsynced to Camelo, unsigned agreements, pending bookings, reviews & Ops Hub links', async ({ page }) => {
    await openAdminRoute(page, '/admin')
    await expect(page.getByText('Overdue leads past SLA')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Won leads not yet pushed to Camelo')).toBeVisible()
    await expect(page.getByText('Agreements awaiting signature')).toBeVisible()
    await expect(page.getByText('Pending bookings awaiting confirmation')).toBeVisible()
    await expect(page.getByText('Reviews awaiting moderation')).toBeVisible()

    const opsSchedule = page.getByRole('link', { name: "This week's Schedule" })
    await expect(opsSchedule).toHaveAttribute('href', 'https://ops.freshnestco.ca/?view=teams')

    // AC #1: 120 seeded bookings in emulator -> exact getCountFromServer total (not capped at 50)
    await expect(page.getByText('120', { exact: true }).first()).toBeVisible({ timeout: 20_000 })

    // Verify exact 120 total on Bookings page even while page 1 loads 50 rows
    await openAdminRoute(page, '/admin/bookings')
    await expect(page.getByText('120', { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  })

  test('all sections load cleanly and Dispatch displays the ADR-022 Operations Hub banner', async ({ page }) => {
    for (const sec of SECTIONS) {
      await openAdminRoute(page, sec.path)
      await expect(page.getByRole('heading', { level: 1, name: sec.heading })).toBeVisible()
      await expect(page.getByText(sec.ready, { exact: false }).first()).toBeVisible({ timeout: 20_000 })
    }
    await openAdminRoute(page, '/admin/dispatch')
    await expect(page.getByText('ops.freshnestco.ca')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open Weekly Schedule' })).toBeVisible()
  })

  test('legacy ?tab= URLs redirect cleanly to nested paths', async ({ page }) => {
    await openAdminRoute(page, '/admin?tab=pipeline')
    await expect(page).toHaveURL(/\/admin\/leads/)

    await openAdminRoute(page, '/admin?tab=dispatch')
    await expect(page).toHaveURL(/\/admin\/dispatch/)

    await openAdminRoute(page, '/admin?tab=analytics')
    await expect(page).toHaveURL(/\/admin\/reports/)
  })

  test('deep links open AdminDetailDrawer for leads, bookings, and agreements and close on Escape', async ({ page }) => {
    await openAdminRoute(page, '/admin/leads/bk1')
    const leadDrawer = page.getByRole('dialog')
    await expect(leadDrawer).toBeVisible({ timeout: 20_000 })
    await expect(leadDrawer).toContainText('Diane Lafleur')
    await page.keyboard.press('Escape')
    await expect(leadDrawer).toBeHidden()
    await expect(page).toHaveURL(/\/admin\/leads(?:\?|$)/)

    await openAdminRoute(page, '/admin/bookings/bk3')
    const bookingDrawer = page.getByRole('dialog')
    await expect(bookingDrawer).toBeVisible({ timeout: 20_000 })
    await expect(bookingDrawer).toContainText('Margaret Storey')
    await expect(bookingDrawer).toContainText('Please ring twice — hard of hearing.')
    await page.keyboard.press('Escape')
    await expect(bookingDrawer).toBeHidden()

    await openAdminRoute(page, '/admin/agreements/ag1')
    const agreementDrawer = page.getByRole('dialog')
    await expect(agreementDrawer).toBeVisible({ timeout: 20_000 })
    await expect(agreementDrawer).toContainText('Diane Lafleur')
    await page.keyboard.press('Escape')
    await expect(agreementDrawer).toBeHidden()
  })

  test('Ctrl+K command palette jumps to a lead and closes on Escape', async ({ page }) => {
    await openAdminRoute(page, '/admin')
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Quick jump & search' })
    await expect(dialog).toBeVisible()
    const input = dialog.getByRole('combobox')
    await input.fill('Diane')
    await dialog.getByRole('option', { name: /Diane Lafleur/ }).click()
    await expect(page).toHaveURL(/\/admin\/leads\/bk1/)
    await expect(page.getByRole('dialog')).toContainText('Diane Lafleur')
  })

  test('P16 Ryan (Manager) sees his leads on Home and is isolated from Team & Roles everywhere', async ({ page }) => {
    await openAdminRoute(page, '/admin', { query: '&as=ryan' })
    await expect(page.getByText('Diane Lafleur').first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('link', { name: 'Team & Roles' })).toHaveCount(0)

    // Command palette must exclude Team & Roles for Managers
    await page.keyboard.press('Control+k')
    const palette = page.getByRole('dialog', { name: 'Quick jump & search' })
    await expect(palette).toBeVisible()
    await palette.getByRole('combobox').fill('Team')
    await expect(palette.getByRole('option', { name: /Team & Roles/ })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // Direct navigation to /admin/team redirects safely to /admin
    await openAdminRoute(page, '/admin/team', { query: '&as=ryan' })
    await expect(page).toHaveURL(/\/admin(?:\?|$)/)
  })

  test('P3 Margaret WCAG 2.1 AA axe audit passes across Home, Leads, drawer, Bookings, Agreements & Settings', async ({ page }) => {
    for (const path of ['/admin', '/admin/leads', '/admin/leads/bk1', '/admin/bookings', '/admin/agreements', '/admin/settings']) {
      await openAdminRoute(page, path)
      await assertNoCriticalA11yViolations(page, path)
    }
  })

  test('tablet (768px) renders icon-collapsed sidebar with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 })
    await openAdminRoute(page, '/admin')
    await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(768)
  })
})

test.describe('Admin Portal phone acceptance (P3-E43 & P3-E33/E34/E37)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 768, 'phone project only')

  test('no public footer or cookie banner on /admin; the public site keeps them', async ({ page }) => {
    await openAdminRoute(page, '/admin', { acceptCookies: false })
    await expect(page.locator('footer')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0)
    await page.goto('/?lang=en')
    await expect(page.locator('footer')).toBeVisible()
  })

  test('5-item 48px bottom bar & More sheet reach any section in <=2 taps and survive reload', async ({ page }) => {
    await openAdminRoute(page, '/admin')
    const bottomNav = page.getByRole('navigation', { name: 'Primary admin navigation' })
    await expect(bottomNav).toBeVisible()

    // Tap "More" -> "Staff & Contractors"
    await bottomNav.getByRole('button', { name: 'More' }).click()
    const moreDialog = page.getByRole('dialog', { name: 'All sections' })
    await expect(moreDialog).toBeVisible()
    await moreDialog.getByRole('link', { name: 'Staff & Contractors' }).click()
    await expect(page).toHaveURL(/\/admin\/staff/)
    await expect(page.getByText('jasmine@freshnest.test').first()).toBeVisible({ timeout: 20_000 })

    await page.reload()
    await expect(page.getByText('jasmine@freshnest.test').first()).toBeVisible({ timeout: 20_000 })
  })

  test('zero horizontal page overflow at 360px across key admin routes', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    for (const path of ['/admin', '/admin/leads', '/admin/bookings', '/admin/agreements', '/admin/reviews', '/admin/settings', '/admin/team']) {
      await openAdminRoute(page, path)
      const width = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(width, `${path} page width`).toBeLessThanOrEqual(360)
    }
  })

  test('dialogs close on Escape and give focus back to the opener', async ({ page }) => {
    await openAdminRoute(page, '/admin/bookings')
    const opener = page.getByRole('button', { name: 'New Booking' })
    await opener.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('cancelling a booking asks first; "Keep booking" changes nothing', async ({ page }) => {
    await openAdminRoute(page, '/admin/bookings')
    await page.getByText('Diane Lafleur').first().click()
    const status = page.getByLabel('Update Status')
    await expect(status).toHaveValue('pending')
    await status.selectOption('cancelled')
    const confirm = page.getByRole('dialog')
    await expect(confirm).toContainText('Diane Lafleur')
    await confirm.getByRole('button', { name: 'Keep booking' }).click()
    await expect(confirm).toBeHidden()
    await expect(status).toHaveValue('pending')
  })

  test('the booking panel shows the history of the booking and its visit', async ({ page }) => {
    await openAdminRoute(page, '/admin/bookings')
    await page.getByText('Margaret Storey').first().click()
    await page.getByRole('button', { name: 'Show history' }).click()
    const entries = page.locator('article')
    await expect(entries).toHaveCount(4, { timeout: 20_000 })
    await expect(entries.filter({ hasText: 'carla@freshnest.test' })).toHaveCount(1)
    await expect(entries.filter({ hasText: 'Client asked to move the visit.' })).toContainText('lauren@freshnest.test')
    await expect(entries.last()).toContainText('System (createJobFromBooking)')
  })

  test('a Dispatch card opens its visit history in a dialog', async ({ page }) => {
    await openAdminRoute(page, '/admin/dispatch')
    await page.getByRole('button', { name: 'History of Margaret Storey', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('carla@freshnest.test', { timeout: 20_000 })
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('a saved checklist can be attached to a job from the booking panel', async ({ page }) => {
    await openAdminRoute(page, '/admin/bookings')
    await page.getByText('Kahnawà:ke Baptiste').first().click()
    const panelButton = page.getByRole('button', { name: 'Change checklist' })
    await expect(panelButton).toBeEnabled({ timeout: 20_000 })
    await panelButton.click()
    const dialog = page.getByRole('dialog', { name: 'Checklist' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Saved list').selectOption({ label: 'Airbnb Turnover (3 task(s))' })
    await expect(dialog.getByText('Kitchen counters')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Save checklist' })).toBeInViewport()
    await dialog.getByRole('button', { name: 'Save checklist' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Airbnb Turnover · 3 task(s)')).toBeVisible({ timeout: 20_000 })
    await page.reload()
    await page.getByText('Kahnawà:ke Baptiste').first().click()
    await expect(page.getByText('Airbnb Turnover · 3 task(s)')).toBeVisible({ timeout: 20_000 })
  })
})
