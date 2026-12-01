import type { LucideIcon } from 'lucide-react'
import {
  BarChart3,
  CalendarCheck,
  CalendarRange,
  DollarSign,
  ExternalLink,
  FileSignature,
  History,
  Images,
  Kanban,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react'
import type { AdminTab } from '../adminTabs'

export const OPS_HUB_URL =
  (import.meta.env.VITE_OPS_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  'https://ops.freshnestco.ca'

export const OPS_HUB_LINKS = [
  {
    id: 'dashboard',
    labelKey: 'admin.home.opsHub.dashboard',
    href: `${OPS_HUB_URL}/?view=dashboard`,
  },
  {
    id: 'schedule',
    labelKey: 'admin.home.opsHub.schedule',
    href: `${OPS_HUB_URL}/?view=teams`,
  },
  {
    id: 'payroll',
    labelKey: 'admin.home.opsHub.payroll',
    href: `${OPS_HUB_URL}/?view=payroll`,
  },
  {
    id: 'invoicing',
    labelKey: 'admin.home.opsHub.invoicing',
    href: `${OPS_HUB_URL}/?view=invoicing`,
  },
] as const

export type AdminBadgeKey = 'leads' | 'agreements' | 'bookings' | 'reviews'

export interface AdminNavItem {
  id: string
  path?: string
  href?: string
  end?: boolean
  labelKey: string
  captionKey?: string
  icon: LucideIcon
  ownerOnly?: boolean
  fsmBadge?: boolean
  badgeKey?: AdminBadgeKey
}

export interface AdminNavGroup {
  id: string
  labelKey?: string
  items: AdminNavItem[]
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: 'home',
    items: [
      {
        id: 'home',
        path: '/admin',
        end: true,
        labelKey: 'admin.nav.items.home',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'clientsSales',
    labelKey: 'admin.nav.groups.clientsSales',
    items: [
      {
        id: 'leads',
        path: '/admin/leads',
        labelKey: 'admin.nav.items.leads',
        icon: Kanban,
        badgeKey: 'leads',
      },
      {
        id: 'agreements',
        path: '/admin/agreements',
        labelKey: 'admin.nav.items.agreements',
        icon: FileSignature,
        badgeKey: 'agreements',
      },
      {
        id: 'bookings',
        path: '/admin/bookings',
        labelKey: 'admin.nav.items.bookings',
        icon: CalendarCheck,
        badgeKey: 'bookings',
      },
    ],
  },
  {
    id: 'website',
    labelKey: 'admin.nav.groups.website',
    items: [
      {
        id: 'reviews',
        path: '/admin/reviews',
        labelKey: 'admin.nav.items.reviews',
        icon: Star,
        badgeKey: 'reviews',
      },
      {
        id: 'gallery',
        path: '/admin/gallery',
        labelKey: 'admin.nav.items.gallery',
        icon: Images,
      },
    ],
  },
  {
    id: 'insights',
    labelKey: 'admin.nav.groups.insights',
    items: [
      {
        id: 'reports',
        path: '/admin/reports',
        labelKey: 'admin.nav.items.reports',
        icon: BarChart3,
      },
    ],
  },
  {
    id: 'weeklyOps',
    labelKey: 'admin.nav.groups.weeklyOps',
    items: [
      {
        id: 'opsHub',
        href: OPS_HUB_URL,
        labelKey: 'admin.nav.operations',
        captionKey: 'admin.nav.operationsCaption',
        icon: ExternalLink,
      },
    ],
  },
  {
    id: 'teamFsm',
    labelKey: 'admin.nav.groups.teamFsm',
    items: [
      {
        id: 'staff',
        path: '/admin/staff',
        labelKey: 'admin.nav.items.staff',
        icon: Users,
      },
      {
        id: 'checklists',
        path: '/admin/checklists',
        labelKey: 'admin.nav.items.checklists',
        icon: ListChecks,
      },
      {
        id: 'dispatch',
        path: '/admin/dispatch',
        labelKey: 'admin.nav.items.dispatch',
        icon: CalendarRange,
        fsmBadge: true,
      },
      {
        id: 'payRates',
        path: '/admin/pay-rates',
        labelKey: 'admin.nav.items.payRates',
        icon: DollarSign,
        fsmBadge: true,
      },
    ],
  },
  {
    id: 'admin',
    labelKey: 'admin.nav.groups.admin',
    items: [
      {
        id: 'settings',
        path: '/admin/settings',
        labelKey: 'admin.nav.items.settings',
        icon: Settings,
      },
      {
        id: 'team',
        path: '/admin/team',
        labelKey: 'admin.nav.items.team',
        icon: ShieldCheck,
        ownerOnly: true,
      },
      {
        id: 'audit',
        path: '/admin/audit',
        labelKey: 'admin.nav.items.audit',
        icon: History,
      },
    ],
  },
]

export function visibleAdminNavGroups(isOwner: boolean): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isOwner || !item.ownerOnly),
  })).filter((group) => group.items.length > 0)
}

export function visibleInternalAdminNavItems(isOwner: boolean): AdminNavItem[] {
  return visibleAdminNavGroups(isOwner)
    .flatMap((group) => group.items)
    .filter((item) => Boolean(item.path))
}

export const LEGACY_TAB_TO_PATH: Record<AdminTab, string> = {
  bookings: '/admin/bookings',
  pipeline: '/admin/leads',
  agreements: '/admin/agreements',
  dispatch: '/admin/dispatch',
  analytics: '/admin/reports',
  staff: '/admin/staff',
  templates: '/admin/checklists',
  payRates: '/admin/pay-rates',
  auditLogs: '/admin/audit',
  reviews: '/admin/reviews',
  gallery: '/admin/gallery',
  settings: '/admin/settings',
  team: '/admin/team',
}

/**
 * Resolves a legacy `/admin?tab=<key>` URL to its P3-E43 nested path,
 * enforcing Owner-only access for `team` (Managers redirect safely to `/admin`).
 */
export function resolveLegacyTabRedirect(tabParam: string | null, isOwner: boolean): string | null {
  if (!tabParam) return null
  if (tabParam === 'team' && !isOwner) return '/admin'
  if (tabParam in LEGACY_TAB_TO_PATH) {
    return LEGACY_TAB_TO_PATH[tabParam as AdminTab]
  }
  return '/admin'
}

/** Resolves the top-bar heading i18n key for the current `/admin/*` pathname. */
export function resolveAdminPageTitleKey(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, '') || '/admin'
  if (normalized === '/admin') return 'admin.home.title'
  const allItems = ADMIN_NAV_GROUPS.flatMap((g) => g.items)
  const matched = allItems.find(
    (item) => item.path && !item.end && (normalized === item.path || normalized.startsWith(`${item.path}/`)),
  )
  return matched?.labelKey ?? 'admin.dashboard.title'
}
