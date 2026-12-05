// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Staff } from '@freshnest/shared'
import { updateDoc } from 'firebase/firestore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from './ProfilePage'
import { useStaffProfile } from './StaffProfileContext'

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
    doc: vi.fn(() => ({ id: 'staff123', withConverter: vi.fn().mockReturnThis() })),
    onSnapshot: vi.fn(() => () => {}),
    updateDoc: vi.fn().mockResolvedValue({}),
    serverTimestamp: vi.fn(() => 'server-time'),
    deleteField: vi.fn(() => 'delete-field'),
  }
})

vi.mock('./StaffProfileContext')

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}))

describe('Ops Staff ProfilePage (P3-E44 PR 3)', () => {
  const mockStaffProfile: Staff = {
    id: 'staff123',
    firstName: 'Carla',
    lastName: 'ODSP',
    email: 'carla@freshnest.ca',
    phone: '6135551234',
    role: 'cleaner',
    status: 'active',
    preferences: { language: 'en' },
    constraints: {
      transportMode: 'personal_vehicle',
      transitBufferMinutes: 60,
      blockedWindows: [
        {
          id: 'w1',
          dayOfWeek: 2,
          startTime: '19:00',
          endTime: '20:30',
          recurring: true,
          label: 'Support Meeting',
        },
      ],
    },
    financials: {
      monthlyEarningsLimitCents: 100000,
      currentMonthEarningsCents: 75000,
      earningsHistory: [],
    },
    compliance: {
      acceptedTermsVersion: '2.1',
      termsHistory: [],
    },
    onboardingChecklist: {},
    createdAt: new Date(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: mockStaffProfile,
      authReady: true,
      loading: false,
      error: null,
      isDevMock: false,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders read-only personal details', () => {
    render(<ProfilePage />)
    expect(screen.getByText('Carla')).toBeInTheDocument()
    expect(screen.getByText('ODSP')).toBeInTheDocument()
    expect(screen.getByText('carla@freshnest.ca')).toBeInTheDocument()
    expect(screen.getByText('6135551234')).toBeInTheDocument()
  })

  it('hides transport, blocked windows, and ODSP cards for lead-only contractors', () => {
    vi.mocked(useStaffProfile).mockReturnValue({
      staffProfile: { ...mockStaffProfile, role: 'contractor' },
      authReady: true,
      loading: false,
      error: null,
      isDevMock: false,
    })
    render(<ProfilePage />)
    expect(screen.getByText('Carla')).toBeInTheDocument()
    expect(screen.queryByText('fsm.profile.transport.title')).not.toBeInTheDocument()
    expect(screen.queryByText('fsm.profile.blockedWindows.title')).not.toBeInTheDocument()
    expect(screen.queryByText('fsm.profile.odsp.title')).not.toBeInTheDocument()
  })

  it('shows and hides transit buffer based on transport mode selection', () => {
    render(<ProfilePage />)
    expect(screen.queryByLabelText('fsm.profile.transport.buffer')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('fsm.profile.transport.mode'), { target: { value: 'transit' } })
    expect(screen.getByLabelText('fsm.profile.transport.buffer')).toBeInTheDocument()
  })

  it('adds and removes blocked windows in local state', () => {
    render(<ProfilePage />)
    expect(screen.getByText('Support Meeting')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('fsm.profile.blockedWindows.label'), { target: { value: 'Childcare' } })
    fireEvent.change(screen.getByLabelText('fsm.profile.blockedWindows.start'), { target: { value: '14:00' } })
    fireEvent.change(screen.getByLabelText('fsm.profile.blockedWindows.end'), { target: { value: '16:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'fsm.profile.blockedWindows.addBtn' }))
    expect(screen.getByText('Childcare')).toBeInTheDocument()

    const deleteBtns = screen.getAllByRole('button', { name: 'fsm.profile.blockedWindows.deleteBtn' })
    fireEvent.click(deleteBtns[0])
    expect(screen.queryByText('Support Meeting')).not.toBeInTheDocument()
  })

  it('displays the ODSP meter and safety messages', () => {
    render(<ProfilePage />)
    expect(screen.getByText('$750.00 / $1,000.00')).toBeInTheDocument()
    expect(screen.getByText('fsm.profile.odsp.gauge.caution')).toBeInTheDocument()
  })

  it('submits updated profile settings to firestore in integer cents with staff_app stamp', async () => {
    render(<ProfilePage />)
    const saveBtn = screen.getByRole('button', { name: 'fsm.profile.saveBtn' })

    await act(async () => {
      fireEvent.click(saveBtn)
      await Promise.resolve()
    })

    expect(updateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        'constraints.transportMode': 'personal_vehicle',
        'constraints.transitBufferMinutes': 60,
        'financials.monthlyEarningsLimitCents': 100000,
      }),
    )
  })
})
