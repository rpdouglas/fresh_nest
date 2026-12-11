// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import OfficeNav, { type OfficeNavProps } from './OfficeNav'

function renderNav(overrides: Partial<OfficeNavProps> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const props: OfficeNavProps = {
    hub: 'home',
    view: 'dashboard',
    activeAdminPath: null,
    isOwner: true,
    badges: { leads: 3, bookings: 2, agreements: 1, reviews: 4 },
    opsBadges: { unapprovedTimesheets: 5, uninvoicedDays: 2 },
    onHub: vi.fn(),
    onSelectView: vi.fn(),
    collapsed: false,
    onToggleCollapsed: vi.fn(),
    mobileMenuOpen: false,
    onOpenMobileMenu: vi.fn(),
    onCloseMobileMenu: vi.fn(),
    onOpenPalette: vi.fn(),
    onNewBooking: vi.fn(),
    onNewAgreement: vi.fn(),
    onRegisterStaff: vi.fn(),
    onLogAbsence: vi.fn(),
    ...overrides,
  }
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/today']}>
        <OfficeNav {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...view, props }
}

describe('P3-E52 Lifecycle 3-Zone OfficeNav', () => {
  beforeEach(async () => {
    localStorage.clear()
    await i18n.changeLanguage('en')
  })

  it('renders 3-zone desktop sidebar with CRM + zero-fetch Ops badges, + New popover, and More · Site & Admin popover', () => {
    const { props } = renderNav({ isOwner: true })

    // Zone 1: Quick jump and + New popover
    fireEvent.click(screen.getByRole('button', { name: /Quick jump/i }))
    expect(props.onOpenPalette).toHaveBeenCalledTimes(1)

    const newBtn = screen.getByRole('button', { name: 'Create new' })
    expect(newBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(newBtn)
    expect(newBtn).toHaveAttribute('aria-expanded', 'true')
    const quickMenu = screen.getByRole('dialog', { name: 'Quick create actions' })
    fireEvent.click(within(quickMenu).getByRole('button', { name: 'Log absence' }))
    expect(props.onLogAbsence).toHaveBeenCalledTimes(1)

    // Zone 2: Lifecycle items + CRM & Ops badges
    fireEvent.click(screen.getAllByRole('button', { name: 'Live board' })[0])
    expect(props.onSelectView).toHaveBeenCalledWith('live')

    const leadsLink = screen.getAllByRole('link', { name: /Leads/i })[0]
    expect(leadsLink).toHaveTextContent('3')

    const payBtn = screen.getByRole('button', { name: /Hours & pay/i })
    expect(payBtn).toHaveTextContent('5')

    const billingBtn = screen.getByRole('button', { name: /Billing/i })
    expect(billingBtn).toHaveTextContent('2')

    // Zone 3: More · Site & Admin popover shows rolled-up Reviews badge (4) and opens on click
    const moreBtn = screen.getByRole('button', { name: /More · Site & Admin/i })
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false')
    expect(moreBtn).toHaveTextContent('4')
    fireEvent.click(moreBtn)
    expect(moreBtn).toHaveAttribute('aria-expanded', 'true')

    const moreDialog = screen.getByRole('dialog', { name: 'More · Site & Admin' })
    expect(within(moreDialog).getByRole('link', { name: /Gallery/i })).toHaveAttribute('href', '/gallery')
    expect(within(moreDialog).getByRole('link', { name: /Team & Roles/i })).toHaveAttribute('href', '/team')
    fireEvent.click(within(moreDialog).getByRole('button', { name: 'Client feedback' }))
    expect(props.onSelectView).toHaveBeenCalledWith('feedback')
  })

  it('closes More popover on Escape and restores focus to the trigger button', () => {
    renderNav({ isOwner: true })
    const moreBtn = screen.getByRole('button', { name: /More · Site & Admin/i })
    fireEvent.click(moreBtn)
    expect(screen.getByRole('dialog', { name: 'More · Site & Admin' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'More · Site & Admin' })).not.toBeInTheDocument()
    expect(moreBtn).toHaveFocus()
  })

  it('renders portaled instant focus tooltips in collapsed rail mode without dumping More items', () => {
    renderNav({ isOwner: true, collapsed: true })
    // Gallery is inside More popover, not dumped into the collapsed rail
    expect(screen.queryByRole('link', { name: /Gallery/i })).not.toBeInTheDocument()

    const liveBtn = screen.getAllByRole('button', { name: 'Live board' })[0]
    fireEvent.focus(liveBtn)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Live board')
    fireEvent.blur(liveBtn)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('hides Owner-only Team & Roles from P16 Ryan (Manager) in More popover and mobile Menu sheet', () => {
    renderNav({ isOwner: false, mobileMenuOpen: true })

    fireEvent.click(screen.getByRole('button', { name: /More · Site & Admin/i }))
    const moreDialog = screen.getByRole('dialog', { name: 'More · Site & Admin' })
    expect(within(moreDialog).queryByRole('link', { name: /Team & Roles/i })).not.toBeInTheDocument()
    expect(within(moreDialog).getByRole('link', { name: /Settings/i })).toBeInTheDocument()

    const mobileDialog = screen.getByRole('dialog', { name: 'Workspace menu' })
    expect(within(mobileDialog).getByRole('button', { name: 'Live board' })).toBeInTheDocument()
    expect(within(mobileDialog).getByRole('button', { name: /Hours & pay/i })).toBeInTheDocument()
    expect(within(mobileDialog).getByRole('button', { name: /Billing/i })).toBeInTheDocument()
    expect(within(mobileDialog).getByRole('link', { name: /Agreements/i })).toBeInTheDocument()
    expect(within(mobileDialog).queryByRole('link', { name: /Team & Roles/i })).not.toBeInTheDocument()
  })

  it('uses concise non-clipping French labels ("Personnel" and "Ententes")', async () => {
    await i18n.changeLanguage('fr')
    renderNav({ isOwner: true })
    expect(screen.getByRole('link', { name: /^Personnel$/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ententes/i })).toBeInTheDocument()
  })
})
