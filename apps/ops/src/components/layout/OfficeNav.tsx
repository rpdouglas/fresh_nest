// Unified Office navigation shell (ADR-024):
// - Desktop (>=1024px): collapsible Fresh Nest grouped left sidebar (240px expanded / 64px icon rail)
// - Phone & Tablet (<1024px): fixed 5-item min-h-[48px] bottom navigation bar clear of iOS home indicator
// Keeps one single <nav aria-label="Hubs"> landmark across viewports for WCAG clarity and E2E reliability.
import {
  CalendarRange,
  Clock,
  ExternalLink,
  Home,
  MessageSquareHeart,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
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

const ADMIN_PORTAL_URL = (import.meta.env.VITE_ADMIN_URL ?? '').trim() || 'https://www.freshnestco.ca/admin'

interface OfficeNavProps {
  hub: HubId
  onHub: (hub: HubId) => void
  collapsed: boolean
  onToggleCollapsed: () => void
}

export default function OfficeNav({ hub, onHub, collapsed, onToggleCollapsed }: OfficeNavProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  return (
    <nav
      aria-label={t('ops.nav.hubsLabel')}
      className={`fixed inset-x-0 bottom-0 z-30 flex border-t border-sand bg-white pb-[env(safe-area-inset-bottom)] shadow-soft lg:inset-y-0 lg:right-auto lg:flex-col lg:border-t-0 lg:border-r lg:pb-0 print:hidden ${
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

      {/* Hub items: flat 5-button row on phones (<lg); grouped vertical list on desktop (lg+) */}
      <div className="flex w-full flex-1 items-stretch lg:flex-col lg:gap-4 lg:overflow-y-auto lg:px-2 lg:py-3">
        {GROUPS.map((group) => (
          <div key={group.id} className="contents lg:block lg:space-y-1">
            {!collapsed && (
              <p className="hidden px-3 pt-1 pb-0.5 font-body text-sm font-semibold tracking-wide text-text-muted uppercase lg:block">
                {t(group.labelKey)}
              </p>
            )}
            {group.hubs.map((hubId) => {
              const Icon = HUB_ICONS[hubId]
              const active = hubId === hub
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

        {/* Temporary Admin Portal bridge on desktop sidebar until PR 4 moves Admin into apps/ops */}
        <div className="hidden border-t border-sand pt-3 lg:block">
          <a
            href={ADMIN_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={t('ops.nav.adminPortal')}
            className={`flex min-h-[48px] items-center gap-3 rounded border border-sand bg-warm-white px-3 py-2 font-body text-base font-medium text-slate-dark transition-colors hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            <ExternalLink className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
            {!collapsed && <span className="truncate">{t('ops.nav.adminPortal')}</span>}
          </a>
        </div>
      </div>

      {/* Desktop Footer: EN/FR toggle */}
      <div className="hidden border-t border-sand p-2 lg:flex lg:items-center lg:justify-center">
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
    </nav>
  )
}
