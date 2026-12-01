import { NavLink, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { cn } from '@/lib/utils/utils'
import { visibleAdminNavGroups } from './adminNav'
import type { AdminNavBadges } from '../hooks/useAdminNavBadges'

interface AdminSidebarProps {
  isOwner: boolean
  badges: AdminNavBadges
  collapsed: boolean
  onToggleCollapsed: () => void
}

/**
 * P3-E43: Desktop (240px) and tablet (64px icon rail) left navigation sidebar.
 * Hidden on phones (<768px) where `AdminBottomNav` + `AdminMoreSheet` take over.
 */
export function AdminSidebar({
  isOwner,
  badges,
  collapsed,
  onToggleCollapsed,
}: AdminSidebarProps) {
  const { t } = useTranslation()
  const groups = visibleAdminNavGroups(isOwner)

  return (
    <aside
      className={cn(
        'hidden md:flex flex-col shrink-0 bg-white border-r border-sand sticky top-0 h-screen overflow-y-auto transition-all duration-150',
        collapsed ? 'w-16' : 'w-16 lg:w-60',
      )}
    >
      {/* Brand Header */}
      <div className="h-16 shrink-0 flex items-center justify-between px-3 border-b border-sand">
        <Link
          to="/admin"
          className={cn(
            'min-h-[48px] inline-flex items-center gap-2.5 rounded px-1.5 text-charcoal hover:text-slate-brand transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand',
            collapsed && 'justify-center w-full px-0',
          )}
          aria-label={t('admin.meta.title')}
        >
          <span className="w-9 h-9 rounded bg-slate-brand text-white font-display text-xl font-bold inline-flex items-center justify-center shrink-0">
            FN
          </span>
          <span className={cn('min-w-0 leading-tight', collapsed ? 'hidden' : 'hidden lg:block')}>
            <span className="block font-display text-lg font-bold text-charcoal truncate">
              Fresh Nest
            </span>
            <span className="block font-body text-sm text-text-muted truncate">
              {t('admin.shell.brandSubtitle')}
            </span>
          </span>
        </Link>

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? t('admin.shell.expandSidebar') : t('admin.shell.collapseSidebar')}
          title={collapsed ? t('admin.shell.expandSidebar') : t('admin.shell.collapseSidebar')}
          className="hidden lg:inline-flex items-center justify-center min-h-[48px] min-w-[48px] rounded text-text-muted hover:text-charcoal hover:bg-cream transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand shrink-0"
        >
          {collapsed ? (
            <PanelLeftOpen className="w-5 h-5" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav aria-label={t('admin.nav.sidebarLabel')} className="flex-1 py-3 px-2 space-y-4">
        {groups.map((group) => (
          <div key={group.id} className="space-y-1">
            {group.labelKey && (
              <p
                className={cn(
                  'px-3 pt-1 pb-0.5 font-body text-sm font-semibold uppercase tracking-wide text-text-muted',
                  collapsed ? 'sr-only' : 'sr-only lg:not-sr-only',
                )}
              >
                {t(group.labelKey)}
              </p>
            )}

            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                const label = t(item.labelKey)
                const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0

                if (item.href) {
                  return (
                    <li key={item.id}>
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={label}
                        aria-label={label}
                        className={cn(
                          'group min-h-[48px] px-3 py-2 rounded border border-sand bg-warm-white hover:bg-slate-pale text-slate-dark font-body text-base font-medium transition-colors',
                          'flex items-center gap-3 focus:outline-none focus:ring-2 focus:ring-slate-brand',
                          collapsed && 'justify-center px-0',
                        )}
                      >
                        <Icon className="w-5 h-5 text-slate-brand shrink-0" aria-hidden="true" />
                        <span className={cn('min-w-0 flex-1', collapsed ? 'hidden' : 'hidden lg:block')}>
                          <span className="block truncate">{label}</span>
                          {item.captionKey && (
                            <span className="block text-base font-normal text-text-muted group-hover:text-slate-dark truncate">
                              {t(item.captionKey)}
                            </span>
                          )}
                        </span>
                      </a>
                    </li>
                  )
                }

                return (
                  <li key={item.id}>
                    <NavLink
                      to={item.path!}
                      end={item.end}
                      title={label}
                      aria-label={label}
                      className={({ isActive }) =>
                        cn(
                          'relative min-h-[48px] px-3 py-2 rounded font-body text-base transition-colors',
                          'flex items-center gap-3 focus:outline-none focus:ring-2 focus:ring-slate-brand',
                          collapsed && 'justify-center px-0',
                          isActive
                            ? 'bg-slate-pale text-slate-dark font-semibold border-l-4 border-slate-brand'
                            : 'text-charcoal hover:bg-cream font-medium',
                        )
                      }
                    >
                      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span className={cn('flex-1 truncate', collapsed ? 'hidden' : 'hidden lg:inline')}>
                        {label}
                      </span>

                      {item.fsmBadge && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded border border-sand bg-cream font-body text-sm font-medium text-charcoal shrink-0',
                            collapsed ? 'hidden' : 'hidden lg:inline-flex',
                          )}
                        >
                          {t('admin.nav.fsmBadge')}
                        </span>
                      )}

                      {badgeCount > 0 && (
                        <>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded bg-slate-brand text-white font-body text-sm font-semibold shrink-0',
                              collapsed ? 'hidden' : 'hidden lg:inline-flex',
                            )}
                          >
                            {badgeCount}
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute top-2 right-2 w-2.5 h-2.5 rounded bg-slate-brand',
                              collapsed ? 'block' : 'block lg:hidden',
                            )}
                          />
                        </>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  )
}
