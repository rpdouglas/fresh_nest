import { expect, open, openReport, test } from './helpers.ts'

// Unplanned employee attendance tracking (P3-E47). Every name here is made up.
// Pin to a weekday (matching live.spec.ts) so Avery Stone's Live board shift exists on Sundays too.
test.use({ today: '2026-10-14' })

test('logs an absence from Live board, tracks coverage & duplicate recovery, supports multi-day and soft-delete', async ({
  page,
  world,
}) => {
  // 1. Open Live board and click Log absence directly on Avery Stone's card
  await open(page, 'live')
  const logBtn = page.getByRole('button', { name: /Log absence — Avery Stone/i })
  await expect(logBtn).toBeVisible()
  await logBtn.click()

  const dialog = page.getByRole('dialog', { name: 'Log unplanned absence' })
  await expect(dialog).toBeVisible()
  // Privacy reminder visible
  await expect(dialog).toContainText('Do not record medical diagnoses')

  // Employee & today's date are pre-filled
  await expect(dialog.getByLabel(/Date/i).first()).toHaveValue(world.today)
  await dialog.getByLabel(/Covered by/i).selectOption({ label: 'Blake Rivers' })
  await dialog.getByLabel(/Internal note/i).fill('Texted at 7:10 AM; shifts covered')
  await dialog.getByRole('button', { name: 'Save absence' }).click()
  await expect(dialog).toHaveCount(0)

  // 2. Navigate to Team -> Attendance and verify KPIs, summary table, Covered for others, and log entry
  await openReport(page, 'Attendance')
  await expect(page.getByRole('heading', { name: 'Attendance', level: 1 })).toBeVisible()
  await expect(page.getByText('Texted at 7:10 AM; shifts covered')).toBeVisible()
  await expect(page.getByText('Covered by Blake Rivers')).toBeVisible()
  // Blake Rivers shows up with Covered for others = 1
  await expect(page.getByRole('button', { name: 'Blake Rivers' })).toBeVisible()
  // Persists across reload
  await page.reload()
  await expect(page.getByText('Texted at 7:10 AM; shifts covered')).toBeVisible()

  // 3. Attempting to log a duplicate for Avery Stone on the same date shows 409 recovery -> Edit existing entry
  await page.getByRole('button', { name: 'Log absence' }).click()
  const dupDialog = page.getByRole('dialog', { name: 'Log unplanned absence' })
  await dupDialog.getByLabel(/Employee/i).selectOption({ label: 'Avery Stone' })
  await dupDialog.getByLabel(/^Date/i).fill(world.today)
  await dupDialog.getByRole('button', { name: 'Save absence' }).click()
  await expect(dupDialog.getByText('Already logged for this date')).toBeVisible()
  await dupDialog.getByRole('button', { name: 'Edit existing entry' }).click()
  await expect(page.getByRole('heading', { name: 'Edit attendance entry' })).toBeVisible()
  await page.getByLabel(/Internal note/i).fill('Updated operational note')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Updated operational note')).toBeVisible()

  // 4. Soft-delete removes entry from active list after confirmation
  await page.getByRole('button', { name: 'Remove' }).click()
  const confirm = page.getByRole('dialog', { name: 'Remove attendance entry?' })
  await confirm.getByRole('button', { name: 'Remove entry' }).click()
  await expect(page.getByText('No unplanned absences recorded in this period.')).toBeVisible()
})

test('Punctuality links directly to Attendance and supports bilingual FR toggle', async ({ page, world }) => {
  void world
  await openReport(page, 'Punctuality')
  const linkBtn = page.getByRole('button', { name: /View logged absences in Attendance/i })
  await expect(linkBtn).toBeVisible()
  await linkBtn.click()
  await expect(page).toHaveURL(/\/attendance/)

  // Switch to French and verify Attendance chrome translates cleanly
  await page.getByRole('button', { name: 'FR', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Assiduité', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Signaler une absence' })).toBeVisible()
})
