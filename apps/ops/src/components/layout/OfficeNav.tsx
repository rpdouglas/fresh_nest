// Unified Business-Domain Office Navigation Shell (P3-E45 / ADR-024):
// - Desktop (>=1024px): collapsible Fresh Nest left sidebar (240px expanded / 64px icon rail)
//   organizing all 16 office destinations by business domain (Home, Sales & Clients, Operations,
//   Team, plus collapsible Website & Insights and Admin groups) with live count badges.
// - Phone & Tablet (<1024px): fixed 5-item min-h-[48px] bottom navigation bar
//   (Today · Leads · Bookings · Schedule · Menu) + full grouped Menu sheet.
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSignature,
  History,
  Home,
  Images,
  Kanban,
  ListChecks,
  Menu,
  MessageSquareHeart,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  ReceiptText,
  Settings,
  ShieldCheck,
  Star,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AdminNavBadges } from '../../admin/components/hooks/useAdminNavBadges'
import type { HubId } from '../../lib/hubs'
import type { View } from '../../types'

const STORAGE_WEBSITE_OPEN = 'fnc_nav_website_open'
const STORAGE_ADMIN_OPEN = 'fnc_nav_admin_open'

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === '1') return true
    if (raw === '0') return false
    return fallback
  } catch {
    return fallback
  }
}

function writeStoredBool(key: string, val: boolean): void {
  try {
    localStorage.setItem(key, val ? '1' : '0')
  } catch {
    // ignore storage restrictions
  }
}

interface NavBadgeProps {
  count: number
  active?: boolean
  compact?: boolean
}

function NavBadge({ count, active = false, compact = false }: NavBadgeProps) {
  if (count <= 0) return null
  const label = count > 99 ? '99+' : String(count)
  if (compact) {
    return (
      <span
        aria-label={label}
        className="absolute top-0.5 right-1 inline-flex min-w-[18px] items-center justify-center rounded bg-amber-600 px-1 font-body text-[11px] leading-[18px] font-bold text-white"
      >
        {label}
      </span>
    )
  }
  return (
    <span
      className={`ml-auto inline-flex min-w-[24px] shrink-0 items-center justify-center rounded px-1.5 py-0.5 font-body text-xs font-bold tabular-nums ${
        active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
      }`}
    >
      {label}
    </span>
  )
}

export interface OfficeNavProps {
  hub: HubId
  view: View
  activeAdminPath: string | null
  isOwner: boolean
  badges: AdminNavBadges
  onHub: (hub: HubId) => void
  onSelectView: (view: View) => void
  collapsed: boolean
  onToggleCollapsed: () => void
  mobileMenuOpen: boolean
  onOpenMobileMenu: () => void
  onCloseMobileMenu: () => void
}

interface AdminLinkItem {
  id: string
  path: string
  labelKey: string
  icon: LucideIcon
  badgeKey?: keyof AdminNavBadges
  ownerOnly?: boolean
}

const WEBSITE_ITEMS: readonly AdminLinkItem[] = [
  { id: 'reviews', path: '/reviews', labelKey: 'admin.nav.items.reviews', icon: Star, badgeKey: 'reviews' },
  { id: 'gallery', path: '/gallery', labelKey: 'admin.nav.items.gallery', icon: Images },
  { id: 'reports', path: '/reports', labelKey: 'admin.nav.items.reports', icon: BarChart3 },
]

const ADMIN_ITEMS: readonly AdminLinkItem[] = [
  { id: 'settings', path: '/settings', labelKey: 'admin.nav.items.settings', icon: Settings },
  { id: 'team', path: '/team', labelKey: 'admin.nav.items.team', icon: ShieldCheck, ownerOnly: true },
  { id: 'audit', path: '/audit', labelKey: 'admin.nav.items.audit', icon: History },
]

const TEAM_ITEMS: readonly AdminLinkItem[] = [
  { id: 'staff', path: '/staff', labelKey: 'admin.nav.items.staff', icon: Users },
  { id: 'checklists', path: '/checklists', labelKey: 'admin.nav.items.checklists', icon: ListChecks },
]

export default function OfficeNav({
  hub,
  view,
  activeAdminPath,
  isOwner,
  badges,
  onHub,
  onSelectView,
  collapsed,
  onToggleCollapsed,
  mobileMenuOpen,
  onOpenMobileMenu,
  onCloseMobileMenu,
}: OfficeNavProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  const isAdminItemActive = (itemPath: string) =>
    Boolean(activeAdminPath && (activeAdminPath === itemPath || activeAdminPath.startsWith(`${itemPath}/`)))

  const isWebsiteRoute = WEBSITE_ITEMS.some((item) => isAdminItemActive(item.path))
  const isAdminGroupRoute = ADMIN_ITEMS.some((item) => isAdminItemActive(item.path))

  const [websiteOpen, setWebsiteOpen] = useState<boolean>(() => readStoredBool(STORAGE_WEBSITE_OPEN, false))
  const [adminOpen, setAdminOpen] = useState<boolean>(() => readStoredBool(STORAGE_ADMIN_OPEN, false))

  const showWebsite = collapsed || websiteOpen || isWebsiteRoute
  const showAdmin = collapsed || adminOpen || isAdminGroupRoute

  useEffect(() => {
    if (!mobileMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobileMenu()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileMenuOpen, onCloseMobileMenu])

  const visibleAdminItems = ADMIN_ITEMS.filter((item) => isOwner || !item.ownerOnly)

  const isTodayActive = !activeAdminPath && view === 'dashboard'
  const isLiveActive = !activeAdminPath && view === 'live'
  const isFeedbackActive = !activeAdminPath && view === 'feedback'
  const isAttendanceActive = !activeAdminPath && view === 'attendance'
  const isCapacityActive = !activeAdminPath && view === 'capacity'
  const isScheduleActive = !activeAdminPath && hub === 'schedule' && view !== 'capacity'
  const isPayActive = !activeAdminPath && hub === 'pay'
  const isBillingActive = !activeAdminPath && hub === 'billing'

  const isMobileMenuRouteActive =
    isLiveActive ||
    isFeedbackActive ||
    isAttendanceActive ||
    isPayActive ||
    isBillingActive ||
    isAdminItemActive('/agreements') ||
    TEAM_ITEMS.some((i) => isAdminItemActive(i.path)) ||
    isWebsiteRoute ||
    isAdminGroupRoute

  const mobileMenuBadgeCount = badges.agreements + badges.reviews

  const desktopItemClass = (active: boolean) =>
    `relative flex min-h-[48px] w-full items-center gap-3 rounded px-3 py-2 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
      collapsed ? 'justify-center px-0' : 'justify-start'
    } ${active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'}`

  const mobileSheetItemClass = (active: boolean) =>
    `flex min-h-[48px] w-full items-center gap-3 rounded px-3 py-2 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
      active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'
    }`

  const renderDesktopLink = (item: AdminLinkItem) => {
    const Icon = item.icon
    const active = isAdminItemActive(item.path)
    const label = t(item.labelKey)
    const count = item.badgeKey ? badges[item.badgeKey] : 0
    return (
      <Link
        key={item.id}
        to={item.path}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? label : undefined}
        className={desktopItemClass(active)}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
        {!collapsed && <NavBadge count={count} active={active} />}
        {collapsed && count > 0 && <NavBadge count={count} compact />}
      </Link>
    )
  }

  return (
    <>
      {/* Desktop Left Sidebar (>=1024px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sand bg-white shadow-soft lg:flex print:hidden ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-sand px-3">
          <div className={`flex min-w-0 items-center gap-2.5 ${collapsed ? 'w-full justify-center' : ''}`}>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-brand font-display text-lg font-bold text-white">
              FN
            </span>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <span className="block truncate font-display text-lg font-bold text-charcoal">{t('ops.brand.name')}</span>
                <span className="block truncate font-body text-sm text-text-muted">{t('ops.brand.subtitle')}</span>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label={t('ops.nav.sidebarCollapse')}
              title={t('ops.nav.sidebarCollapse')}
              className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center border-b border-sand py-2">
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label={t('ops.nav.sidebarExpand')}
              title={t('ops.nav.sidebarExpand')}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded text-text-muted transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Unified Business-Domain Navigation */}
        <nav aria-label={t('ops.nav.hubsLabel')} className="flex flex-1 flex-col gap-4 overflow-y-auto px-2 py-3">
          {/* 1. Home */}
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                {t('ops.nav.groupHome')}
              </p>
            )}
            <button
              type="button"
              aria-current={isTodayActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.items.today') : undefined}
              onClick={() => onSelectView('dashboard')}
              className={desktopItemClass(isTodayActive)}
            >
              <Home className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.items.today')}</span>
            </button>
            <button
              type="button"
              aria-current={isLiveActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.items.liveBoard') : undefined}
              onClick={() => onSelectView('live')}
              className={desktopItemClass(isLiveActive)}
            >
              <Radio className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.items.liveBoard')}</span>
            </button>
          </div>

          {/* 2. Sales & Clients */}
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                {t('ops.nav.groupSalesClients')}
              </p>
            )}
            {renderDesktopLink({ id: 'leads', path: '/leads', labelKey: 'admin.nav.items.leads', icon: Kanban, badgeKey: 'leads' })}
            {renderDesktopLink({
              id: 'bookings',
              path: '/bookings',
              labelKey: 'admin.nav.items.bookings',
              icon: CalendarCheck,
              badgeKey: 'bookings',
            })}
            {renderDesktopLink({
              id: 'agreements',
              path: '/agreements',
              labelKey: 'admin.nav.items.agreements',
              icon: FileSignature,
              badgeKey: 'agreements',
            })}
            <button
              type="button"
              aria-current={isFeedbackActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.items.clientFeedback') : undefined}
              onClick={() => onSelectView('feedback')}
              className={desktopItemClass(isFeedbackActive)}
            >
              <MessageSquareHeart className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.items.clientFeedback')}</span>
            </button>
          </div>

          {/* 3. Field Operations */}
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                {t('ops.nav.groupOperations')}
              </p>
            )}
            <button
              type="button"
              aria-current={isScheduleActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.hubs.schedule') : undefined}
              onClick={() => onHub('schedule')}
              className={desktopItemClass(isScheduleActive)}
            >
              <CalendarRange className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.hubs.schedule')}</span>
            </button>
            <button
              type="button"
              aria-current={isCapacityActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.items.capacity') : undefined}
              onClick={() => onSelectView('capacity')}
              className={desktopItemClass(isCapacityActive)}
            >
              <CalendarClock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.items.capacity')}</span>
            </button>
            <button
              type="button"
              aria-current={isPayActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.hubs.pay') : undefined}
              onClick={() => onHub('pay')}
              className={desktopItemClass(isPayActive)}
            >
              <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.hubs.pay')}</span>
            </button>
            <button
              type="button"
              aria-current={isBillingActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.hubs.billing') : undefined}
              onClick={() => onHub('billing')}
              className={desktopItemClass(isBillingActive)}
            >
              <ReceiptText className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.hubs.billing')}</span>
            </button>
          </div>

          {/* 4. Team */}
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                {t('ops.nav.groupTeam')}
              </p>
            )}
            <button
              type="button"
              aria-current={isAttendanceActive ? 'page' : undefined}
              title={collapsed ? t('ops.nav.items.attendance') : undefined}
              onClick={() => onSelectView('attendance')}
              className={desktopItemClass(isAttendanceActive)}
            >
              <CalendarOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.items.attendance')}</span>
            </button>
            {TEAM_ITEMS.map(renderDesktopLink)}
          </div>

          {/* 5. Website & Insights (collapsible on desktop) */}
          <div className="space-y-1 border-t border-sand pt-2">
            {!collapsed && (
              <button
                type="button"
                aria-expanded={showWebsite}
                onClick={() => {
                  const next = !websiteOpen
                  setWebsiteOpen(next)
                  writeStoredBool(STORAGE_WEBSITE_OPEN, next)
                }}
                className="flex min-h-[48px] w-full items-center gap-2 rounded px-3 py-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                {showWebsite ? (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{t('ops.nav.groupWebsiteInsights')}</span>
                {!showWebsite && <NavBadge count={badges.reviews} />}
              </button>
            )}
            {showWebsite && WEBSITE_ITEMS.map(renderDesktopLink)}
          </div>

          {/* 6. Admin (collapsible on desktop; Team & Roles hidden for Managers) */}
          <div className="space-y-1">
            {!collapsed && (
              <button
                type="button"
                aria-expanded={showAdmin}
                onClick={() => {
                  const next = !adminOpen
                  setAdminOpen(next)
                  writeStoredBool(STORAGE_ADMIN_OPEN, next)
                }}
                className="flex min-h-[48px] w-full items-center gap-2 rounded px-3 py-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                {showAdmin ? (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{t('ops.nav.groupAdmin')}</span>
              </button>
            )}
            {showAdmin && visibleAdminItems.map(renderDesktopLink)}
          </div>
        </nav>

        {/* Desktop Footer: User Guide + EN/FR toggle */}
        <div className="space-y-2 border-t border-sand p-2">
          <a
            href="/docs/admin/getting-started.html"
            target="_blank"
            rel="noopener noreferrer"
            title={collapsed ? t('ops.nav.userGuide') : undefined}
            className={desktopItemClass(false)}
          >
            <BookOpen className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
            <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.userGuide')}</span>
          </a>
          <div
            className={`flex gap-1 ${collapsed ? 'flex-col' : 'w-full'}`}
            role="group"
            aria-label={t('ops.common.language')}
          >
            {(['en', 'fr'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => void i18n.changeLanguage(lang)}
                aria-pressed={activeLang === lang}
                className={`min-h-[48px] flex-1 rounded border px-2 font-body text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                  activeLang === lang
                    ? 'border-slate-brand bg-slate-brand text-white'
                    : 'border-sand bg-warm-white text-charcoal hover:bg-cream'
                }`}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet 5-Item Bottom Bar (<1024px): Today · Leads · Bookings · Schedule · Menu */}
      <nav
        aria-label={t('ops.nav.hubsLabel')}
        className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-sand bg-white pb-[env(safe-area-inset-bottom)] shadow-soft lg:hidden print:hidden"
      >
        <button
          type="button"
          aria-current={isTodayActive ? 'page' : undefined}
          onClick={() => onSelectView('dashboard')}
          className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            isTodayActive ? 'text-slate-dark' : 'text-text-muted hover:text-charcoal'
          }`}
        >
          <span className={`flex h-7 w-12 items-center justify-center rounded ${isTodayActive ? 'bg-slate-pale text-slate-dark' : ''}`}>
            <Home className="h-5 w-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="truncate">{t('ops.nav.items.today')}</span>
        </button>

        <Link
          to="/leads"
          aria-current={isAdminItemActive('/leads') ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            isAdminItemActive('/leads') ? 'text-slate-dark' : 'text-text-muted hover:text-charcoal'
          }`}
        >
          <span
            className={`flex h-7 w-12 items-center justify-center rounded ${
              isAdminItemActive('/leads') ? 'bg-slate-pale text-slate-dark' : ''
            }`}
          >
            <Kanban className="h-5 w-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="truncate">{t('admin.nav.items.leads')}</span>
          <NavBadge count={badges.leads} compact />
        </Link>

        <Link
          to="/bookings"
          aria-current={isAdminItemActive('/bookings') ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            isAdminItemActive('/bookings') ? 'text-slate-dark' : 'text-text-muted hover:text-charcoal'
          }`}
        >
          <span
            className={`flex h-7 w-12 items-center justify-center rounded ${
              isAdminItemActive('/bookings') ? 'bg-slate-pale text-slate-dark' : ''
            }`}
          >
            <CalendarCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="truncate">{t('admin.nav.items.bookings')}</span>
          <NavBadge count={badges.bookings} compact />
        </Link>

        <button
          type="button"
          aria-current={isScheduleActive ? 'page' : undefined}
          onClick={() => onHub('schedule')}
          className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            isScheduleActive ? 'text-slate-dark' : 'text-text-muted hover:text-charcoal'
          }`}
        >
          <span
            className={`flex h-7 w-12 items-center justify-center rounded ${isScheduleActive ? 'bg-slate-pale text-slate-dark' : ''}`}
          >
            <CalendarRange className="h-5 w-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="truncate">{t('ops.nav.hubs.schedule')}</span>
        </button>

        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          onClick={mobileMenuOpen ? onCloseMobileMenu : onOpenMobileMenu}
          className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            mobileMenuOpen || isMobileMenuRouteActive ? 'text-slate-dark' : 'text-text-muted hover:text-charcoal'
          }`}
        >
          <span
            className={`flex h-7 w-12 items-center justify-center rounded ${
              mobileMenuOpen || isMobileMenuRouteActive ? 'bg-slate-pale text-slate-dark' : ''
            }`}
          >
            <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="truncate">{t('ops.nav.items.menu')}</span>
          <NavBadge count={mobileMenuBadgeCount} compact />
        </button>
      </nav>

      {/* Mobile / Tablet Grouped Menu Sheet (<1024px) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-charcoal/50 lg:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('ops.nav.menuTitle')}
        >
          <div className="flex h-full w-full max-w-xs flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-sand px-4 py-3">
              <span className="font-display text-xl font-bold text-charcoal">{t('ops.nav.menuTitle')}</span>
              <button
                type="button"
                onClick={onCloseMobileMenu}
                aria-label={t('admin.dialog.close', { defaultValue: 'Close' })}
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {/* Live & Operations */}
              <div className="space-y-1">
                <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t('ops.nav.groupOperations')}
                </p>
                <button
                  type="button"
                  aria-current={isLiveActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onSelectView('live')
                  }}
                  className={mobileSheetItemClass(isLiveActive)}
                >
                  <Radio className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.items.liveBoard')}</span>
                </button>
                <button
                  type="button"
                  aria-current={isCapacityActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onSelectView('capacity')
                  }}
                  className={mobileSheetItemClass(isCapacityActive)}
                >
                  <CalendarClock className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.items.capacity')}</span>
                </button>
                <button
                  type="button"
                  aria-current={isPayActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onHub('pay')
                  }}
                  className={mobileSheetItemClass(isPayActive)}
                >
                  <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.hubs.pay')}</span>
                </button>
                <button
                  type="button"
                  aria-current={isBillingActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onHub('billing')
                  }}
                  className={mobileSheetItemClass(isBillingActive)}
                >
                  <ReceiptText className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.hubs.billing')}</span>
                </button>
              </div>

              {/* Sales & Clients */}
              <div className="space-y-1">
                <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t('ops.nav.groupSalesClients')}
                </p>
                <Link
                  to="/agreements"
                  aria-current={isAdminItemActive('/agreements') ? 'page' : undefined}
                  onClick={onCloseMobileMenu}
                  className={mobileSheetItemClass(isAdminItemActive('/agreements'))}
                >
                  <FileSignature className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('admin.nav.items.agreements')}</span>
                  <NavBadge count={badges.agreements} active={isAdminItemActive('/agreements')} />
                </Link>
                <button
                  type="button"
                  aria-current={isFeedbackActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onSelectView('feedback')
                  }}
                  className={mobileSheetItemClass(isFeedbackActive)}
                >
                  <MessageSquareHeart className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.items.clientFeedback')}</span>
                </button>
              </div>

              {/* Team */}
              <div className="space-y-1">
                <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t('ops.nav.groupTeam')}
                </p>
                <button
                  type="button"
                  aria-current={isAttendanceActive ? 'page' : undefined}
                  onClick={() => {
                    onCloseMobileMenu()
                    onSelectView('attendance')
                  }}
                  className={mobileSheetItemClass(isAttendanceActive)}
                >
                  <CalendarOff className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t('ops.nav.items.attendance')}</span>
                </button>
                {TEAM_ITEMS.map((item) => {
                  const Icon = item.icon
                  const active = isAdminItemActive(item.path)
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      onClick={onCloseMobileMenu}
                      className={mobileSheetItemClass(active)}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  )
                })}
              </div>

              {/* Website & Insights */}
              <div className="space-y-1">
                <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t('ops.nav.groupWebsiteInsights')}
                </p>
                {WEBSITE_ITEMS.map((item) => {
                  const Icon = item.icon
                  const active = isAdminItemActive(item.path)
                  const count = item.badgeKey ? badges[item.badgeKey] : 0
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      onClick={onCloseMobileMenu}
                      className={mobileSheetItemClass(active)}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                      <NavBadge count={count} active={active} />
                    </Link>
                  )
                })}
              </div>

              {/* Admin */}
              <div className="space-y-1">
                <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t('ops.nav.groupAdmin')}
                </p>
                {visibleAdminItems.map((item) => {
                  const Icon = item.icon
                  const active = isAdminItemActive(item.path)
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? 'page' : undefined}
                      onClick={onCloseMobileMenu}
                      className={mobileSheetItemClass(active)}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-sand p-3">
              <a
                href="/docs/admin/getting-started.html"
                target="_blank"
                rel="noopener noreferrer"
                onClick={onCloseMobileMenu}
                className={mobileSheetItemClass(false)}
              >
                <BookOpen className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                <span>{t('ops.nav.userGuide')}</span>
              </a>
              <div className="flex gap-2" role="group" aria-label={t('ops.common.language')}>
                {(['en', 'fr'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => void i18n.changeLanguage(lang)}
                    aria-pressed={activeLang === lang}
                    className={`min-h-[48px] flex-1 rounded border px-3 font-body text-base font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      activeLang === lang
                        ? 'border-slate-brand bg-slate-brand text-white'
                        : 'border-sand bg-warm-white text-charcoal hover:bg-cream'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
