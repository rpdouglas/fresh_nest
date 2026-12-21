// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import i18n from '../i18n'
import { AvailabilityTimeOffSection } from './AvailabilityTimeOffSection'

const mocks = vi.hoisted(() => ({
  saveMyWeeklyAvailability: vi.fn(),
  requestTimeOff: vi.fn(),
  cancelMyTimeOffRequest: vi.fn(),
  fetchMyTimeOffRequests: vi.fn(),
}))

vi.mock('../lib/firebase', () => ({
  isFirebaseConfigured: true,
}))

vi.mock('../admin/lib/timeOff', () => ({
  saveMyWeeklyAvailability: mocks.saveMyWeeklyAvailability,
  requestTimeOff: mocks.requestTimeOff,
  cancelMyTimeOffRequest: mocks.cancelMyTimeOffRequest,
  fetchMyTimeOffRequests: mocks.fetchMyTimeOffRequests,
}))

describe('AvailabilityTimeOffSection (P14 Sylvie FR & P9 Mike)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('fr')
    vi.clearAllMocks()
    mocks.fetchMyTimeOffRequests.mockResolvedValue([])
    mocks.saveMyWeeklyAvailability.mockResolvedValue({ saved: true, days: 7 })
    mocks.requestTimeOff.mockResolvedValue({ id: 'req-9', status: 'pending' })
  })

  afterEach(() => {
    cleanup()
  })

  it('saves French weekly availability and submits an Ontario ESA leave request', async () => {
    render(<AvailabilityTimeOffSection staffUid="u-sylvie" isDevMock={false} />)

    fireEvent.click(screen.getByRole('button', { name: /enregistrer mes disponibilités/i }))
    await waitFor(() => expect(mocks.saveMyWeeklyAvailability).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText(/date de début/i), { target: { value: '2026-12-28' } })
    fireEvent.change(screen.getByLabelText(/date de fin/i), { target: { value: '2026-12-29' } })
    fireEvent.change(screen.getByLabelText(/type de congé/i), { target: { value: 'family_responsibility' } })
    fireEvent.click(screen.getByRole('button', { name: /envoyer la demande/i }))

    await waitFor(() => {
      expect(mocks.requestTimeOff).toHaveBeenCalledWith({
        startDateYmd: '2026-12-28',
        endDateYmd: '2026-12-29',
        leaveType: 'family_responsibility',
        note: null,
      })
    })
  })
})
