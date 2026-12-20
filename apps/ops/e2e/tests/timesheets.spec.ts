import { type Page, asked, expect, open, test } from './helpers.ts'

// Changes to timesheets other than approving one (that is in changes.spec.ts). Each makes exactly one change
// in the pretend Camelo, shows in the list, and is written to the change log under Payroll hours.

/** The lines of the change log for the period, opened from the foot of Payroll hours: who, what, whose, and how it went. */
async function changeLog(page: Page, period: string) {
  await open(page, 'payroll', { period })
  await page.getByRole('button', { name: 'Changes made from this site in this pay period' }).click()
  return page.getByRole('main').getByRole('listitem')
}

test('a timesheet is rejected once, stays in the list as rejected, and is in the change log', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  await page.getByRole('button', { name: 'Deny' }).first().click()
  const box = page.getByRole('dialog', { name: 'Confirm change' })
  await expect(box).toContainText('Reject this entry in Camelo?')
  await box.getByRole('button', { name: 'Yes, reject' }).click()
  await expect(box).toContainText('1 of 1 rejected in Camelo')
  await box.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('row', { name: /rejected$/ })).toHaveCount(1)
  expect(await asked('rejectTimesheet')).toBe(1)

  const log = await changeLog(page, day)
  await expect(log).toHaveCount(1)
  await expect(log).toContainText('dev@example.com · reject · Casey Lane')
  await expect(log).toContainText('submitted → rejected')
})

test('the times of a timesheet are edited once, the row shows the new times, and the change log has it', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  await page.getByRole('button', { name: 'Edit times' }).first().click()
  const form = page.getByRole('form', { name: /^Edit entry: Casey Lane, Cedar Lodge/ })
  await form.getByRole('textbox', { name: 'End' }).fill('11:15')
  await expect(form).toContainText('3h 15m')
  await form.getByRole('button', { name: 'Review' }).click()
  const box = page.getByRole('dialog', { name: 'Confirm change' })
  await box.getByRole('button').first().click()
  await box.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('row', { name: /Casey Lane, Cedar Lodge.*8:00 AM – 11:15 AM 3\.25/ }).first()).toBeVisible()
  expect(await asked('updateTimesheet')).toBe(1)

  const log = await changeLog(page, day)
  await expect(log).toHaveCount(1)
  await expect(log).toContainText('dev@example.com · update · Casey Lane')
})

test('P3-E55: the date of a timesheet can be edited, Confirm shows the date diff, and the change log records both dates', async ({
  page,
  world,
}) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  await page.getByRole('button', { name: 'Edit times' }).first().click()
  const form = page.getByRole('form', { name: /^Edit entry: Casey Lane, Cedar Lodge/ })
  const dateInput = form.getByLabel('Date')
  const origDate = await dateInput.inputValue()
  // Move back 1 day (stays within the same pay period or previous day)
  const d = new Date(`${origDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  const prevDate = d.toISOString().slice(0, 10)
  await dateInput.fill(prevDate)
  await form.getByRole('button', { name: 'Review' }).click()
  const box = page.getByRole('dialog', { name: 'Confirm change' })
  await expect(box).toContainText('Change the date and times on this entry in Camelo?')
  await box.getByRole('button', { name: 'Yes, change' }).click()
  await expect(box).toContainText('1 of 1 changed in Camelo')
  await box.getByRole('button', { name: 'Done' }).click()
  expect(await asked('updateTimesheet')).toBe(1)

  const log = await changeLog(page, day)
  await expect(log).toHaveCount(1)
  await expect(log).toContainText('dev@example.com · update · Casey Lane')
  await expect(log).toContainText('→')
})

test('an entry is added for an employee as a draft at a client and job site, once, and waits for approval', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  const before = await page.getByRole('button', { name: 'Approve', exact: true }).count()
  await page.getByRole('button', { name: 'Add a timesheet for any employee' }).click()
  const form = page.getByRole('form', { name: /^Add a timesheet for any employee/ })
  await form.getByRole('combobox', { name: 'Employee' }).selectOption({ label: 'Finley Cole' })
  await form.getByRole('textbox', { name: 'Start' }).fill('14:00')
  await form.getByRole('textbox', { name: 'End' }).fill('15:30')
  // a site chosen first brings its client; the sites then narrow to that client's own
  const site = form.getByRole('combobox', { name: 'Job site' })
  await site.selectOption({ label: 'Birch House' })
  await expect(form.getByRole('combobox', { name: 'Client' })).toHaveValue('c-birch')
  await expect(site.getByRole('option')).toHaveText(['None', 'Birch House'])
  await form.getByRole('button', { name: 'Review' }).click()
  const box = page.getByRole('dialog', { name: 'Confirm change' })
  await expect(box).toContainText('At Birch House, Birch House')
  await box.getByRole('button').first().click()
  await box.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(before + 1)
  await expect(page.getByRole('row', { name: /Finley Cole.*Birch House.*draft$/ })).toHaveCount(1)
  expect(await asked('draftTimesheet')).toBe(1)

  const log = await changeLog(page, day)
  await expect(log).toHaveCount(1)
  await expect(log).toContainText('dev@example.com · create · Finley Cole')
  await expect(log).toContainText('as draft at Birch House, Birch House')
})

test('a note is saved on a timesheet in Camelo once, with who wrote it, and is shown', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  await page.getByRole('button', { name: 'Note' }).first().click()
  const form = page.getByRole('form', { name: 'Add a note' })
  await form.getByRole('textbox').fill('Left early, client asked')
  await form.getByRole('button', { name: 'Save note' }).click()
  await expect(form).toHaveCount(0)
  await expect(page.getByText('Left early, client asked')).toBeVisible()
  // Camelo records the reports account as the author, so the person's address is written into the note
  await expect(page.getByText('dev@example.com, via the reports site')).toBeVisible()
  expect(await asked('createComment')).toBe(1)

  const log = await changeLog(page, day)
  await expect(log).toHaveCount(1)
  await expect(log).toContainText('dev@example.com · comment · Casey Lane')
})

test('incomplete checklist (<100%) displays a warning tag on unapproved timesheets before approval', async ({ page, world }) => {
  const day = world.waitingDays.at(-1)!
  await open(page, 'review', { period: day })
  const warnings = page.getByTestId('checklist-warning')
  await expect(warnings.first()).toBeVisible()
  await expect(warnings.first()).toContainText('Turnover Checklist')
  await expect(warnings.first()).toContainText('40%')

  // Cedar Lodge (no checklist assigned) has no warning badge
  const cedarRow = page.getByRole('row', { name: /Cedar Lodge/ }).first()
  await expect(cedarRow.getByTestId('checklist-warning')).toHaveCount(0)
})

test.describe('P3-E50 partner timesheet duplication', () => {
  // Thursday 2026-10-08 at noon: Wednesday 2026-10-07 is in waitingDays, where Casey Lane clocked in/out
  // at Elm Street Flat (11:00–13:00) and her partner Devon Marsh forgot to log a timesheet.
  test.use({ today: '2026-10-08' })

  test('duplicates a waiting partner timesheet in 2 clicks as a draft, posts the Camelo note, clears the missing hold, and logs attribution', async ({
    page,
    world,
  }) => {
    const period = world.waitingDays[0]
    await open(page, 'review', { period })

    // Both the waiting row action and the "Scheduled but no timesheet" row offer partner duplication
    const dupUpper = page.getByRole('button', { name: 'Duplicate for Devon Marsh' })
    await expect(dupUpper).toBeVisible()
    await expect(page.getByRole('button', { name: /Duplicate Casey Lane.*times/ })).toBeVisible()
    const waitingPill = page.getByTestId('hold-reason-partner_missing').filter({ hasText: "Waiting for Devon Marsh's timesheet" })
    await expect(waitingPill).toHaveCount(1)

    // Click Duplicate for Devon Marsh -> opens Confirm banner immediately with copied times
    await dupUpper.click()
    const box = page.getByRole('dialog', { name: 'Confirm change' })
    await expect(box).toContainText("Duplicate Casey Lane's timesheet for Devon Marsh in Camelo?")
    await expect(box).toContainText('11:00 AM – 1:00 PM (2h 00m)')
    await box.getByRole('button', { name: 'Yes, add' }).click()
    await expect(box).toContainText('1 of 1 added in Camelo.')
    await box.getByRole('button', { name: 'Done' }).click()

    // Duplicated once with automatic Camelo attribution comment; Duplicate button and partner_missing hold disappear
    expect(await asked('draftTimesheet')).toBe(1)
    expect(await asked('createComment')).toBe(1)
    await expect(page.getByRole('button', { name: 'Duplicate for Devon Marsh' })).toHaveCount(0)
    await expect(waitingPill).toHaveCount(0)
    await expect(page.getByRole('row', { name: /Devon Marsh.*Elm Street Flat.*draft$/ })).toHaveCount(1)
    await expect(page.getByText(/Duplicated from Casey Lane's timesheet/)).toBeVisible()

    // Change log records the duplicated source attribution
    const log = await changeLog(page, period)
    await expect(log).toHaveCount(1)
    await expect(log).toContainText('dev@example.com · create · Devon Marsh')
    await expect(log).toContainText('(duplicated from Casey Lane)')
  })
})
