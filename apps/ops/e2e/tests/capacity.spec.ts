import { expect, open, test } from './helpers.ts'

test('P3-E49: Upcoming week capacity report loads Mon–Sat slots, supports duration/state filters, temporary overrides, settings save, and mobile layout', async ({
  page,
}) => {
  await open(page, 'capacity')

  // Heading & Mon–Sat day cards load cleanly
  await expect(page.getByRole('heading', { name: 'Upcoming week capacity' })).toBeVisible()
  const dayCards = page.locator('[data-testid^="capacity-day-"]')
  await expect(dayCards).toHaveCount(6)

  // Switch duration pills and shift state filter
  await page.getByRole('button', { name: '1.5h', exact: true }).click()
  await expect(page.getByRole('button', { name: '1.5h', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Published only' }).click()
  await expect(page.getByRole('button', { name: 'Published only' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'All shifts' }).click()

  // Temporary per-day + override on the first Mon–Sat day card & Reset
  const firstDay = dayCards.first()
  await firstDay.getByRole('button', { name: /Increase teams/i }).click()
  await expect(page.getByRole('button', { name: /Reset 1 day override/i })).toBeVisible()
  await page.getByRole('button', { name: /Reset 1 day override/i }).click()
  await expect(page.getByRole('button', { name: /Reset .* override/i })).toHaveCount(0)

  // Open Capacity settings panel, update Saturday default teams -> 2, save, and verify persistence
  await page.getByRole('button', { name: /Capacity settings/i }).click()
  const panel = page.getByTestId('capacity-settings-panel')
  await expect(panel).toBeVisible()
  await panel.getByLabel('Saturday').fill('2')
  await panel.getByRole('button', { name: 'Save defaults' }).click()
  await expect(panel.getByRole('status')).toContainText('Capacity defaults saved')

  // Reload and confirm Saturday stayed at 2 teams
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Upcoming week capacity' })).toBeVisible()
  await expect(dayCards.nth(5)).toContainText('2 teams')

  // Verify zero horizontal overflow on mobile (390px)
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(2)
})
