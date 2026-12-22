// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import AdminPlannerPage from './AdminPlannerPage'

const mocks = vi.hoisted(() => ({
  fetchPlannerDataset: vi.fn(),
  saveNativeVisit: vi.fn(),
  createRecurringSeries: vi.fn(),
  updateRecurringSeries: vi.fn(),
  cancelNativeVisit: vi.fn(),
}))

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuthContext: () => ({
    isAuthorized: true,
    isOwner: true,
    role: 'owner',
    email: 'lauren@freshnestco.ca',
  }),
}))

vi.mock('../lib/planner', () => ({
  fetchPlannerDataset: mocks.fetchPlannerDataset,
  saveNativeVisit: mocks.saveNativeVisit,
  createRecurringSeries: mocks.createRecurringSeries,
  updateRecurringSeries: mocks.updateRecurringSeries,
  cancelNativeVisit: mocks.cancelNativeVisit,
}))

describe('AdminPlannerPage (P12 Lauren, P16 Ryan, P9 Mike)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    vi.clearAllMocks()
    mocks.fetchPlannerDataset.mockResolvedValue({
      visits: [],
      staff: [
        {
          uid: 'u-brenda',
          name: 'Brenda Côté',
          role: 'lead',
          language: 'fr',
          availability: [{ dayOfWeek: 1, state: 'preferred' }],
          blockedWindows: [],
        },
        {
          uid: 'u-mike',
          name: 'Mike Tremblay',
          role: 'cleaner',
          language: 'en',
          availability: [{ dayOfWeek: 1, state: 'available' }],
          blockedWindows: [{ dayOfWeek: 1, startTime: '17:00', endTime: '19:00', recurring: true }],
        },
      ],
      sites: [
        {
          siteId: 'site-1',
          clientId: 'c-1',
          clientName: 'Diane Lafleur',
          siteName: 'Maison Lafleur',
          address: '123 Pitt St, Cornwall ON',
        },
      ],
      approvedTimeOffByUid: {},
    })
    mocks.createRecurringSeries.mockResolvedValue({
      seriesId: 'ser-1',
      createdVisitIds: ['v1', 'v2', 'v3', 'v4', 'v5'],
      skippedDates: [],
    })
    mocks.saveNativeVisit.mockResolvedValue({ id: 'v-new', rev: 1 })
  })

  afterEach(() => {
    cleanup()
  })

  it('opens Fit it for me Spotfinder, picks a 2-cleaner slot, and creates a biweekly series', async () => {
    render(<AdminPlannerPage />)
    expect(await screen.findByText('Brenda Côté')).toBeTruthy()

    // Open Spotfinder -> pick first 2-cleaner slot
    fireEvent.click(screen.getByRole('button', { name: /fit it for me/i }))
    const useBtns = await screen.findAllByRole('button', { name: /use this slot/i })
    expect(useBtns.length).toBeGreaterThan(0)
    fireEvent.click(useBtns[0])

    // Composer opens pre-filled -> pick biweekly cadence and save
    fireEvent.change(screen.getByLabelText(/recurrence/i), { target: { value: 'biweekly' } })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(() => expect(mocks.createRecurringSeries).toHaveBeenCalledTimes(1))
  })
})
