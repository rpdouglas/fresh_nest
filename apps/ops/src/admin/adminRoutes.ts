// Clean root Admin routes & unified sidebar groups for ops.freshnestco.ca (ADR-024 PR 4).
import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarCheck2,
  CalendarPlus,
  FileSignature,
  History,
  Images,
  Kanban,
  ListChecks,
  Megaphone,
  Settings,
  ShieldCheck,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface OpsAdminNavItem {
  id: string
  path: string
  labelKey: string
  icon: LucideIcon
  ownerOnly?: boolean
}

export interface OpsAdminNavGroup {
  id: string
  labelKey: string
  items: readonly OpsAdminNavItem[]
}

export const OPS_ADMIN_NAV_GROUPS: readonly OpsAdminNavGroup[] = [
  {
    id: 'salesCrm',
    labelKey: 'ops.nav.groupSalesCrm',
    items: [
      { id: 'leads', path: '/leads', labelKey: 'admin.nav.items.leads', icon: Kanban },
      { id: 'bookings', path: '/bookings', labelKey: 'admin.nav.items.bookings', icon: CalendarCheck },
      { id: 'agreements', path: '/agreements', labelKey: 'admin.nav.items.agreements', icon: FileSignature },
      { id: 'clients', path: '/clients', labelKey: 'admin.nav.items.clients', icon: Building2 },
      { id: 'planner', path: '/planner', labelKey: 'admin.nav.items.planner', icon: CalendarPlus },
    ],
  },
  {
    id: 'websiteInsights',
    labelKey: 'ops.nav.groupWebsiteInsights',
    items: [
      { id: 'reviews', path: '/reviews', labelKey: 'admin.nav.items.reviews', icon: Star },
      { id: 'gallery', path: '/gallery', labelKey: 'admin.nav.items.gallery', icon: Images },
      { id: 'reports', path: '/reports', labelKey: 'admin.nav.items.reports', icon: BarChart3 },
    ],
  },
  {
    id: 'peopleAdmin',
    labelKey: 'ops.nav.groupPeopleAdmin',
    items: [
      { id: 'staff', path: '/staff', labelKey: 'admin.nav.items.staff', icon: Users },
      { id: 'timeOff', path: '/time-off', labelKey: 'admin.nav.items.timeOff', icon: CalendarCheck2 },
      { id: 'announcements', path: '/announcements', labelKey: 'admin.nav.items.announcements', icon: Megaphone },
      { id: 'checklists', path: '/checklists', labelKey: 'admin.nav.items.checklists', icon: ListChecks },
      { id: 'settings', path: '/settings', labelKey: 'admin.nav.items.settings', icon: Settings },
      { id: 'team', path: '/team', labelKey: 'admin.nav.items.team', icon: ShieldCheck, ownerOnly: true },
      { id: 'audit', path: '/audit', labelKey: 'admin.nav.items.audit', icon: History },
    ],
  },
]

export const ALL_ADMIN_BASE_PATHS: readonly string[] = OPS_ADMIN_NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => item.path),
)

export function visibleOpsAdminNavGroups(isOwner: boolean): OpsAdminNavGroup[] {
  return OPS_ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isOwner || !item.ownerOnly),
  })).filter((group) => group.items.length > 0)
}

/** True when pathname targets one of the 11 migrated Admin routes (including detail deep-links). */
export function isAdminPathname(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  return ALL_ADMIN_BASE_PATHS.some((base) => normalized === base || normalized.startsWith(`${base}/`))
}

/** Returns the i18n title key for an Admin route pathname. */
export function resolveAdminRouteTitleKey(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  const allItems = OPS_ADMIN_NAV_GROUPS.flatMap((g) => g.items)
  const matched = allItems.find((item) => normalized === item.path || normalized.startsWith(`${item.path}/`))
  return matched?.labelKey ?? 'admin.dashboard.title'
}

const LEGACY_TAB_MAP: Record<string, string> = {
  pipeline: '/leads',
  bookings: '/bookings',
  agreements: '/agreements',
  reviews: '/reviews',
  gallery: '/gallery',
  analytics: '/reports',
  staff: '/staff',
  templates: '/checklists',
  settings: '/settings',
  team: '/team',
  auditLogs: '/audit',
  dispatch: '/schedule',
  payRates: '/pay',
}

/**
 * Maps legacy `/admin`, `/admin?tab=*`, and `/admin/<section>/*` URLs to clean root ops.freshnestco.ca URLs.
 */
export function resolveAdminLegacyPath(pathname: string, search: string): string | null {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  if (normalized !== '/admin' && !normalized.startsWith('/admin/')) return null

  if (normalized === '/admin') {
    const tab = new URLSearchParams(search).get('tab')
    if (tab && tab in LEGACY_TAB_MAP) return LEGACY_TAB_MAP[tab]
    return '/today'
  }

  const rest = normalized.slice('/admin'.length) // e.g. '/leads/abc' or '/dispatch'
  if (rest === '/dispatch' || rest.startsWith('/dispatch/')) return '/schedule'
  if (rest === '/pay-rates' || rest.startsWith('/pay-rates/')) return '/pay'
  if (isAdminPathname(rest)) return rest
  return '/today'
}
