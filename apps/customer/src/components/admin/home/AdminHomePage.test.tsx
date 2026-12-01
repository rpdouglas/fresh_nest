import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { User } from 'firebase/auth'
import { DEFAULT_POLICY_SETTINGS, type Booking } from '@freshnest/shared'
import { AdminHomePage } from './AdminHomePage'
import {
  AdminAuthProvider,
  AdminShellActionsProvider,
  type AdminAuthState,
  type AdminShellActions,
} from '../layout/AdminAuthContext'

vi.mock('@/lib/firebase/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && typeof opts.name === 'string'
        ? `${key}:${opts.name}`
        : opts && typeof opts.rate === 'number'
          ? `${key}:${opts.rate}`
          : key,
    i18n: { language: 'en' },
  }),
}))

const mockLeads: Booking[] = [
  {
    id: 'lead-overdue-ryan',
    firstName: 'Diane',
    lastName: 'Lafleur',
    email: 'diane@example.ca',
    phone: '613-555-0101',
    language: 'fr',
    propertyType: '3-4bed',
    bedrooms: 3,
    bathrooms: 2,
    frequency: 'biweekly',
    pets: false,
    address: '12 Rue Pitt, Cornwall ON',
    serviceType: 'standard',
    addOns: [],
    preferredDate: '2026-12-05',
    leadSource: 'organic',
    status: 'pending',
    assignedTo: null,
    isAirbnb: false,
    photoConfirmation: false,
    // Old enough to exceed 2h SLA
    createdAt: new Date('2026-10-01T10:00:00.000Z'),
    pipeline: {
      stage: 'new',
      ownerEmail: 'ryan@freshnest.ca',
      ownerRole: 'manager',
      needsSiteVisit: false,
    },
  },
  {
    id: 'lead-won-unsynced',
    firstName: 'Travis',
    lastName: 'McLeod',
    email: 'travis@example.ca',
    phone: '613-555-0102',
    language: 'en',
    propertyType: '3-4bed',
    bedrooms: 3,
    bathrooms: 2,
    frequency: 'one-time',
    pets: false,
    address: '88 Second St, Cornwall ON',
    serviceType: 'deep',
    addOns: [],
    preferredDate: '2026-12-06',
    leadSource: 'google',
    status: 'confirmed',
    assignedTo: null,
    isAirbnb: false,
    photoConfirmation: false,
    createdAt: new Date('2026-11-20T10:00:00.000Z'),
    pipeline: {
      stage: 'won',
      ownerEmail: 'lauren@freshnest.ca',
      ownerRole: 'owner',
      needsSiteVisit: false,
    },
  },
]

vi.mock('../hooks/usePolicySettings', () => ({
  usePolicySettings: () => ({ policy: DEFAULT_POLICY_SETTINGS }),
}))

vi.mock('../hooks/usePipeline', () => ({
  usePipeline: () => ({
    leads: mockLeads,
    allLeads: mockLeads,
    counts: { myOpen: 1, unassignedOpen: 0, allOpen: 1 },
    loading: false,
    error: null,
  }),
}))

vi.mock('../hooks/useBookingCounts', () => ({
  useBookingCounts: () => ({
    data: { totalCount: 120, pendingCount: 14, confirmedCount: 80 },
    isLoading: false,
  }),
}))

vi.mock('../hooks/useAgreements', () => ({
  useAgreements: () => ({
    agreements: [{ id: 'ag-1', status: 'sent', signedAt: null }],
    awaitingSignatureCount: 1,
    isLoading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

vi.mock('../hooks/useAdminNavBadges', () => ({
  LEADS_BADGE_QUERY_KEY: ['leadsAttentionCount'],
  usePendingReviewsCount: () => ({ data: 3, isLoading: false }),
}))

describe('AdminHomePage (P3-E43)', () => {
  let actions: AdminShellActions

  beforeEach(() => {
    actions = {
      openCommandPalette: vi.fn(),
      openNewBooking: vi.fn(),
      openNewAgreement: vi.fn(),
      openRegisterStaff: vi.fn(),
    }
  })

  function renderHome(email: string, isOwner: boolean) {
    const queryClient = new QueryClient()
    const auth: AdminAuthState = {
      user: { uid: 'u1', email, displayName: isOwner ? 'Lauren' : 'Ryan', photoURL: null } as User,
      loading: false,
      checkingAccess: false,
      isAuthorized: true,
      officeRole: isOwner ? 'owner' : 'manager',
      isOwner,
      authError: null,
      handleSignIn: vi.fn(),
      handleSignOut: vi.fn(),
    }
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminAuthProvider value={auth}>
            <AdminShellActionsProvider actions={actions}>
              <AdminHomePage />
            </AdminShellActionsProvider>
          </AdminAuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('surfaces live Needs Attention counts (incl. Won unsynced to Camelo & 120-booking aggregates) and Ops Hub bridge links', () => {
    renderHome('lauren@freshnest.ca', true)

    expect(screen.getByText('admin.home.needsAttention.overdueLeads')).toBeInTheDocument()
    expect(screen.getByText('admin.home.needsAttention.unsyncedWon')).toBeInTheDocument()
    expect(screen.getByText('admin.home.needsAttention.awaitingAgreements')).toBeInTheDocument()
    expect(screen.getByText('admin.home.needsAttention.pendingBookings')).toBeInTheDocument()
    expect(screen.getByText('admin.home.needsAttention.pendingReviews')).toBeInTheDocument()

    // Exact 120 total bookings & 14 pending bookings shown from aggregate hook
    expect(screen.getByText('120')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()

    // Ops Hub bridge links match apps/ops/src/lib/hubs.ts views
    const scheduleLink = screen.getByRole('link', { name: 'admin.home.opsHub.schedule' })
    expect(scheduleLink).toHaveAttribute('href', 'https://ops.freshnestco.ca/?view=teams')
    expect(scheduleLink).toHaveAttribute('target', '_blank')

    // Quick actions invoke shell modal triggers
    fireEvent.click(screen.getByRole('button', { name: 'admin.home.quickActions.newBooking' }))
    expect(actions.openNewBooking).toHaveBeenCalledTimes(1)
  })

  it('shows only Ryan’s open leads in My Leads with deep link and tel: link (P16 Ryan)', () => {
    renderHome('ryan@freshnest.ca', false)

    const openLink = screen.getByRole('link', { name: 'admin.home.myLeads.openLead:Diane Lafleur' })
    expect(openLink).toHaveAttribute('href', '/admin/leads/lead-overdue-ryan')
    const callLink = screen.getByRole('link', { name: 'admin.home.myLeads.callLead:Diane Lafleur' })
    expect(callLink).toHaveAttribute('href', 'tel:6135550101')
    expect(screen.queryByText('Travis McLeod')).not.toBeInTheDocument()
  })
})
