// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { DEFAULT_POLICY_SETTINGS, type Booking } from '@freshnest/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import { IncomingQuotesCard } from './IncomingQuotesCard'
import { MyFollowUpsCard } from './MyFollowUpsCard'
import { SalesAttentionGroup } from './SalesAttentionGroup'
import { ThisMonthCrmCard } from './ThisMonthCrmCard'
import { TodayKpiStrip } from './TodayKpiStrip'
import { useTodayCrmData } from './useTodayCrmData'

vi.mock('../../lib/firebase', () => ({
  isFirebaseConfigured: true,
  getOpsDb: () => ({}),
  getOpsAuth: () => ({ currentUser: { email: 'lauren@freshnest.ca' } }),
  getOpsFunctions: () => ({}),
  getOpsDatabaseId: () => '(default)',
}))

const mockLeads: Booking[] = [
  {
    id: 'abcd1234-new-quote',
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
      nextFollowUpDate: null,
    },
  },
  {
    id: 'efgh5678-followup',
    firstName: 'Margaret',
    lastName: 'Storey',
    email: 'margaret@example.com',
    phone: '613-555-0177',
    address: '88 Second St, Cornwall ON',
    serviceType: 'deep',
    propertyType: '1-2bed',
    bedrooms: 2,
    bathrooms: 1,
    pets: false,
    frequency: 'one-time',
    preferredDate: '2026-12-14',
    addOns: [],
    language: 'en',
    leadSource: 'phone',
    status: 'pending',
    assignedTo: null,
    isAirbnb: false,
    photoConfirmation: false,
    fsmAppointmentId: null,
    createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    pipeline: {
      stage: 'quoted',
      ownerEmail: 'lauren@freshnest.ca',
      ownerRole: 'owner',
      needsSiteVisit: false,
      firstContactAt: new Date(Date.now() - 20 * 60 * 60 * 1000),
      nextFollowUpDate: '2026-12-08',
      quotedPriceCents: 24500,
    },
  },
  {
    id: 'won-unsynced-1',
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
    counts: { allOpen: 2 },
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
  LEADS_BADGE_QUERY_KEY: ['leadsAttentionCount'],
  usePendingReviewsCount: () => ({ data: 3 }),
}))

function BusinessHomeHarness({
  token,
  email,
  onOpen = vi.fn(),
  onNewBooking = vi.fn(),
  onOpenPalette = vi.fn(),
}: {
  token: string
  email: string
  onOpen?: () => void
  onNewBooking?: () => void
  onOpenPalette?: () => void
}) {
  const crm = useTodayCrmData(token, email)
  return (
    <div>
      <TodayKpiStrip
        crm={crm}
        unapprovedTimesheets={5}
        billedThisPeriod={3420}
        toInvoiceAmount={890}
        toInvoiceDays={3}
        onOpen={onOpen}
        actions={{
          onOpenPalette,
          onNewBooking,
          onNewAgreement: vi.fn(),
          onRegisterStaff: vi.fn(),
        }}
      />
      <SalesAttentionGroup crm={crm} />
      <IncomingQuotesCard quotes={crm.incomingQuotes} policy={crm.policy} loading={crm.loading} live={crm.live} />
      <MyFollowUpsCard leads={crm.myActiveFollowUps} policy={crm.policy} loading={crm.loading} live={crm.live} />
      <ThisMonthCrmCard crm={crm} />
    </div>
  )
}

describe('P3-E45 Unified Business Home (/today)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('splits Incoming Quotes (new) and My Active Follow-Ups (non-overlapping) with EN/FR badges, Ref #, KPIs, and Sales & Quotes attention', () => {
    const onNewBooking = vi.fn()
    const onOpenPalette = vi.fn()
    const onOpen = vi.fn()
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <BusinessHomeHarness
            token="firebase-id-token"
            email="lauren@freshnest.ca"
            onOpen={onOpen}
            onNewBooking={onNewBooking}
            onOpenPalette={onOpenPalette}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // 4 Cross-domain KPI tiles
    expect(screen.getByRole('link', { name: /Open leads/i })).toHaveAttribute('href', '/leads')
    expect(screen.getByRole('link', { name: /Pending quotes/i })).toHaveAttribute('href', '/bookings?status=pending')
    expect(screen.getByRole('button', { name: /Timesheets to approve/i })).toHaveTextContent('5')
    expect(screen.getByRole('button', { name: /Billed this period/i })).toHaveTextContent('$3,420')

    // Unified Sales & Quotes attention sub-group inside Needs attention
    const salesGroup = screen.getByRole('group', { name: 'Sales & Quotes' })
    expect(within(salesGroup).getByText(/Won leads not yet pushed to Camelo/i)).toBeInTheDocument()
    expect(within(salesGroup).getByRole('link', { name: /Sync to Camelo/i })).toHaveAttribute(
      'href',
      '/leads?filter=unsynced&owner=all',
    )

    // Incoming Quotes shows Diane (stage: new) with FR badge + Ref #ABCD1234 + 1-tap call — NOT Margaret
    const incomingSection = screen.getByRole('region', { name: /Incoming quotes/i })
    expect(within(incomingSection).getByText('Diane Lafleur')).toBeInTheDocument()
    expect(within(incomingSection).getByText('FR')).toBeInTheDocument()
    expect(within(incomingSection).getByText(/Ref #ABCD1234/i)).toBeInTheDocument()
    expect(within(incomingSection).getByRole('link', { name: /Call Diane Lafleur/i })).toHaveAttribute('href', 'tel:6135550142')
    expect(within(incomingSection).queryByText('Margaret Storey')).not.toBeInTheDocument()

    // My Active Follow-Ups shows Margaret (stage: quoted, $245) — zero overlap with Diane!
    const followUpsSection = screen.getByRole('region', { name: /My active follow-ups/i })
    expect(within(followUpsSection).getByText('Margaret Storey')).toBeInTheDocument()
    expect(within(followUpsSection).getByText(/\$245/)).toBeInTheDocument()
    expect(within(followUpsSection).getByRole('link', { name: /Call Margaret Storey/i })).toHaveAttribute(
      'href',
      'tel:6135550177',
    )
    expect(within(followUpsSection).queryByText('Diane Lafleur')).not.toBeInTheDocument()

    // This Month CRM metrics
    expect(screen.getByText('142')).toBeInTheDocument()

    // Quick actions & KPI navigation work
    fireEvent.click(screen.getByRole('button', { name: /New Booking/i }))
    expect(onNewBooking).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Quick jump/i }))
    expect(onOpenPalette).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Timesheets to approve/i }))
    expect(onOpen).toHaveBeenCalledWith('review')
  })

  it('skips live Firestore data in pretend-Camelo dev mode while keeping KPI strip and Quick Actions', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <BusinessHomeHarness token="dev:lauren@example.com" email="lauren@example.com" />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('button', { name: /New Booking/i })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Sales & Quotes' })).not.toBeInTheDocument()
    expect(screen.getByText(/Connect Firebase to view live incoming quote requests/i)).toBeInTheDocument()
  })
})
