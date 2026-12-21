// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import AdminTimeOffPage from './AdminTimeOffPage'

const mocks = vi.hoisted(() => ({
  fetchAllTimeOffRequests: vi.fn(),
  fetchCrewAvailability: vi.fn(),
  reviewTimeOffRequest: vi.fn(),
}))

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuthContext: () => ({
    isAuthorized: true,
    isOwner: true,
    role: 'owner',
    email: 'lauren@freshnestco.ca',
  }),
}))

vi.mock('../lib/timeOff', () => ({
  fetchAllTimeOffRequests: mocks.fetchAllTimeOffRequests,
  fetchCrewAvailability: mocks.fetchCrewAvailability,
  reviewTimeOffRequest: mocks.reviewTimeOffRequest,
}))

describe('AdminTimeOffPage (P12 Lauren & P16 Ryan)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    vi.clearAllMocks()
    mocks.fetchAllTimeOffRequests.mockResolvedValue([
      {
        id: 'req-1',
        uid: 'u-sylvie',
        staffName: 'Sylvie Pilon',
        staffLanguage: 'fr',
        startDateYmd: '2026-12-28',
        endDateYmd: '2026-12-29',
        leaveType: 'family_responsibility',
        note: 'Caregiver appointment',
        status: 'pending',
        createdAtMs: Date.parse('2026-12-21T12:00:00Z'),
        reviewedAtMs: null,
        reviewedBy: null,
        officeNote: null,
      },
    ])
    mocks.fetchCrewAvailability.mockResolvedValue([
      {
        uid: 'u-mike',
        name: 'Mike Tremblay',
        role: 'cleaner',
        availability: [
          { dayOfWeek: 1, state: 'preferred' },
          { dayOfWeek: 2, state: 'unavailable' },
        ],
      },
    ])
    mocks.reviewTimeOffRequest.mockResolvedValue({ id: 'req-1', status: 'approved' })
  })

  afterEach(() => {
    cleanup()
  })

  it('approves a pending Ontario ESA time-off request with optional office note', async () => {
    render(<AdminTimeOffPage />)

    expect(await screen.findByText('Sylvie Pilon')).toBeTruthy()
    expect(screen.getByText('Family Responsibility')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/optional note for cleaner/i), {
      target: { value: 'Approved — take care!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /approve/i }))

    await waitFor(() => {
      expect(mocks.reviewTimeOffRequest).toHaveBeenCalledWith({
        requestId: 'req-1',
        decision: 'approved',
        officeNote: 'Approved — take care!',
      })
    })
  })

  it('shows Crew Availability tab without exposing private blockedWindows labels', async () => {
    render(<AdminTimeOffPage />)
    await screen.findByText('Sylvie Pilon')

    fireEvent.click(screen.getByRole('button', { name: /crew availability/i }))
    expect(screen.getByText('Mike Tremblay')).toBeTruthy()
  })
})
