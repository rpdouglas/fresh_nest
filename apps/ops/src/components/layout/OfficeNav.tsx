// Unified Office navigation shell (ADR-024):
// - Desktop (>=1024px): collapsible Fresh Nest grouped left sidebar (240px expanded / 64px icon rail)
//   combining the 5 Camelo Ops hubs (`<nav aria-label="Hubs">`) + the 11 migrated Admin & CRM routes
//   (`<nav aria-label="Admin & CRM">`) in ONE cohesive sidebar — zero external portal hops.
// - Phone & Tablet (<1024px): fixed 5-item min-h-[48px] bottom navigation bar + slide-over Admin drawer.
// Keeps `<nav aria-label="Hubs">` strictly scoped to the 5 hub buttons.
import {
  CalendarRange,
  Clock,
  Home,
  MessageSquareHeart,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { visibleOpsAdminNavGroups } from '../../admin/adminRoutes'
import type { HubId } from '../../lib/hubs'

const HUB_ICONS: Record<HubId, LucideIcon> = {
  home: Home,
  schedule: CalendarRange,
  pay: Clock,
  billing: ReceiptText,
  clients: MessageSquareHeart,
}

interface NavGroup {
  id: string
  labelKey: string
  hubs: HubId[]
}

const GROUPS: readonly NavGroup[] = [
  { id: 'today', labelKey: 'ops.nav.groupToday', hubs: ['home'] },
  { id: 'operations', labelKey: 'ops.nav.groupOperations', hubs: ['schedule', 'pay', 'billing'] },
  { id: 'clients', labelKey: 'ops.nav.groupClients', hubs: ['clients'] },
]

interface OfficeNavProps {
  hub: HubId
  activeAdminPath: string | null
  isOwner: boolean
  onHub: (hub: HubId) => void
  onAdminPath: (path: string) => void
  collapsed: boolean
  onToggleCollapsed: () => void
  mobileAdminOpen: boolean
  onCloseMobileAdmin: () => void
}

export default function OfficeNav({
  hub,
  activeAdminPath,
  isOwner,
  onHub,
  onAdminPath,
  collapsed,
  onToggleCollapsed,
  mobileAdminOpen,
  onCloseMobileAdmin,
}: OfficeNavProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const adminGroups = visibleOpsAdminNavGroups(isOwner)

  const isAdminItemActive = (itemPath: string) =>
    Boolean(activeAdminPath && (activeAdminPath === itemPath || activeAdminPath.startsWith(`${itemPath}/`)))

  return (
    <>
      <aside
        className={`fixed inset-x-0 bottom-0 z-30 flex border-t border-sand bg-white shadow-soft lg:inset-y-0 lg:right-auto lg:flex-col lg:border-t-0 lg:border-r print:hidden ${
          collapsed ? 'lg:w-16' : 'lg:w-60'
        }`}
      >
        {/* Desktop Brand Header */}
        <div className="hidden h-16 shrink-0 items-center justify-between border-b border-sand px-3 lg:flex">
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
          <div className="hidden justify-center border-b border-sand py-2 lg:flex">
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

        <div className="flex w-full flex-1 lg:flex-col lg:overflow-y-auto">
          {/* Hub navigation landmark: strictly the 5 hub buttons */}
          <nav
            aria-label={t('ops.nav.hubsLabel')}
            className="flex w-full items-stretch pb-[env(safe-area-inset-bottom)] lg:flex-col lg:gap-4 lg:px-2 lg:py-3 lg:pb-3"
          >
            {GROUPS.map((group) => (
              <div key={group.id} className="contents lg:block lg:space-y-1">
                {!collapsed && (
                  <p className="hidden px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase lg:block">
                    {t(group.labelKey)}
                  </p>
                )}
                {group.hubs.map((hubId) => {
                  const Icon = HUB_ICONS[hubId]
                  const active = !activeAdminPath && hubId === hub
                  const label = t(`ops.nav.hubs.${hubId}`)
                  return (
                    <button
                      key={hubId}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? label : undefined}
                      onClick={() => onHub(hubId)}
                      className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 font-body text-[11px] leading-tight font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand lg:w-full lg:flex-none lg:flex-row lg:gap-3 lg:rounded lg:px-3 lg:py-2 lg:text-left lg:text-base ${
                        collapsed ? 'lg:justify-center lg:px-0' : 'lg:justify-start'
                      } ${
                        active
                          ? 'text-slate-dark lg:bg-slate-brand lg:text-white'
                          : 'text-text-muted hover:text-charcoal lg:text-charcoal lg:hover:bg-cream'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-12 items-center justify-center rounded lg:h-auto lg:w-auto lg:bg-transparent ${
                          active ? 'bg-slate-pale text-slate-dark lg:text-white' : ''
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      </span>
                      <span className={collapsed ? 'lg:sr-only' : 'truncate'}>{label}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>

          {/* Desktop Admin & CRM Navigation (Sales, Website, People & Admin) */}
          <nav
            aria-label={t('ops.nav.adminSectionLabel')}
            className="hidden border-t border-sand px-2 py-3 lg:flex lg:flex-col lg:gap-4"
          >
            {adminGroups.map((group) => (
              <div key={group.id} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                    {t(group.labelKey)}
                  </p>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon
                  const active = isAdminItemActive(item.path)
                  const label = t(item.labelKey)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? label : undefined}
                      onClick={() => onAdminPath(item.path)}
                      className={`flex min-h-[48px] w-full items-center gap-3 rounded px-3 py-2 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                        collapsed ? 'justify-center px-0' : 'justify-start'
                      } ${
                        active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Desktop Footer: EN/FR toggle */}
        <div className="hidden border-t border-sand p-2 lg:block">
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

      {/* Mobile / Tablet Admin & CRM Drawer (<1024px) */}
      {mobileAdminOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-charcoal/50 lg:hidden print:hidden" role="dialog" aria-modal="true" aria-label={t('ops.nav.adminSectionLabel')}>
          <div className="flex h-full w-full max-w-xs flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-sand px-4 py-3">
              <span className="font-display text-xl font-bold text-charcoal">{t('ops.nav.adminSectionLabel')}</span>
              <button
                type="button"
                onClick={onCloseMobileAdmin}
                aria-label={t('admin.dialog.close', { defaultValue: 'Close' })}
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
              {adminGroups.map((group) => (
                <div key={group.id} className="space-y-1">
                  <p className="px-3 pb-1 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                    {t(group.labelKey)}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const active = isAdminItemActive(item.path)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          onAdminPath(item.path)
                          onCloseMobileAdmin()
                        }}
                        className={`flex min-h-[48px] w-full items-center gap-3 rounded px-3 py-2 text-left font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                          active ? 'bg-slate-brand text-white' : 'text-charcoal hover:bg-cream'
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                        <span>{t(item.labelKey)}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
            <div className="border-t border-sand p-3">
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
