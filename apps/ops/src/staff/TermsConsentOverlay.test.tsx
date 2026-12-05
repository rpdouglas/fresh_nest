// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Staff } from '@freshnest/shared'
import { updateDoc } from 'firebase/firestore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStaffProfile } from './StaffProfileContext'
import { TermsConsentOverlay } from './TermsConsentOverlay'

vi.mock('../lib/firebase', () => ({
  isFirebaseConfigured: true,
  getOpsDb: () => ({}),
  getOpsAuth: () => ({ currentUser: { email: 'brenda@freshnest.test' } }),
}))

vi.mock('firebase/firestore', () => {
  const collectionRef = {
    withConverter: vi.fn().mockReturnThis(),
  }
  return {
    collection: vi.fn(() => collectionRef),
    doc: vi.fn(() => ({ id: 'staff123' })),
    updateDoc: vi.fn().mockResolvedValue({}),
    serverTimestamp: vi.fn(() => 'server-time'),
    arrayUnion: vi.fn((val: unknown) => val),
  }
})

vi.mock('./StaffProfileContext')

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { version?: string }) =>
      options?.version ? `${key} ${options.version}` : key,
    i18n: { language: 'en' },
  }),
}))

describe('Ops Staff TermsConsentOverlay (P3-E44 PR 3)', () => {
  const mockStaffProfile: Staff = {
    id: 'staff123',
    firstName: 'Ahmed',
    lastName: 'ESL',
    email: 'ahmed@freshnest.ca',
    phone: '6135559999',
    role: 'cleaner',
    status: 'active',
    preferences: { language: 'en' },
    constraints: { transportMode: 'personal_vehicle', transitBufferMinutes: 60, blockedWindows: [] },
    financials: { monthlyEarningsLimitCents: 100000, currentMonthEarningsCents: 0, earningsHistory: [] },
    compliance: {
      acceptedTermsVersion: '2.0',
      termsHistory: [],
    },
    onboardingChecklist: {},
    createdAt: new Date(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders nothing when profile is not loaded', () => {
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: null,
      authReady: false,
      loading: false,
      error: null,
      isDevMock: false,
    })

    const { container } = render(<TermsConsentOverlay />)
    expect(container.firstChild).toBeNull()
  })

  it('renders nothing when terms are up to date', () => {
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: {
        ...mockStaffProfile,
        compliance: { acceptedTermsVersion: '2.1', termsHistory: [] },
      },
      authReady: true,
      loading: false,
      error: null,
      isDevMock: false,
    })

    const { container } = render(<TermsConsentOverlay />)
    expect(container.firstChild).toBeNull()
  })

  it('renders consent overlay when acceptedTermsVersion is null', () => {
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: {
        ...mockStaffProfile,
        compliance: { acceptedTermsVersion: null, termsHistory: [] },
      },
      authReady: true,
      loading: false,
      error: null,
      isDevMock: false,
    })

    render(<TermsConsentOverlay />)
    expect(screen.getByText('fsm.compliance.terms.title')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'fsm.compliance.terms.acceptBtn' })).toBeDisabled()
  })

  it('enables accept button when checkbox is checked and calls updateDoc on click', async () => {
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: mockStaffProfile,
      authReady: true,
      loading: false,
      error: null,
      isDevMock: false,
    })

    render(<TermsConsentOverlay />)
    const checkbox = screen.getByRole('checkbox')
    fireEvent.click(checkbox)
    expect(checkbox).toBeChecked()

    const acceptBtn = screen.getByRole('button', { name: 'fsm.compliance.terms.acceptBtn' })
    expect(acceptBtn).not.toBeDisabled()

    await act(async () => {
      fireEvent.click(acceptBtn)
      await Promise.resolve()
    })
    expect(updateDoc).toHaveBeenCalledTimes(1)
  })
})
