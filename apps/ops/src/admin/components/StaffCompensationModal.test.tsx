// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Staff } from '@freshnest/shared'
import '../../i18n'
import { StaffCompensationModal } from './StaffCompensationModal'

const setStaffPayRate = vi.fn()
const linkStaffCameloId = vi.fn()

vi.mock('../lib/masterRecords', () => ({
  setStaffPayRate: (...args: unknown[]) => setStaffPayRate(...args),
  linkStaffCameloId: (...args: unknown[]) => linkStaffCameloId(...args),
}))

const sampleStaff: Staff = {
  id: 'staff-brenda',
  firstName: 'Brenda',
  lastName: 'Cote',
  email: 'brenda@freshnestco.ca',
  phone: '613-555-0101',
  role: 'lead',
  status: 'active',
  preferences: { language: 'fr' },
  constraints: { transportMode: 'personal_vehicle', transitBufferMinutes: 30, blockedWindows: [] },
  financials: { monthlyEarningsLimitCents: null, currentMonthEarningsCents: 0, earningsHistory: [] },
  compliance: { acceptedTermsVersion: '1.0', termsHistory: [] },
  onboardingChecklist: {},
  cameloEmployeeId: 'cam-u1',
  currentHourlyRateCents: 2100,
  payRateHistory: [
    {
      effectiveFrom: '2026-01-01',
      hourlyRateCents: 2100,
      setAt: new Date('2026-01-01'),
      setBy: 'lauren@freshnestco.ca',
      reason: 'Initial rate',
    },
  ],
  createdAt: new Date('2026-01-01'),
}

beforeEach(() => {
  vi.clearAllMocks()
  setStaffPayRate.mockResolvedValue({
    staffUid: 'staff-brenda',
    effectiveFrom: '2026-12-21',
    hourlyRateCents: 2350,
    currentHourlyRateCents: 2350,
    historyCount: 2,
  })
  linkStaffCameloId.mockResolvedValue({ staffUid: 'staff-brenda', cameloEmployeeId: 'cam-u2' })
})

afterEach(() => {
  cleanup()
})

describe('P3-E56 PR 2 StaffCompensationModal', () => {
  it('allows Owner (P12 Lauren) to save a new integer-cent hourly pay rate and update Camelo link', async () => {
    render(<StaffCompensationModal staff={sampleStaff} isOwner onClose={vi.fn()} />)

    expect(screen.queryByTestId('owner-only-rate-note')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Effective date'), { target: { value: '2026-12-21' } })
    fireEvent.change(screen.getByLabelText('Hourly rate (CAD)'), { target: { value: '23.50' } })
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Annual raise' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save pay rate' }))

    await waitFor(() => {
      expect(setStaffPayRate).toHaveBeenCalledWith({
        staffUid: 'staff-brenda',
        effectiveFrom: '2026-12-21',
        hourlyRateCents: 2350,
        reason: 'Annual raise',
      })
    })
  })

  it('shows read-only pay rate history with Owner-only note for Manager (P16 Ryan), while allowing Camelo link edits', async () => {
    render(<StaffCompensationModal staff={sampleStaff} isOwner={false} onClose={vi.fn()} />)

    expect(screen.getByTestId('owner-only-rate-note')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save pay rate' })).not.toBeInTheDocument()
    expect(screen.getByText('2026-01-01')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Camelo employee ID'), { target: { value: 'cam-u2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Camelo link' }))

    await waitFor(() => {
      expect(linkStaffCameloId).toHaveBeenCalledWith({
        staffUid: 'staff-brenda',
        cameloEmployeeId: 'cam-u2',
      })
    })
  })
})
