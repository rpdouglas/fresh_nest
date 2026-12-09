// Clean root URL routing for ops.freshnestco.ca plus backward-compatible ?view=* and /admin/* redirects (ADR-024).
import { isAdminPathname, resolveAdminLegacyPath } from '../admin/adminRoutes'
import { fridayOf } from './payroll'
import { isValidDate, mondayOf } from './week'
import type { View } from '../types'

export const ALL_VIEWS: readonly View[] = [
  'dashboard',
  'live',
  'client',
  'staff',
  'teams',
  'payroll',
  'clienthours',
  'feedback',
  'attendance',
  'review',
  'schedvsactual',
  'punctuality',
  'invoicing',
  'pricing',
  'patterns',
  'capacity',
  'myweek',
]

export const DEFAULT_VIEW: View = 'dashboard'

/** Canonical clean root pathname for each Ops view. */
export const VIEW_TO_PATH: Record<View, string> = {
  dashboard: '/today',
  live: '/live',
  teams: '/schedule',
  staff: '/schedule',
  client: '/schedule',
  myweek: '/schedule',
  patterns: '/schedule',
  capacity: '/schedule',
  review: '/pay',
  schedvsactual: '/pay',
  payroll: '/pay',
  punctuality: '/pay',
  clienthours: '/billing',
  invoicing: '/billing',
  pricing: '/billing',
  feedback: '/feedback',
  attendance: '/attendance',
}

/** Default view when landing on a clean root pathname without an explicit ?view= sub-view. */
export const PATH_DEFAULT_VIEW: Record<string, View> = {
  '/today': 'dashboard',
  '/live': 'live',
  '/schedule': 'teams',
  '/pay': 'review',
  '/billing': 'clienthours',
  '/feedback': 'feedback',
  '/attendance': 'attendance',
}

/** Views belonging to each multi-view pathname, so ?view= stays scoped cleanly. */
const PATH_VIEWS: Record<string, readonly View[]> = {
  '/today': ['dashboard'],
  '/live': ['live'],
  '/schedule': ['teams', 'staff', 'client', 'myweek', 'patterns', 'capacity'],
  '/pay': ['review', 'schedvsactual', 'payroll', 'punctuality'],
  '/billing': ['clienthours', 'invoicing', 'pricing'],
  '/feedback': ['feedback'],
  '/attendance': ['attendance'],
}

export interface OfficeNavState {
  weekStart: string
  periodStart: string
  hoursStart: string
  view: View
}

export function isValidView(raw: string | null): raw is View {
  return raw !== null && (ALL_VIEWS as readonly string[]).includes(raw)
}

/** Resolves pathname + search into the active view and date windows. */
export function readOfficeLocation(
  pathname: string,
  search: string,
  defaults: { thisWeek: string; lastPeriod: string; last7: string },
): OfficeNavState {
  const q = new URLSearchParams(search)
  const week = q.get('week')
  const period = q.get('period')
  const from = q.get('from')
  const rawView = q.get('view')
  const normalizedPath = pathname.replace(/\/+$/, '') || '/'

  let view: View
  if (isValidView(rawView)) {
    // Allow explicit ?view= both for legacy /?view=... and multi-view paths like /pay?view=payroll
    const allowed = PATH_VIEWS[normalizedPath]
    view = !allowed || allowed.includes(rawView) ? rawView : PATH_DEFAULT_VIEW[normalizedPath]
  } else {
    view = PATH_DEFAULT_VIEW[normalizedPath] ?? DEFAULT_VIEW
  }

  return {
    weekStart: isValidDate(week) ? mondayOf(week) : defaults.thisWeek,
    periodStart: isValidDate(period) ? fridayOf(period) : defaults.lastPeriod,
    hoursStart: isValidDate(from) ? from : defaults.last7,
    view,
  }
}

/** Builds the canonical clean URL for an office view and active date state. */
export function buildOfficeUrl(
  state: OfficeNavState,
  defaults: { thisWeek: string; lastPeriod: string; last7: string },
): string {
  const pathname = VIEW_TO_PATH[state.view]
  const q = new URLSearchParams()
  if (state.weekStart !== defaults.thisWeek) q.set('week', state.weekStart)
  if (state.periodStart !== defaults.lastPeriod) q.set('period', state.periodStart)
  if (state.hoursStart !== defaults.last7) q.set('from', state.hoursStart)
  // Include ?view= only when selecting a non-default sub-view on a shared hub path (e.g. /pay?view=payroll)
  if (PATH_DEFAULT_VIEW[pathname] !== state.view) {
    q.set('view', state.view)
  }
  const qs = q.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

/**
 * Computes a redirect target when landing on a legacy URL (`/?view=*`, `/`, `/admin/*`, `/login`),
 * or returns null if the current pathname is already a canonical office path.
 */
export function resolveLegacyOfficeRedirect(pathname: string, search: string): string | null {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  if (normalized in PATH_DEFAULT_VIEW || isAdminPathname(normalized)) return null

  const q = new URLSearchParams(search)
  const rawView = q.get('view')

  // Legacy /?view=... or / -> clean path preserving week/period/from params
  if (normalized === '/' || normalized === '/login') {
    const view: View = isValidView(rawView) ? rawView : DEFAULT_VIEW
    const targetPath = VIEW_TO_PATH[view]
    const nextQ = new URLSearchParams(q)
    if (PATH_DEFAULT_VIEW[targetPath] === view) {
      nextQ.delete('view')
    } else {
      nextQ.set('view', view)
    }
    const qs = nextQ.toString()
    return qs ? `${targetPath}?${qs}` : targetPath
  }

  // Legacy /admin, /admin?tab=*, and /admin/* -> clean root Admin or Ops paths (PR 4)
  const adminTarget = resolveAdminLegacyPath(normalized, search)
  if (adminTarget) return adminTarget

  return '/today'
}
