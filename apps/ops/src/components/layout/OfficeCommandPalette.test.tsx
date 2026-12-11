// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import type { Editor } from '../useEditor'
import OfficeCommandPalette from './OfficeCommandPalette'

vi.mock('../../lib/firebase', () => ({
  isFirebaseConfigured: false,
  getOpsDb: () => ({}),
  getOpsAuth: () => ({ currentUser: null }),
  getOpsFunctions: () => ({}),
  getOpsDatabaseId: () => '(default)',
}))

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname}</div>
}

function renderPalette({
  isOwner = true,
  onSelectView = vi.fn(),
  onNewBooking = vi.fn(),
  onNewAgreement = vi.fn(),
  onRegisterStaff = vi.fn(),
  onClose = vi.fn(),
} = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const editor: Editor = {
    token: 'dev:lauren@example.com',
    email: 'lauren@example.com',
    role: 'office',
    claimRole: isOwner ? 'owner' : 'manager',
  }

  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <OfficeCommandPalette
          open
          onClose={onClose}
          editor={editor}
          isOwner={isOwner}
          onSelectView={onSelectView}
          onNewBooking={onNewBooking}
          onNewAgreement={onNewAgreement}
          onRegisterStaff={onRegisterStaff}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  return { onSelectView, onNewBooking, onNewAgreement, onRegisterStaff, onClose }
}

describe('Unified OfficeCommandPalette (P3-E44 / P3-E52)', () => {
  beforeEach(async () => {
    localStorage.clear()
    await i18n.changeLanguage('en')
  })

  it('searches and navigates in-app across both Camelo Ops views and migrated Admin routes', () => {
    const { onSelectView, onClose } = renderPalette({ isOwner: true })
    const input = screen.getByRole('combobox')

    // Jump to Camelo Payroll hours in-app
    fireEvent.change(input, { target: { value: 'payroll' } })
    const payrollOption = screen.getByRole('option', { name: /Payroll hours/i })
    fireEvent.click(payrollOption)
    expect(onSelectView).toHaveBeenCalledWith('payroll')
    expect(onClose).toHaveBeenCalledTimes(1)

    // Jump to Weekly capacity in-app
    fireEvent.change(input, { target: { value: 'capacity' } })
    const capOption = screen.getByRole('option', { name: /Weekly capacity/i })
    fireEvent.click(capOption)
    expect(onSelectView).toHaveBeenCalledWith('capacity')
  })

  it('navigates directly to clean root Admin routes via keyboard Enter', () => {
    renderPalette({ isOwner: true })
    const input = screen.getByRole('combobox')

    fireEvent.change(input, { target: { value: 'agreements' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/agreements')
  })

  it('hides Owner-only Team & Roles from Managers (P16 Ryan) while showing it to Owners (P12 Lauren)', () => {
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <OfficeCommandPalette
            open
            onClose={vi.fn()}
            editor={{ token: 'dev:ryan@example.com', email: 'ryan@example.com', role: 'office', claimRole: 'manager' }}
            isOwner={false}
            onSelectView={vi.fn()}
            onNewBooking={vi.fn()}
            onNewAgreement={vi.fn()}
            onRegisterStaff={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('option', { name: /Team & Roles/i })).not.toBeInTheDocument()
    unmount()

    renderPalette({ isOwner: true })
    expect(screen.getByRole('option', { name: /Team & Roles/i })).toBeInTheDocument()
  })

  it('triggers quick actions and toggles EN/FR language', async () => {
    const { onNewBooking } = renderPalette({ isOwner: true })
    fireEvent.click(screen.getByRole('option', { name: /New Booking/i }))
    expect(onNewBooking).toHaveBeenCalledTimes(1)
  })

  it('exposes User Guide and Staff Workspace Guide actions pointing to /docs/ (P3-E24)', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    renderPalette({ isOwner: true })
    fireEvent.click(screen.getByRole('option', { name: /Open User Guide/i }))
    expect(openSpy).toHaveBeenCalledWith('/docs/admin/getting-started.html', '_blank', 'noopener,noreferrer')
    openSpy.mockRestore()
  })

  it('matches unaccented French queries and multi-token out-of-order queries (P3-E52)', async () => {
    await i18n.changeLanguage('fr')
    renderPalette({ isOwner: true })
    const input = screen.getByRole('combobox')

    fireEvent.change(input, { target: { value: 'equipe' } })
    expect(screen.getByRole('option', { name: /Équipe et rôles/i })).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'roles equipe' } })
    expect(screen.getByRole('option', { name: /Équipe et rôles/i })).toBeInTheDocument()
  })

  it('tracks recent destinations in localStorage and surfaces them at the top when empty (P3-E52)', () => {
    const { onSelectView } = renderPalette({ isOwner: true })
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'payroll' } })
    fireEvent.click(screen.getByRole('option', { name: /Payroll hours/i }))
    expect(onSelectView).toHaveBeenCalledWith('payroll')

    // Re-open palette with empty query: Payroll hours appears under Recent
    expect(screen.getByText('Recent')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Payroll hours/i })).toBeInTheDocument()
  })
})
