// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { DEFAULT_POLICY_SETTINGS, type Booking } from '@freshnest/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import type { Editor } from '../useEditor'
import TodayCrmSection from './TodayCrmSection'

vi.mock('../../lib/firebase', () => ({
  isFirebaseConfigured: true,
  getOpsDb: () => ({}),
  getOpsAuth: () => ({ currentUser: { email: 'lauren@freshnest.ca' } }),
  getOpsFunctions: () => ({}),
  getOpsDatabaseId: () => '(default)',
}))

const mockLeads: Booking[] = [
  {
    id: 'lead-overdue',
    firstName: 'Diane',
    lastName: 'Lafleur',
    email: 'diane@example.com',
    phone: '613-555-0142',
    address: '123 Pitt St, Cornwall ON',
    serviceType: 'standard',
    propertyType: '3-4bed',
    bedrooms: 3,
    bathrooms: 2,
    pets: false,
    frequency: 'biweekly',
    preferredDate: '2026-12-10',
    addOns: [],
    language: 'fr',
    leadSource: 'organic',
    status: 'pending',
    assignedTo: null,
    isAirbnb: false,
    photoConfirmation: false,
    fsmAppointmentId: null,
    createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
    pipeline: {
      stage: 'new',
      ownerEmail: 'lauren@freshnest.ca',
      ownerRole: 'owner',
      needsSiteVisit: false,
      firstContactAt: null,
      nextFollowUpDate: '2026-12-01',
    },
  },
  {
    id: 'lead-won-unsynced',
    firstName: 'Travis',
    lastName: 'McLeod',
    email: 'travis@example.com',
    phone: '613-555-0199',
    address: '45 Water St, Cornwall ON',
    serviceType: 'deep',
    propertyType: '1-2bed',
    bedrooms: 2,
    bathrooms: 1,
    pets: false,
    frequency: 'one-time',
    preferredDate: '2026-12-12',
    addOns: [],
    language: 'en',
    leadSource: 'google',
    status: 'confirmed',
    assignedTo: null,
    isAirbnb: false,
    photoConfirmation: false,
    fsmAppointmentId: null,
    createdAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
    pipeline: {
      stage: 'won',
      ownerEmail: 'ryan@freshnest.ca',
      ownerRole: 'manager',
      needsSiteVisit: false,
    },
  },
]

vi.mock('../../admin/components/hooks/usePolicySettings', () => ({
  usePolicySettings: () => ({ policy: DEFAULT_POLICY_SETTINGS, loading: false }),
}))

vi.mock('../../admin/components/hooks/usePipeline', () => ({
  usePipeline: () => ({
    allLeads: mockLeads,
    counts: { allOpen: 1 },
    loading: false,
  }),
}))

vi.mock('../../admin/components/hooks/useBookingCounts', () => ({
  useBookingCounts: () => ({
    data: { totalCount: 142, pendingCount: 4 },
    isLoading: false,
  }),
}))

vi.mock('../../admin/components/hooks/useAgreements', () => ({
  useAgreements: () => ({
    agreements: [],
    awaitingSignatureCount: 2,
    loading: false,
  }),
}))

vi.mock('../../admin/components/hooks/useAdminNavBadges', () => ({
  LEADS_BADGE_QUERY_KEY: ['admin', 'leads-badge'],
  usePendingReviewsCount: () => ({ data: 3 }),
}))

function renderToday(editor: Editor, handlers?: Partial<Parameters<typeof TodayCrmSection>[0]>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onOpenPalette = handlers?.onOpenPalette ?? vi.fn()
  const onNewBooking = handlers?.onNewBooking ?? vi.fn()
  const onNewAgreement = handlers?.onNewAgreement ?? vi.fn()
  const onRegisterStaff = handlers?.onRegisterStaff ?? vi.fn()

  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TodayCrmSection
          editor={editor}
          onOpenPalette={onOpenPalette}
          onNewBooking={onNewBooking}
          onNewAgreement={onNewAgreement}
          onRegisterStaff={onRegisterStaff}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onOpenPalette, onNewBooking, onNewAgreement, onRegisterStaff }
}

describe('Unified TodayCrmSection (P3-E44 PR 5)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('shows P12 Lauren CRM attention queue (clean root links), My Leads, KPIs, and quick actions', () => {
    const callbacks = renderToday({
      token: 'firebase-id-token',
      email: 'lauren@freshnest.ca',
      role: 'office',
      claimRole: 'owner',
    })

    // Sales & CRM attention card uses distinct heading (never collides with Camelo "Needs attention")
    expect(screen.getByRole('heading', { name: 'Sales & CRM attention' })).toBeInTheDocument()

    // Clean root deep links (no /admin prefix!)
    expect(screen.getByRole('link', { name: /Won leads not yet pushed to Camelo/i })).toHaveAttribute(
      'href',
      '/leads?filter=unsynced&owner=all',
    )
    expect(screen.getByRole('link', { name: /Agreements awaiting signature/i })).toHaveAttribute(
      'href',
      '/agreements?status=sent',
    )
    expect(screen.getByRole('link', { name: /Pending bookings awaiting confirmation/i })).toHaveAttribute(
      'href',
      '/bookings?status=pending',
    )

    // My Leads shows Diane (owned by Lauren) with /leads/:id link + one-tap tel: link
    expect(screen.getByText('Diane Lafleur')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open Diane Lafleur/i })).toHaveAttribute('href', '/leads/lead-overdue')
    expect(screen.getByRole('link', { name: /Call Diane Lafleur/i })).toHaveAttribute('href', 'tel:6135550142')

    // Exact booking count KPI
    expect(screen.getByText('142')).toBeInTheDocument()

    // Quick Actions work
    fireEvent.click(screen.getByRole('button', { name: /New Booking/i }))
    expect(callbacks.onNewBooking).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Quick jump/i }))
    expect(callbacks.onOpenPalette).toHaveBeenCalledTimes(1)
  })

  it('skips live Firestore triage cards in dev pretend-Camelo mode while keeping quick actions', () => {
    renderToday({
      token: 'dev:lauren@example.com',
      email: 'lauren@example.com',
      role: 'office',
      claimRole: 'owner',
    })

    expect(screen.getByRole('heading', { name: 'Sales & CRM' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /New Booking/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sales & CRM attention' })).not.toBeInTheDocument()
  })
})
