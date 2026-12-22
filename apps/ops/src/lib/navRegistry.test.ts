// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MORE_NAV_SECTIONS,
  PRIMARY_NAV_GROUPS,
  isNavItemActive,
  matchesSearchTokens,
  navItemBadgeCount,
  normalizeSearchText,
  readRecentNavIds,
  recordRecentNavId,
  visibleMoreSections,
} from './navRegistry'

describe('navRegistry', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('exposes exactly 14 primary lifecycle items across 4 groups', () => {
    expect(PRIMARY_NAV_GROUPS.map((g) => g.id)).toEqual(['today', 'sales', 'operations', 'team'])
    const items = PRIMARY_NAV_GROUPS.flatMap((g) => g.items)
    expect(items.map((i) => i.id)).toEqual([
      'today',
      'live',
      'leads',
      'bookings',
      'agreements',
      'schedule',
      'planner',
      'pay',
      'billing',
      'clients',
      'staff',
      'attendance',
      'timeOff',
      'announcements',
    ])
  })

  it('hides owner-only Team & Roles from Manager (P16 Ryan) while keeping it for Owner (P12 Lauren)', () => {
    const ownerIds = visibleMoreSections(true).flatMap((s) => s.items.map((i) => i.id))
    const managerIds = visibleMoreSections(false).flatMap((s) => s.items.map((i) => i.id))
    expect(ownerIds).toContain('team')
    expect(managerIds).not.toContain('team')
    expect(managerIds).toContain('settings')
    expect(managerIds).toContain('audit')
    expect(managerIds).toContain('checklists')
  })

  it('marks Schedule active for Capacity view too (ending split-brain highlight)', () => {
    const scheduleItem = PRIMARY_NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === 'schedule')!
    expect(isNavItemActive(scheduleItem, 'schedule', 'capacity', null)).toBe(true)
    expect(isNavItemActive(scheduleItem, 'schedule', 'teams', null)).toBe(true)
    expect(isNavItemActive(scheduleItem, 'schedule', 'teams', '/leads')).toBe(false)
  })

  it('marks More section items active for both admin paths and ops views like feedback', () => {
    const moreItems = MORE_NAV_SECTIONS.flatMap((s) => s.items)
    const feedback = moreItems.find((i) => i.id === 'feedback')!
    const reviews = moreItems.find((i) => i.id === 'reviews')!
    expect(isNavItemActive(feedback, 'clients', 'feedback', null)).toBe(true)
    expect(isNavItemActive(reviews, 'home', 'dashboard', '/reviews')).toBe(true)
    expect(isNavItemActive(reviews, 'home', 'dashboard', '/reviews/123')).toBe(true)
  })

  it('resolves CRM and zero-fetch Operations badge counts', () => {
    const items = PRIMARY_NAV_GROUPS.flatMap((g) => g.items)
    const leads = items.find((i) => i.id === 'leads')!
    const pay = items.find((i) => i.id === 'pay')!
    const billing = items.find((i) => i.id === 'billing')!
    const adminBadges = { leads: 4, bookings: 2, agreements: 1, reviews: 3 }
    const opsBadges = { unapprovedTimesheets: 5, uninvoicedDays: 3 }
    expect(navItemBadgeCount(leads, adminBadges, opsBadges)).toBe(4)
    expect(navItemBadgeCount(pay, adminBadges, opsBadges)).toBe(5)
    expect(navItemBadgeCount(billing, adminBadges, opsBadges)).toBe(3)
  })

  it('supports accent-insensitive French and multi-token out-of-order search', () => {
    expect(normalizeSearchText('Équipe et rôles')).toBe('equipe et roles')
    expect(matchesSearchTokens('Équipe et rôles /team', 'equipe')).toBe(true)
    expect(matchesSearchTokens('Équipe et rôles /team', 'roles equipe')).toBe(true)
    expect(matchesSearchTokens('Équipe et rôles /team', 'factures')).toBe(false)
  })

  it('records up to 5 deduplicated recent navigation IDs in localStorage', () => {
    recordRecentNavId('ops-today')
    recordRecentNavId('section-leads')
    recordRecentNavId('ops-capacity')
    recordRecentNavId('ops-invoicing')
    recordRecentNavId('section-bookings')
    recordRecentNavId('ops-review')
    expect(readRecentNavIds()).toEqual(['ops-review', 'section-bookings', 'ops-invoicing', 'ops-capacity', 'section-leads'])
    recordRecentNavId('ops-capacity')
    expect(readRecentNavIds()[0]).toBe('ops-capacity')
    expect(readRecentNavIds()).toHaveLength(5)
  })
})
