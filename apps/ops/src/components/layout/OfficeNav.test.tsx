// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import OfficeNav, { type OfficeNavProps } from './OfficeNav'

function renderNav(overrides: Partial<OfficeNavProps> = {}) {
  const props: OfficeNavProps = {
    hub: 'home',
    view: 'dashboard',
    activeAdminPath: null,
    isOwner: true,
    badges: { leads: 3, bookings: 2, agreements: 1, reviews: 4 },
    onHub: vi.fn(),
    onSelectView: vi.fn(),
    collapsed: false,
    onToggleCollapsed: vi.fn(),
    mobileMenuOpen: false,
    onOpenMobileMenu: vi.fn(),
    onCloseMobileMenu: vi.fn(),
    ...overrides,
  }
  const view = render(
    <MemoryRouter initialEntries={['/today']}>
      <OfficeNav {...props} />
    </MemoryRouter>,
  )
  return { ...view, props }
}

describe('P3-E45 Unified Business-Domain OfficeNav', () => {
  beforeEach(async () => {
    localStorage.clear()
    await i18n.changeLanguage('en')
  })

  it('organizes desktop sidebar by business domain with live badges and collapsible Website & Admin sections', () => {
    const { props } = renderNav({ isOwner: true })

    // Home has Today + Live board directly; Sales & Clients has Leads, Bookings, Agreements, Client feedback
    fireEvent.click(screen.getAllByRole('button', { name: 'Live board' })[0])
    expect(props.onSelectView).toHaveBeenCalledWith('live')

    fireEvent.click(screen.getByRole('button', { name: 'Client feedback' }))
    expect(props.onSelectView).toHaveBeenCalledWith('feedback')

    // Operations includes direct Capacity quick link
    fireEvent.click(screen.getByRole('button', { name: 'Capacity' }))
    expect(props.onSelectView).toHaveBeenCalledWith('capacity')

    // Badges visible on Leads (3), Bookings (2), Agreements (1)
    const leadsLink = screen.getAllByRole('link', { name: /Leads/i })[0]
    expect(leadsLink).toHaveTextContent('3')

    // Collapsible Website & Insights shows Reviews badge count (4) even while collapsed, and expands on click
    const websiteToggle = screen.getByRole('button', { name: /Website & Insights/i })
    expect(websiteToggle).toHaveAttribute('aria-expanded', 'false')
    expect(websiteToggle).toHaveTextContent('4')
    fireEvent.click(websiteToggle)
    expect(websiteToggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: /Gallery/i })).toHaveAttribute('href', '/gallery')

    // Collapsible Admin expands to show Owner-only Team & Roles for P12 Lauren
    const adminToggle = screen.getByRole('button', { name: /^Admin$/i })
    fireEvent.click(adminToggle)
    expect(screen.getByRole('link', { name: /Team & Roles/i })).toHaveAttribute('href', '/team')
  })

  it('hides Owner-only Team & Roles from P16 Ryan (Manager) in both desktop sidebar and mobile Menu sheet', () => {
    renderNav({ isOwner: false, mobileMenuOpen: true })

    // Expand desktop Admin section
    fireEvent.click(screen.getByRole('button', { name: /^Admin$/i }))
    expect(screen.queryByRole('link', { name: /Team & Roles/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Settings/i }).length).toBeGreaterThan(0)

    // Mobile Menu sheet contains Live board, Hours & pay, Billing, Agreements, Client feedback — never Team & Roles
    const dialog = screen.getByRole('dialog', { name: 'Workspace menu' })
    expect(within(dialog).getByRole('button', { name: 'Live board' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Hours & pay' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Billing' })).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: /Agreements/i })).toBeInTheDocument()
    expect(within(dialog).queryByRole('link', { name: /Team & Roles/i })).not.toBeInTheDocument()
  })
})
