// Single source of truth for ops.freshnestco.ca office navigation (P3-E52):
// Drives the 3-zone desktop sidebar, collapsed icon rail, More · Site & Admin popover,
// mobile Menu sheet, and OfficeCommandPalette (Ctrl/⌘-K) with consistent Owner/Manager gating.
import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarCheck2,
  CalendarOff,
  CalendarPlus,
  CalendarRange,
  Clock,
  FileSignature,
  History,
  Home,
  Images,
  Kanban,
  ListChecks,
  Megaphone,
  MessageSquareHeart,
  Radio,
  ReceiptText,
  Settings,
  ShieldCheck,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { AdminNavBadges } from '../admin/components/hooks/useAdminNavBadges'
import type { View } from '../types'
import type { HubId } from './hubs'
import type { OpsNavBadges } from './opsNavBadges'

export type NavGroupId = 'today' | 'sales' | 'operations' | 'team'
export type NavMoreSectionId = 'website' | 'admin'

export interface NavItemBase {
  id: string
  labelKey: string
  icon: LucideIcon
  ownerOnly?: boolean
  adminBadgeKey?: keyof AdminNavBadges
  opsBadgeKey?: keyof OpsNavBadges
}

export interface NavAdminItem extends NavItemBase {
  kind: 'admin'
  path: string
}

export interface NavViewItem extends NavItemBase {
  kind: 'view'
  view: View
}

export interface NavHubItem extends NavItemBase {
  kind: 'hub'
  hub: HubId
}

export type NavItem = NavAdminItem | NavViewItem | NavHubItem

export interface PrimaryNavGroup {
  id: NavGroupId
  labelKey: string
  items: readonly NavItem[]
}

export interface MoreNavSection {
  id: NavMoreSectionId
  labelKey: string
  items: readonly NavItem[]
}

export const PRIMARY_NAV_GROUPS: readonly PrimaryNavGroup[] = [
  {
    id: 'today',
    labelKey: 'ops.nav.groupToday',
    items: [
      { id: 'today', kind: 'view', view: 'dashboard', labelKey: 'ops.nav.items.today', icon: Home },
      { id: 'live', kind: 'view', view: 'live', labelKey: 'ops.nav.items.liveBoard', icon: Radio },
    ],
  },
  {
    id: 'sales',
    labelKey: 'ops.nav.groupSales',
    items: [
      { id: 'leads', kind: 'admin', path: '/leads', labelKey: 'admin.nav.items.leads', icon: Kanban, adminBadgeKey: 'leads' },
      { id: 'bookings', kind: 'admin', path: '/bookings', labelKey: 'admin.nav.items.bookings', icon: CalendarCheck, adminBadgeKey: 'bookings' },
      {
        id: 'agreements',
        kind: 'admin',
        path: '/agreements',
        labelKey: 'admin.nav.items.agreements',
        icon: FileSignature,
        adminBadgeKey: 'agreements',
      },
    ],
  },
  {
    id: 'operations',
    labelKey: 'ops.nav.groupOperations',
    items: [
      { id: 'schedule', kind: 'hub', hub: 'schedule', labelKey: 'ops.nav.hubs.schedule', icon: CalendarRange },
      { id: 'planner', kind: 'admin', path: '/planner', labelKey: 'admin.nav.items.planner', icon: CalendarPlus },
      { id: 'pay', kind: 'hub', hub: 'pay', labelKey: 'ops.nav.hubs.pay', icon: Clock, opsBadgeKey: 'unapprovedTimesheets' },
      { id: 'billing', kind: 'hub', hub: 'billing', labelKey: 'ops.nav.hubs.billing', icon: ReceiptText, opsBadgeKey: 'uninvoicedDays' },
      { id: 'clients', kind: 'admin', path: '/clients', labelKey: 'admin.nav.items.clients', icon: Building2 },
    ],
  },
  {
    id: 'team',
    labelKey: 'ops.nav.groupTeam',
    items: [
      { id: 'staff', kind: 'admin', path: '/staff', labelKey: 'admin.nav.items.staff', icon: Users },
      { id: 'attendance', kind: 'view', view: 'attendance', labelKey: 'ops.nav.items.attendance', icon: CalendarOff },
      { id: 'timeOff', kind: 'admin', path: '/time-off', labelKey: 'admin.nav.items.timeOff', icon: CalendarCheck2 },
      { id: 'announcements', kind: 'admin', path: '/announcements', labelKey: 'admin.nav.items.announcements', icon: Megaphone },
    ],
  },
]

export const MORE_NAV_SECTIONS: readonly MoreNavSection[] = [
  {
    id: 'website',
    labelKey: 'ops.nav.groupWebsiteInsights',
    items: [
      { id: 'reviews', kind: 'admin', path: '/reviews', labelKey: 'admin.nav.items.reviews', icon: Star, adminBadgeKey: 'reviews' },
      { id: 'feedback', kind: 'view', view: 'feedback', labelKey: 'ops.nav.items.clientFeedback', icon: MessageSquareHeart },
      { id: 'gallery', kind: 'admin', path: '/gallery', labelKey: 'admin.nav.items.gallery', icon: Images },
      { id: 'reports', kind: 'admin', path: '/reports', labelKey: 'admin.nav.items.reports', icon: BarChart3 },
      { id: 'checklists', kind: 'admin', path: '/checklists', labelKey: 'admin.nav.items.checklists', icon: ListChecks },
    ],
  },
  {
    id: 'admin',
    labelKey: 'ops.nav.groupAdmin',
    items: [
      { id: 'settings', kind: 'admin', path: '/settings', labelKey: 'admin.nav.items.settings', icon: Settings },
      { id: 'team', kind: 'admin', path: '/team', labelKey: 'admin.nav.items.team', icon: ShieldCheck, ownerOnly: true },
      { id: 'audit', kind: 'admin', path: '/audit', labelKey: 'admin.nav.items.audit', icon: History },
    ],
  },
]

export interface PaletteOpsViewEntry {
  id: string
  view: View
  labelKey: string
  pathHint: string
  keywords: string
}

export const PALETTE_OPS_VIEWS: readonly PaletteOpsViewEntry[] = [
  { id: 'today', view: 'dashboard', labelKey: 'ops.palette.views.today', pathHint: '/today', keywords: 'today dashboard home accueil' },
  { id: 'live', view: 'live', labelKey: 'ops.palette.views.live', pathHint: '/live', keywords: 'live board today shifts en direct' },
  { id: 'teams', view: 'teams', labelKey: 'ops.palette.views.teams', pathHint: '/schedule', keywords: 'schedule daily teams horaire equipes' },
  { id: 'byStaff', view: 'staff', labelKey: 'ops.palette.views.byStaff', pathHint: '/schedule?view=staff', keywords: 'by staff cleaner schedule par employe' },
  { id: 'byClient', view: 'client', labelKey: 'ops.palette.views.byClient', pathHint: '/schedule?view=client', keywords: 'by client schedule par client' },
  { id: 'myweek', view: 'myweek', labelKey: 'ops.palette.views.myWeek', pathHint: '/schedule?view=myweek', keywords: 'my week cleaner schedule ma semaine' },
  {
    id: 'capacity',
    view: 'capacity',
    labelKey: 'ops.palette.views.capacity',
    pathHint: '/schedule?view=capacity',
    keywords: 'capacity availability open slots upcoming week draft unpublished capacite disponibilite',
  },
  { id: 'patterns', view: 'patterns', labelKey: 'ops.palette.views.patterns', pathHint: '/schedule?view=patterns', keywords: 'client patterns map routes carte' },
  { id: 'review', view: 'review', labelKey: 'ops.palette.views.review', pathHint: '/pay', keywords: 'unapproved timesheets review pay feuilles temps' },
  { id: 'payroll', view: 'payroll', labelKey: 'ops.palette.views.payroll', pathHint: '/pay?view=payroll', keywords: 'payroll hours pay period paie heures' },
  { id: 'schedvsactual', view: 'schedvsactual', labelKey: 'ops.palette.views.schedVsActual', pathHint: '/pay?view=schedvsactual', keywords: 'scheduled vs actual variance' },
  { id: 'punctuality', view: 'punctuality', labelKey: 'ops.palette.views.punctuality', pathHint: '/pay?view=punctuality', keywords: 'punctuality late on time ponctualite' },
  { id: 'clienthours', view: 'clienthours', labelKey: 'ops.palette.views.clientHours', pathHint: '/billing', keywords: 'client hours billing facturation' },
  { id: 'invoicing', view: 'invoicing', labelKey: 'ops.palette.views.invoicing', pathHint: '/billing?view=invoicing', keywords: 'invoicing billing wave quickbooks invoices factures' },
  { id: 'pricing', view: 'pricing', labelKey: 'ops.palette.views.pricing', pathHint: '/billing?view=pricing', keywords: 'pricing client rates tarifs' },
  { id: 'feedback', view: 'feedback', labelKey: 'ops.palette.views.feedback', pathHint: '/feedback', keywords: 'client feedback commentaires' },
  { id: 'attendance', view: 'attendance', labelKey: 'ops.palette.views.attendance', pathHint: '/attendance', keywords: 'attendance absence sick callout assiduite maladie' },
]

/** Filters More sections for Owner vs Manager (hides ownerOnly items such as Team & Roles for Managers). */
export function visibleMoreSections(isOwner: boolean): MoreNavSection[] {
  return MORE_NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => isOwner || !item.ownerOnly),
  })).filter((section) => section.items.length > 0)
}

/** Checks whether a nav item matches the active route/hub/view. */
export function isNavItemActive(item: NavItem, hub: HubId, view: View, activeAdminPath: string | null): boolean {
  if (item.kind === 'admin') {
    return Boolean(activeAdminPath && (activeAdminPath === item.path || activeAdminPath.startsWith(`${item.path}/`)))
  }
  if (activeAdminPath) return false
  if (item.kind === 'view') return view === item.view
  return hub === item.hub
}

/** Resolves the live badge count for a nav item from CRM and Operations badge caches. */
export function navItemBadgeCount(item: NavItem, adminBadges: AdminNavBadges, opsBadges: OpsNavBadges): number {
  if (item.adminBadgeKey) return adminBadges[item.adminBadgeKey]
  if (item.opsBadgeKey) return opsBadges[item.opsBadgeKey]
  return 0
}

/** Strips accents/diacritics and lowercases for bilingual EN/FR search ("equipe" matches "Équipe et rôles"). */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Multi-token accent-insensitive substring match: every whitespace-separated token must appear in the haystack. */
export function matchesSearchTokens(haystack: string, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return true
  const normalizedHaystack = normalizeSearchText(haystack)
  return normalizedQuery.split(/\s+/).every((token) => normalizedHaystack.includes(token))
}

const RECENT_STORAGE_KEY = 'ops.recentNavIds'
const MAX_RECENT_IDS = 5

export function readRecentNavIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, MAX_RECENT_IDS)
  } catch {
    return []
  }
}

export function recordRecentNavId(id: string): string[] {
  const next = [id, ...readRecentNavIds().filter((existing) => existing !== id)].slice(0, MAX_RECENT_IDS)
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage restrictions
  }
  return next
}
