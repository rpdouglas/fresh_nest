import { test, expect, type Page } from '@playwright/test'

// Ops Hub Staff Workspace persona flows (F5 / ADR-024). Runs against the real Auth & Firestore
// emulators with production security rules; seeded accounts come from e2e/harness/seed.cjs.
// P9 Mike: staff sign-in & blocked windows · P11 Brenda: FR UI · P3: 48px targets.

const OPS = 'http://localhost:5191'
const STAFF = { email: 'mike@freshnest.test', password: 'password123' }
const CUSTOMER = { email: 'diane@example.test', password: 'password123' }

async function openStaffSignIn(page: Page) {
  await page.goto(`${OPS}/login`)
  const toggle = page.getByRole('button', { name: /staff & contractors: sign in with email/i })
  if (await toggle.isVisible()) {
    await toggle.click()
  }
}

async function signInWithEmail(page: Page, { email, password }: { email: string; password: string }) {
  await openStaffSignIn(page)
  await page.locator('#ops-login-email').fill(email)
  await page.locator('#ops-login-password').fill(password)
  await page.getByRole('button', { name: /sign in with email/i }).click()
}

async function signInAsStaff(page: Page) {
  await signInWithEmail(page, STAFF)
  await expect(page.getByRole('heading', { name: /staff workspace/i })).toBeVisible({ timeout: 15_000 })
}

// ─── Login page ───────────────────────────────────────────────────────────────

test.describe('Ops Staff Login Page — UI', () => {
  test('renders email, password fields, Sign In and Magic Link buttons', async ({ page }) => {
    await openStaffSignIn(page)
    await expect(page.locator('#ops-login-email')).toBeVisible()
    await expect(page.locator('#ops-login-password')).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in with email/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /email me a sign-in link/i })).toBeVisible()
  })

  test('Sign In button is accessible and meets 48px touch target', async ({ page }) => {
    await openStaffSignIn(page)
    const btn = page.getByRole('button', { name: /sign in with email/i })
    const box = await btn.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(48)
  })

  test('language toggle switches login page to French', async ({ page }) => {
    await openStaffSignIn(page)
    await page.getByRole('button', { name: 'FR', exact: true }).click()
    await expect(page.getByRole('button', { name: /se connecter par courriel/i })).toBeVisible()
  })
})

// ─── Auth gate ────────────────────────────────────────────────────────────────

test.describe('Ops Staff Protected Routes — Auth Gate', () => {
  for (const path of ['/me/leads', '/me/profile', '/today']) {
    test(`${path} gates unauthenticated visitor behind SignInGate`, async ({ page }) => {
      await page.goto(`${OPS}${path}`)
      await expect(page.getByRole('heading', { name: 'Fresh Nest Ops' })).toBeVisible()
      await expect(page.getByRole('heading', { name: /staff workspace/i })).toHaveCount(0)
    })
  }
})

// ─── Sign-in & role gate ──────────────────────────────────────────────────────

test.describe('Ops Staff Login Flow', () => {
  test('shows an error when the password is wrong', async ({ page }) => {
    await signInWithEmail(page, { ...STAFF, password: 'wrong-password' })
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('heading', { name: /staff workspace/i })).toHaveCount(0)
  })

  test('staff member signs in with email and password and lands in Staff Workspace (/me/week)', async ({ page }) => {
    await signInAsStaff(page)
    await expect(page).toHaveURL(/\/me\/week/)
    await expect(page.getByRole('heading', { name: /my week/i })).toBeVisible()
    await page.getByRole('link', { name: /my leads/i }).click()
    await expect(page).toHaveURL(/\/me\/leads/)
    await expect(page.getByRole('heading', { name: /my leads/i })).toBeVisible()
  })

  // HOTFIX-11: a customer account is refused with a plain-language message and never enters Staff Workspace.
  test('a customer account is refused with a plain-language message', async ({ page }) => {
    await signInWithEmail(page, CUSTOMER)
    await expect(page.getByRole('alert')).toContainText(/not authorized/i, { timeout: 15_000 })
    await expect(page.getByRole('heading', { name: /staff workspace/i })).toHaveCount(0)
  })
})

// ─── Staff Profile (Firestore rules + persistence) ────────────────────────────

test.describe('Ops Staff Profile Flow', () => {
  test('loads staff profile from Firestore emulator and saves settings under real security rules', async ({ page }) => {
    await signInAsStaff(page)
    await page.getByRole('link', { name: /profile/i }).click()
    await expect(page).toHaveURL(/\/me\/profile/)
    await expect(page.getByText('mike@freshnest.test')).toBeVisible({ timeout: 10_000 })

    // Switch transport mode to transit and save -> persists via real firestore.rules
    await page.getByLabel(/transport mode/i).selectOption('transit')
    await page.getByLabel(/transit buffer/i).fill('30')
    await page.getByRole('button', { name: /save settings/i }).click()
    await expect(page.getByRole('status')).toContainText(/profile updated successfully/i, { timeout: 10_000 })

    // Bilingual FR toggle inside Staff Workspace
    await page.getByRole('button', { name: /switch to french/i }).click()
    await expect(page.getByRole('heading', { name: /profil et paramètres/i })).toBeVisible()
  })
})
