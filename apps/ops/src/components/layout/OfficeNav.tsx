// Lifecycle 3-Zone Office Navigation Shell (P3-E52 / Option B):
// - Desktop (>=1024px): 264px expanded / 68px collapsed icon rail
//   Zone 1: Single-row Brand + Collapse (`[`) + docked Quick jump (⌘K) & + New popover
//   Zone 2: 10-item flat lifecycle core (Today, Sales, Operations, Team) with live CRM + zero-fetch Ops badges
//   Zone 3: More · Site & Admin click/Enter popover + compact single-row Guide & EN/FR footer
// - Phone & Tablet (<1024px): fixed 5-item min-h-[48px] bottom bar + full grouped Menu sheet.
import {
  BookOpen,
  CalendarCheck,
  CalendarOff,
  CalendarPlus,
  CalendarRange,
  ChevronRight,
  FilePlus2,
  Home,
  Kanban,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AdminNavBadges } from '../../admin/components/hooks/useAdminNavBadges'
import type { HubId } from '../../lib/hubs'
import {
  PRIMARY_NAV_GROUPS,
  isNavItemActive,
  navItemBadgeCount,
  visibleMoreSections,
  type NavItem,
} from '../../lib/navRegistry'
import { useOpsNavBadges, type OpsNavBadges } from '../../lib/opsNavBadges'
import type { View } from '../../types'
import { NavPopover, RailTooltip } from './NavPopover'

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
  opsBadges?: OpsNavBadges
  onHub: (hub: HubId) => void
  onSelectView: (view: View) => void
  collapsed: boolean
  onToggleCollapsed: () => void
  mobileMenuOpen: boolean
  onOpenMobileMenu: () => void
  onCloseMobileMenu: () => void
  onOpenPalette?: () => void
  onNewBooking?: () => void
  onNewAgreement?: () => void
  onRegisterStaff?: () => void
  onLogAbsence?: () => void
}

export default function OfficeNav({
  hub,
  view,
  activeAdminPath,
  isOwner,
  badges,
  opsBadges: opsBadgesProp,
  onHub,
  onSelectView,
  collapsed,
  onToggleCollapsed,
  mobileMenuOpen,
  onOpenMobileMenu,
  onCloseMobileMenu,
  onOpenPalette,
  onNewBooking,
  onNewAgreement,
  onRegisterStaff,
  onLogAbsence,
}: OfficeNavProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const cachedOpsBadges = useOpsNavBadges()
  const opsBadges = opsBadgesProp ?? cachedOpsBadges

  const [moreOpen, setMoreOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const moreTriggerRef = useRef<HTMLButtonElement>(null)
  const newTriggerRef = useRef<HTMLButtonElement>(null)

  const moreSections = visibleMoreSections(isOwner)
  const isMoreActive = moreSections.some((section) =>
    section.items.some((item) => isNavItemActive(item, hub, view, activeAdminPath)),
  )
  const moreBadgeCount = moreSections.reduce(
    (sum, section) => sum + section.items.reduce((s, item) => s + navItemBadgeCount(item, badges, opsBadges), 0),
    0,
  )

  useEffect(() => {
    if (!mobileMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobileMenu()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileMenuOpen, onCloseMobileMenu])

  const isAdminItemActive = (itemPath: string) =>
    Boolean(activeAdminPath && (activeAdminPath === itemPath || activeAdminPath.startsWith(`${itemPath}/`)))

  const isTodayActive = !activeAdminPath && view === 'dashboard'
  const isScheduleActive = !activeAdminPath && hub === 'schedule'
  const isMobileMenuRouteActive =
    (!activeAdminPath && !isTodayActive && !isScheduleActive) ||
    Boolean(activeAdminPath && !isAdminItemActive('/leads') && !isAdminItemActive('/bookings'))

  const mobileMenuBadgeCount =
    badges.agreements + badges.reviews + opsBadges.unapprovedTimesheets + opsBadges.uninvoicedDays

  const hasQuickCreate = Boolean(onNewBooking || onNewAgreement || onRegisterStaff || onLogAbsence)

  // P3-E52: lg:min-h-[40px] on desktop mouse/keyboard keeps all 3 zones zero-scroll on 1440×900;
  // strict min-h-[48px] preserved on <1024px touch and text-base (16px) everywhere (P3 Margaret).
  const desktopItemClass = (active: boolean) =>
    `relative flex min-h-[48px] lg:min-h-[40px] w-full items-center gap-3 rounded px-3 py-1.5 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
      collapsed ? 'justify-center px-0' : 'justify-start'
    } ${active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'}`

  const popoverItemClass = (active: boolean) =>
    `flex min-h-[44px] w-full items-center gap-3 rounded px-3 py-1.5 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
      active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'
    }`

  const mobileSheetItemClass = (active: boolean) =>
    `flex min-h-[48px] w-full items-center gap-3 rounded px-3 py-2 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
      active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'
    }`

  const renderDesktopNavItem = (item: NavItem) => {
    const Icon = item.icon
    const active = isNavItemActive(item, hub, view, activeAdminPath)
    const label = t(item.labelKey)
    const count = navItemBadgeCount(item, badges, opsBadges)

    const content = (
      <>
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
        {!collapsed && <NavBadge count={count} active={active} />}
        {collapsed && count > 0 && <NavBadge count={count} compact />}
      </>
    )

    const control =
      item.kind === 'admin' ? (
        <Link to={item.path} aria-current={active ? 'page' : undefined} className={desktopItemClass(active)}>
          {content}
        </Link>
      ) : (
        <button
          type="button"
          aria-current={active ? 'page' : undefined}
          onClick={() => (item.kind === 'hub' ? onHub(item.hub) : onSelectView(item.view))}
          className={desktopItemClass(active)}
        >
          {content}
        </button>
      )

    return (
      <RailTooltip key={item.id} label={label} enabled={collapsed}>
        {control}
      </RailTooltip>
    )
  }

  const renderPopoverNavItem = (item: NavItem) => {
    const Icon = item.icon
    const active = isNavItemActive(item, hub, view, activeAdminPath)
    const label = t(item.labelKey)
    const count = navItemBadgeCount(item, badges, opsBadges)

    const content = (
      <>
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
        <NavBadge count={count} active={active} />
      </>
    )

    if (item.kind === 'admin') {
      return (
        <Link
          key={item.id}
          to={item.path}
          aria-current={active ? 'page' : undefined}
          onClick={() => setMoreOpen(false)}
          className={popoverItemClass(active)}
        >
          {content}
        </Link>
      )
    }

    return (
      <button
        key={item.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          setMoreOpen(false)
          if (item.kind === 'hub') onHub(item.hub)
          else onSelectView(item.view)
        }}
        className={popoverItemClass(active)}
      >
        {content}
      </button>
    )
  }

  const renderMobileSheetItem = (item: NavItem) => {
    const Icon = item.icon
    const active = isNavItemActive(item, hub, view, activeAdminPath)
    const label = t(item.labelKey)
    const count = navItemBadgeCount(item, badges, opsBadges)

    const content = (
      <>
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
        <NavBadge count={count} active={active} />
      </>
    )

    if (item.kind === 'admin') {
      return (
        <Link
          key={item.id}
          to={item.path}
          aria-current={active ? 'page' : undefined}
          onClick={onCloseMobileMenu}
          className={mobileSheetItemClass(active)}
        >
          {content}
        </Link>
      )
    }

    return (
      <button
        key={item.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          onCloseMobileMenu()
          if (item.kind === 'hub') onHub(item.hub)
          else onSelectView(item.view)
        }}
        className={mobileSheetItemClass(active)}
      >
        {content}
      </button>
    )
  }

  return (
    <>
      {/* Desktop Left Sidebar (>=1024px) — 3-Zone Lifecycle Shell */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sand bg-white shadow-soft lg:flex print:hidden ${
          collapsed ? 'w-[68px]' : 'w-[264px]'
        }`}
      >
        {/* Zone 1: Brand Header + Docked ⌘K & + New */}
        <div className="shrink-0 border-b border-sand">
          <div className={`flex h-14 items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'}`}>
            <div className={`flex min-w-0 items-center gap-2.5 ${collapsed ? 'justify-center' : ''}`}>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-brand font-display text-lg font-bold text-white">
                FN
              </span>
              {!collapsed && (
                <div className="min-w-0 leading-tight">
                  <span className="block truncate font-display text-lg font-bold text-charcoal">{t('ops.brand.name')}</span>
                  <span className="block truncate font-body text-xs text-text-muted">{t('ops.brand.subtitle')}</span>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label={t('ops.nav.sidebarCollapse')}
                title={`${t('ops.nav.sidebarCollapse')} ([)`}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {(onOpenPalette || hasQuickCreate) && (
            <div className={`flex gap-1.5 px-2 pb-2.5 ${collapsed ? 'flex-col items-stretch' : 'items-center'}`}>
              {onOpenPalette && (
                <RailTooltip label={`${t('ops.palette.quickJump')} (⌘K)`} enabled={collapsed}>
                  <button
                    type="button"
                    onClick={onOpenPalette}
                    aria-label={t('ops.palette.triggerLabel')}
                    className={`flex min-h-[40px] w-full items-center rounded border border-sand bg-warm-white font-body text-sm font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      collapsed ? 'justify-center px-0' : 'flex-1 justify-between gap-2 px-2.5'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Search className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{t('ops.palette.quickJump')}</span>}
                    </span>
                    {!collapsed && (
                      <kbd className="shrink-0 rounded border border-sand bg-white px-1.5 py-0.5 font-body text-xs text-text-muted">
                        ⌘K
                      </kbd>
                    )}
                  </button>
                </RailTooltip>
              )}

              {hasQuickCreate && (
                <RailTooltip label={t('ops.nav.quickCreate')} enabled={collapsed}>
                  <button
                    ref={newTriggerRef}
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={newOpen}
                    aria-label={t('ops.nav.quickCreate')}
                    onClick={() => {
                      setMoreOpen(false)
                      setNewOpen((o) => !o)
                    }}
                    className={`flex min-h-[40px] items-center justify-center gap-1 rounded bg-slate-brand font-body text-sm font-semibold text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      collapsed ? 'w-full px-0' : 'shrink-0 px-2.5'
                    }`}
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!collapsed && <span>{t('ops.nav.quickCreateShort')}</span>}
                  </button>
                </RailTooltip>
              )}
            </div>
          )}
        </div>

        {/* Zone 2: Flat Lifecycle Core (Today · Sales · Operations · Team) */}
        <nav aria-label={t('ops.nav.hubsLabel')} className="flex flex-1 flex-col gap-3 overflow-y-auto px-2 py-2.5">
          {PRIMARY_NAV_GROUPS.map((group, groupIndex) => (
            <div key={group.id} className={`space-y-0.5 ${collapsed && groupIndex > 0 ? 'border-t border-sand pt-2' : ''}`}>
              {!collapsed && (
                <p className="px-3 pt-1 pb-0.5 font-body text-xs font-semibold tracking-wider text-text-muted uppercase">
                  {t(group.labelKey)}
                </p>
              )}
              {group.items.map(renderDesktopNavItem)}
            </div>
          ))}
        </nav>

        {/* Zone 3: Bottom Utility Dock (More · Site & Admin + Compact Guide & EN/FR Footer) */}
        <div className="shrink-0 border-t border-sand p-2">
          <RailTooltip label={t('ops.nav.moreLabel')} enabled={collapsed}>
            <button
              ref={moreTriggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => {
                setNewOpen(false)
                setMoreOpen((o) => !o)
              }}
              className={desktopItemClass(isMoreActive || moreOpen)}
            >
              <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.moreLabel')}</span>
              {!collapsed && !moreOpen && <NavBadge count={moreBadgeCount} active={isMoreActive} />}
              {!collapsed && <ChevronRight className="ml-auto h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />}
              {collapsed && !moreOpen && moreBadgeCount > 0 && <NavBadge count={moreBadgeCount} compact />}
            </button>
          </RailTooltip>

          <div className={`mt-2 flex gap-1.5 border-t border-sand pt-2 ${collapsed ? 'flex-col items-stretch' : 'items-center justify-between'}`}>
            <RailTooltip label={t('ops.nav.userGuide')} enabled={collapsed}>
              <a
                href="/docs/admin/getting-started.html"
                target="_blank"
                rel="noopener noreferrer"
                className={`flex min-h-[40px] items-center gap-2 rounded px-2.5 font-body text-sm font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                  collapsed ? 'w-full justify-center px-0' : 'min-w-0 flex-1'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
                <span className={collapsed ? 'sr-only' : 'truncate'}>{t('ops.nav.userGuideShort')}</span>
              </a>
            </RailTooltip>

            {collapsed ? (
              <>
                <RailTooltip
                  label={`${t('ops.common.language')}: ${activeLang === 'en' ? 'FR' : 'EN'}`}
                  enabled={collapsed}
                >
                  <button
                    type="button"
                    onClick={() => void i18n.changeLanguage(activeLang === 'en' ? 'fr' : 'en')}
                    aria-label={t('ops.common.language')}
                    className="flex min-h-[40px] w-full items-center justify-center rounded border border-sand bg-warm-white font-body text-xs font-semibold text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    {activeLang.toUpperCase()}
                  </button>
                </RailTooltip>
                <RailTooltip label={`${t('ops.nav.sidebarExpand')} ([)`} enabled={collapsed}>
                  <button
                    type="button"
                    onClick={onToggleCollapsed}
                    aria-label={t('ops.nav.sidebarExpand')}
                    className="flex min-h-[40px] w-full items-center justify-center rounded text-text-muted transition-colors hover:bg-cream hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
                  </button>
                </RailTooltip>
              </>
            ) : (
              <div className="flex shrink-0 gap-1" role="group" aria-label={t('ops.common.language')}>
                {(['en', 'fr'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => void i18n.changeLanguage(lang)}
                    aria-pressed={activeLang === lang}
                    className={`min-h-[36px] min-w-[36px] rounded border px-2 font-body text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      activeLang === lang
                        ? 'border-slate-brand bg-slate-brand text-white'
                        : 'border-sand bg-warm-white text-charcoal hover:bg-cream'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Portaled + New Quick-Create Popover */}
      <NavPopover
        open={newOpen}
        anchorRef={newTriggerRef}
        onClose={() => setNewOpen(false)}
        ariaLabel={t('ops.nav.quickCreateMenu')}
        placement={collapsed ? 'right-start' : 'bottom-start'}
        widthClass="w-60"
      >
        <div className="space-y-0.5">
          {onNewBooking && (
            <button
              type="button"
              onClick={() => {
                setNewOpen(false)
                onNewBooking()
              }}
              className={popoverItemClass(false)}
            >
              <CalendarPlus className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <span>{t('admin.palette.actions.newBooking')}</span>
            </button>
          )}
          {onNewAgreement && (
            <button
              type="button"
              onClick={() => {
                setNewOpen(false)
                onNewAgreement()
              }}
              className={popoverItemClass(false)}
            >
              <FilePlus2 className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <span>{t('admin.palette.actions.newAgreement')}</span>
            </button>
          )}
          {onRegisterStaff && (
            <button
              type="button"
              onClick={() => {
                setNewOpen(false)
                onRegisterStaff()
              }}
              className={popoverItemClass(false)}
            >
              <UserPlus className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <span>{t('admin.palette.actions.registerStaff')}</span>
            </button>
          )}
          {onLogAbsence && (
            <button
              type="button"
              onClick={() => {
                setNewOpen(false)
                onLogAbsence()
              }}
              className={popoverItemClass(false)}
            >
              <CalendarOff className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <span>{t('ops.palette.actions.logAbsence')}</span>
            </button>
          )}
        </div>
      </NavPopover>

      {/* Portaled More · Site & Admin Popover */}
      <NavPopover
        open={moreOpen}
        anchorRef={moreTriggerRef}
        onClose={() => setMoreOpen(false)}
        ariaLabel={t('ops.nav.moreLabel')}
        placement="right-end"
        widthClass="w-64"
      >
        <div className="space-y-3">
          {moreSections.map((section, idx) => (
            <div key={section.id} className={`space-y-0.5 ${idx > 0 ? 'border-t border-sand pt-2' : ''}`}>
              <p className="px-3 pt-0.5 pb-1 font-body text-xs font-semibold tracking-wider text-text-muted uppercase">
                {t(section.labelKey)}
              </p>
              {section.items.map(renderPopoverNavItem)}
            </div>
          ))}
        </div>
      </NavPopover>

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
              {PRIMARY_NAV_GROUPS.map((group) => (
                <div key={group.id} className="space-y-1">
                  <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                    {t(group.labelKey)}
                  </p>
                  {group.items.map(renderMobileSheetItem)}
                </div>
              ))}

              {moreSections.map((section) => (
                <div key={section.id} className="space-y-1">
                  <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                    {t(section.labelKey)}
                  </p>
                  {section.items.map(renderMobileSheetItem)}
                </div>
              ))}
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
