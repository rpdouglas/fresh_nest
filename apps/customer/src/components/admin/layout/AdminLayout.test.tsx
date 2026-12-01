import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { User } from 'firebase/auth'
import AdminLayout from './AdminLayout'
import type { AdminAuthState } from './AdminAuthContext'
import { resolveLegacyTabRedirect } from './adminNav'

const mockChangeLanguage = vi.fn().mockResolvedValue(undefined)
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en', changeLanguage: mockChangeLanguage },
  }),
}))

vi.mock('@/components/seo/SEO', () => ({
  default: () => null,
}))

const mockGetCountFromServer = vi.fn<() => Promise<{ data: () => { count: number } }>>(
  () => Promise.resolve({ data: () => ({ count: 0 }) }),
)
vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore')
  return {
    ...actual,
    getCountFromServer: () => mockGetCountFromServer(),
    getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  }
})

vi.mock('@/lib/firebase/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
}))

vi.mock('@/lib/firebase/agreements', () => ({
  listAgreements: vi.fn().mockResolvedValue([]),
}))

vi.mock('../hooks/useStaff', () => ({
  useStaff: () => ({ staffList: [], registerStaff: vi.fn() }),
}))

vi.mock('../hooks/usePolicySettings', () => ({
  usePolicySettings: () => ({
    policy: {
      leadFirstContactTargetMinutes: 120,
      leadSiteVisitFirstContactTargetMinutes: 60,
      defaultVehicleBufferMinutes: 30,
    },
  }),
}))

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>
}

function makeAuth(overrides: Partial<AdminAuthState> = {}): AdminAuthState {
  return {
    user: {
      uid: 'uid-lauren',
      email: 'lauren@freshnest.ca',
      displayName: 'Lauren Arsenault',
      photoURL: null,
    } as User,
    loading: false,
    checkingAccess: false,
    isAuthorized: true,
    officeRole: 'owner',
    isOwner: true,
    authError: null,
    handleSignIn: vi.fn(),
    handleSignOut: vi.fn(),
    ...overrides,
  }
}

function renderShell(initialEntry: string, auth: AdminAuthState) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout authOverride={auth} />}>
            <Route index element={<LocationProbe />} />
            <Route path="leads" element={<LocationProbe />} />
            <Route path="dispatch" element={<LocationProbe />} />
            <Route path="settings" element={<LocationProbe />} />
            <Route path="team" element={<LocationProbe />} />
            <Route path="*" element={<LocationProbe />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AdminLayout & legacy ?tab= redirects (P3-E43)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.scrollTo = vi.fn()
  })

  it('redirects legacy ?tab= URLs to nested routes and blocks ?tab=team for Managers', () => {
    expect(resolveLegacyTabRedirect('pipeline', true)).toBe('/admin/leads')
    expect(resolveLegacyTabRedirect('dispatch', false)).toBe('/admin/dispatch')
    expect(resolveLegacyTabRedirect('analytics', false)).toBe('/admin/reports')
    expect(resolveLegacyTabRedirect('team', true)).toBe('/admin/team')
    expect(resolveLegacyTabRedirect('team', false)).toBe('/admin')
    expect(resolveLegacyTabRedirect('unknown', true)).toBe('/admin')
    expect(resolveLegacyTabRedirect(null, true)).toBeNull()
  })

  it('redirects /admin?tab=pipeline&lang=fr to /admin/leads?lang=fr', async () => {
    renderShell('/admin?tab=pipeline&lang=fr', makeAuth())
    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveTextContent('/admin/leads?lang=fr')
    })
  })

  it('shows Team & Roles in sidebar for Owner and hides it for Manager (P16 Ryan)', () => {
    const { unmount } = renderShell('/admin', makeAuth({ isOwner: true, officeRole: 'owner' }))
    expect(screen.getByRole('link', { name: 'admin.nav.items.team' })).toBeInTheDocument()
    unmount()

    renderShell('/admin', makeAuth({ isOwner: false, officeRole: 'manager' }))
    expect(screen.queryByRole('link', { name: 'admin.nav.items.team' })).not.toBeInTheDocument()
  })

  it('opening /admin/settings directly triggers ZERO booking/review aggregate queries (AC #6)', () => {
    renderShell('/admin/settings', makeAuth())
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/admin/settings')
    expect(mockGetCountFromServer).not.toHaveBeenCalled()
  })

  it('opens Command Palette on Ctrl+K and closes on Escape', () => {
    renderShell('/admin', makeAuth())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog', { name: 'admin.palette.title' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders standalone LoginPanel when signed out with zero sidebar', () => {
    renderShell('/admin', makeAuth({ user: null, isAuthorized: false, isOwner: false, officeRole: null }))
    expect(screen.getByText('admin.login.heading')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'admin.nav.sidebarLabel' })).not.toBeInTheDocument()
  })
})
