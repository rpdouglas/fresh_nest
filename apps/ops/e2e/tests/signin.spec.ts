import { expect, signIns, test } from './helpers.ts'

// this one does not ask for `world`, which signs in: it starts from the sign-in page
test('someone who is not on the list is told so, and sees nothing', async ({ page }) => {
  await fetch('http://localhost:8787/__test/reset', { method: 'POST' })
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Dev sign-in email' }).fill('stranger@example.com')
  await page.getByRole('button', { name: 'Dev sign-in' }).click()
  await expect(page.getByRole('main')).toContainText('stranger@example.com is not on the list of people who can use this site.')
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Dev sign-in' })).toBeVisible()
})

test('a sign-in that has run out asks again, and signing in comes back to the same report', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await page.goto(`/?view=payroll&period=${day}`)
  await expect(page).toHaveURL(/\/pay\?/)
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll hours' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show all clock-ins for Avery Stone' })).toBeVisible()

  // the server now refuses the sign-in, as it does once Google's hour is up
  await signIns(false)
  await page.getByRole('button', { name: 'Next period' }).click()
  await expect(page.getByRole('main')).toContainText('Your Google sign-in has expired. Sign in again to continue.')
  await expect(page.getByRole('button', { name: 'Show all clock-ins for Avery Stone' })).toHaveCount(0)

  await signIns(true)
  await page.getByRole('button', { name: 'Dev sign-in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll hours' })).toBeVisible()
  // the same report, on the period it had moved to
  await expect(page).toHaveURL(/\/pay\?.*view=payroll/)
  await expect(page).toHaveURL(/period=\d{4}-\d{2}-\d{2}/)
  await expect(page.getByRole('main')).not.toContainText('expired')
})

test('unified sign-in removes the Camelo 6-digit code UI, supports bilingual EN/FR, and isolates contractors in StaffShell', async ({
  page,
}) => {
  await fetch('http://localhost:8787/__test/reset', { method: 'POST' })
  const apiCalls: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/')) apiCalls.push(u.pathname)
  })

  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Fresh Nest Ops' })).toBeVisible()
  // Camelo 6-digit cleaner code sign-in UI was deliberately removed (ADR-024 §4.3)
  await expect(page.getByRole('button', { name: /Email me a sign-in code/i })).toHaveCount(0)

  // Staff & Contractors email/password + magic link form is available and bilingual
  await page.getByRole('button', { name: /Staff & Contractors: sign in with email/i }).click()
  await expect(page.getByRole('textbox', { name: 'Work email' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible()

  // Toggle to French and back to English on the sign-in screen
  await page.getByRole('button', { name: 'FR', exact: true }).click()
  await expect(page.getByRole('button', { name: /M’envoyer un lien de connexion/i })).toBeVisible()
  await page.getByRole('button', { name: 'EN', exact: true }).click()

  // Sign in as a contractor via DEV helper -> isolated StaffShell under /me/leads, zero office API calls
  await page.getByRole('textbox', { name: 'Dev sign-in email' }).fill('contractor:alex@example.com')
  await page.getByRole('button', { name: 'Dev sign-in' }).click()
  await expect(page).toHaveURL(/\/me\/leads/)
  await expect(page.getByRole('heading', { name: 'Staff Workspace' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'My Leads' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Hubs' })).toHaveCount(0)

  // Profile screen works in StaffShell and hides shift/ODSP cards for contractors
  await page.getByRole('link', { name: 'Profile' }).click()
  await expect(page).toHaveURL(/\/me\/profile/)
  await expect(page.getByRole('heading', { name: 'Profile & Settings' })).toBeVisible()
  await expect(page.getByText('alex@example.com')).toBeVisible()
  await expect(page.getByText('ODSP Earnings Tracker')).toHaveCount(0)

  // Visiting an office URL redirects back to /me/leads without hitting /api/*
  await page.goto('/pay?view=payroll')
  await expect(page).toHaveURL(/\/me\/leads/)
  expect(apiCalls).toEqual([])

  // Sign out returns to the sign-in screen
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Dev sign-in' })).toBeVisible()
})

test('clean root URLs and legacy ?view=* / /admin/* redirects all resolve cleanly', async ({ page, world }) => {
  void world
  await expect(page).toHaveURL(/\/today$/)

  await page.goto('/?view=teams')
  await expect(page).toHaveURL(/\/schedule$/)

  await page.goto('/?view=invoicing')
  await expect(page).toHaveURL(/\/billing\?view=invoicing$/)

  await page.goto('/?view=feedback')
  await expect(page).toHaveURL(/\/feedback$/)

  await page.goto('/admin/leads')
  await expect(page).toHaveURL(/\/leads$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeVisible()
})

test('unified Today shows Business Home KPIs, Incoming quotes, Follow-ups, Quick Actions, and Ctrl+K command palette', async ({
  page,
  world,
}) => {
  void world
  await expect(page).toHaveURL(/\/today$/)
  await expect(page.getByRole('button', { name: 'New Booking' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Incoming quotes' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'My active follow-ups' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Open leads/i })).toHaveAttribute('href', '/leads')
  await expect(page.getByRole('link', { name: /Pending quotes/i })).toHaveAttribute('href', '/bookings?status=pending')

  // Open unified command palette via Ctrl+K and jump in-app to Camelo Payroll hours
  await page.keyboard.press('Control+k')
  const search = page.getByRole('combobox')
  await expect(search).toBeVisible()
  await search.fill('payroll')
  await page.getByRole('option', { name: /Payroll hours/i }).click()
  await expect(page).toHaveURL(/\/pay\?.*view=payroll/)
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll hours' })).toBeVisible()

  // Open again via header Quick jump button and navigate in-app to Leads
  await page.getByRole('button', { name: /Open quick jump command palette/i }).click()
  const search2 = page.getByRole('combobox')
  await search2.fill('leads')
  await page.getByRole('option', { name: /Leads/i }).first().click()
  await expect(page).toHaveURL(/\/leads$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeVisible()
})

test('P16 Ryan (Manager) gets full office access and loses it immediately if revoked from admins', async ({ page }) => {
  await fetch('http://localhost:8787/__test/reset', { method: 'POST' })
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Dev sign-in email' }).fill('ryan@example.com')
  await page.getByRole('button', { name: 'Dev sign-in' }).click()
  await expect(page).toHaveURL(/\/today$/)
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible()

  // Open a report that fetches on period change and wait for initial load to settle
  await page.goto('/?view=payroll')
  await expect(page).toHaveURL(/\/pay\?view=payroll$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll hours' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 30_000 })

  // Revoke Ryan from admins/{email} -> immediate 403 on next API call returns him to the sign-in gate
  await fetch('http://localhost:8787/__test/admins', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ryan@example.com', role: null }),
  })
  await page.getByRole('button', { name: 'Next period' }).click()
  await expect(page.getByRole('main')).toContainText('ryan@example.com is not on the list of people who can use this site.')
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll hours' })).toHaveCount(0)
})
