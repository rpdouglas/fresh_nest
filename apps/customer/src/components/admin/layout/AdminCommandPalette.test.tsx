import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi } from 'vitest'
import type { Booking } from '@freshnest/shared'
import { AdminCommandPalette } from './AdminCommandPalette'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en', changeLanguage: vi.fn() },
  }),
}))

const mockRecentBookings: Booking[] = [
  {
    id: 'lead-diane',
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
    createdAt: new Date('2026-11-20T10:00:00.000Z'),
    pipeline: { stage: 'new', ownerEmail: 'ryan@freshnest.ca', ownerRole: 'manager', needsSiteVisit: false },
  },
]

vi.mock('../hooks/useAgreements', () => ({
  useRecentBookingsForPrefill: () => ({ data: mockRecentBookings }),
}))

vi.mock('../hooks/useStaff', () => ({
  useStaff: () => ({
    staffList: [
      { id: 's1', firstName: 'Brenda', lastName: 'Côté', email: 'brenda@freshnest.ca', phone: '6135550100', role: 'lead', status: 'active' },
    ],
  }),
}))

function Probe() {
  const loc = useLocation()
  return <div data-testid="palette-location">{loc.pathname}</div>
}

describe('AdminCommandPalette (P3-E43)', () => {
  function renderPalette(isOwner: boolean, onClose = vi.fn()) {
    const queryClient = new QueryClient()
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <Probe />
                  <AdminCommandPalette
                    open
                    onClose={onClose}
                    isOwner={isOwner}
                    onNewBooking={vi.fn()}
                    onNewAgreement={vi.fn()}
                    onRegisterStaff={vi.fn()}
                  />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('hides Team & Roles from Managers and shows it for Owners (P16 Ryan)', () => {
    const { unmount } = renderPalette(false)
    expect(screen.queryByRole('option', { name: /admin\.nav\.items\.team/ })).not.toBeInTheDocument()
    unmount()

    renderPalette(true)
    expect(screen.getByRole('option', { name: /admin\.nav\.items\.team/ })).toBeInTheDocument()
  })

  it('filters open leads by name and navigates straight to /admin/leads/:id', () => {
    const onClose = vi.fn()
    renderPalette(true, onClose)

    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'Diane' } })
    const leadOption = screen.getByRole('option', { name: /Diane Lafleur/ })
    fireEvent.click(leadOption)

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('palette-location')).toHaveTextContent('/admin/leads/lead-diane')
  })
})
