// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './i18n'
import i18n from './i18n'
import Root from './Root'

vi.mock('./App', () => ({
  default: () => <div data-testid="office-app-mock">Office App Loaded</div>,
}))

describe('OpsRoot role-gating & unified sign-in (ADR-024)', () => {
  beforeEach(async () => {
    sessionStorage.clear()
    localStorage.clear()
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('shows unified bilingual SignInGate without the removed Camelo 6-digit cleaner code button', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Root />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Fresh Nest Ops' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Staff & Contractors: sign in with email/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Email me a sign-in code/i })).not.toBeInTheDocument()

    // Switch to French on the login screen
    fireEvent.click(screen.getByRole('button', { name: 'FR' }))
    await waitFor(() => {
      expect(screen.getByText(/Connectez-vous à votre compte bureau ou employé Fresh Nest/i)).toBeInTheDocument()
    })
  })

  it('routes a signed-in contractor strictly to lazy StaffShell (/me/leads) and never renders OfficeApp', async () => {
    sessionStorage.setItem(
      'schedule.signin',
      JSON.stringify({
        token: 'dev:contractor@example.com',
        email: 'contractor@example.com',
        role: 'staff',
        claimRole: 'contractor',
      }),
    )

    render(
      <MemoryRouter initialEntries={['/pay?view=payroll']}>
        <Root />
      </MemoryRouter>,
    )

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Staff Workspace' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'My Leads' })).toBeInTheDocument()
      },
      { timeout: 5000 },
    )
    expect(screen.queryByTestId('office-app-mock')).not.toBeInTheDocument()

    // Switch to French inside StaffShell
    fireEvent.click(screen.getByRole('button', { name: /Switch to French/i }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Espace employé' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Mes prospects' })).toBeInTheDocument()
    })
  })

  it('routes a signed-in office user to lazy OfficeApp', async () => {
    sessionStorage.setItem(
      'schedule.signin',
      JSON.stringify({
        token: 'dev:lauren@example.com',
        email: 'lauren@example.com',
        role: 'office',
        claimRole: 'owner',
      }),
    )

    render(
      <MemoryRouter initialEntries={['/today']}>
        <Root />
      </MemoryRouter>,
    )

    await waitFor(
      () => {
        expect(screen.getByTestId('office-app-mock')).toBeInTheDocument()
      },
      { timeout: 5000 },
    )
  })
})
