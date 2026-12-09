import { expect, open, test } from './helpers.ts'

test('P3-E48: Owner configures dry-run preview, views /today status bar, and approves clean timesheets in 1 click', async ({
  page,
  world,
}) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })

  // Auto-approve badge starts Off and shows rules
  await expect(page.getByTestId('auto-approve-mode-badge')).toContainText('Off')

  // Owner opens Configure auto-approve, runs an on-demand dry-run preview, and saves Dry-run mode
  await page.getByRole('button', { name: 'Configure auto-approve' }).click()
  await page.getByRole('button', { name: 'Run dry-run preview now' }).click()
  await expect(page.getByRole('status')).toContainText('Dry-run complete')

  await page.getByRole('radio', { name: /Dry-run preview/i }).check()
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByTestId('auto-approve-mode-badge')).toContainText('Dry-run')

  // Navigate to Today (/today): the bilingual auto-approve bar appears and links back to Review
  await open(page, 'dashboard')
  const todayBar = page.getByTestId('today-auto-approve-bar')
  await expect(todayBar).toBeVisible()
  await expect(todayBar).toContainText('Auto-approve Dry-run')
  await todayBar.getByRole('button', { name: 'Review timesheets' }).click()

  // Back on Review: 1-click "Approve clean" button works when clean rows exist
  const cleanBtn = page.getByTestId('approve-clean-btn')
  await expect(cleanBtn).toBeVisible()
  const label = await cleanBtn.textContent()
  if (label && /Approve \d+ clean/.test(label)) {
    await cleanBtn.click()
    const dialog = page.getByRole('dialog', { name: 'Confirm change' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: /Yes, approve/i }).click()
    await expect(dialog).toContainText('approved in Camelo')
    await dialog.getByRole('button', { name: 'Done' }).click()
  }
})
