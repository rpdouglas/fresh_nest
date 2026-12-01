import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils/utils'
import { AdminDialog } from '../ui/AdminDialog'
import { visibleAdminNavGroups } from './adminNav'
import type { AdminNavBadges } from '../hooks/useAdminNavBadges'

interface AdminMoreSheetProps {
  open: boolean
  onClose: () => void
  isOwner: boolean
  badges: AdminNavBadges
}

/**
 * P3-E43: Full-height phone "More" navigation sheet with Operations Hub ↗ and all grouped sections.
 * Respects `isOwner` so `Team & Roles` is hidden from Managers (P16 Ryan).
 */
export function AdminMoreSheet({ open, onClose, isOwner, badges }: AdminMoreSheetProps) {
  const { t } = useTranslation()
  const groups = visibleAdminNavGroups(isOwner)

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      labelledBy="admin-more-sheet-title"
      overlayClassName="fixed inset-0 z-50 bg-charcoal/50 flex items-end md:items-center justify-center p-4 overflow-y-auto"
      panelClassName="bg-warm-white border border-sand rounded p-5 shadow-xl w-full max-w-lg flex flex-col gap-5"
      phoneLayout="fullscreen"
    >
      <div className="pr-14">
        <h2 id="admin-more-sheet-title" className="font-display text-2xl font-bold text-charcoal">
          {t('admin.nav.moreTitle')}
        </h2>
      </div>

      <div className="space-y-5 pb-6">
        {groups.map((group) => (
          <div key={group.id} className="space-y-2">
            {group.labelKey && (
              <p className="font-body text-sm font-semibold uppercase tracking-wide text-text-muted">
                {t(group.labelKey)}
              </p>
            )}

            <ul className="space-y-1.5">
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
                        onClick={onClose}
                        className="group min-h-[48px] px-4 py-2.5 rounded border border-slate-brand bg-white hover:bg-slate-pale text-slate-dark font-body text-base font-medium flex items-center gap-3 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                      >
                        <Icon className="w-5 h-5 text-slate-brand shrink-0" aria-hidden="true" />
                        <span className="flex-1 min-w-0">
                          <span className="block">{label}</span>
                          {item.captionKey && (
                            <span className="block text-base font-normal text-text-muted group-hover:text-slate-dark">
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
                      onClick={onClose}
                      className={({ isActive }) =>
                        cn(
                          'min-h-[48px] px-4 py-2.5 rounded border font-body text-base flex items-center gap-3 transition-colors',
                          'focus:outline-none focus:ring-2 focus:ring-slate-brand',
                          isActive
                            ? 'bg-slate-pale border-slate-brand text-slate-dark font-semibold'
                            : 'bg-white border-sand text-charcoal hover:bg-cream font-medium',
                        )
                      }
                    >
                      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span className="flex-1 truncate">{label}</span>
                      {item.fsmBadge && (
                        <span className="px-2 py-0.5 rounded border border-sand bg-cream font-body text-sm font-medium text-charcoal">
                          {t('admin.nav.fsmBadge')}
                        </span>
                      )}
                      {badgeCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-brand text-white font-body text-sm font-semibold">
                          {badgeCount}
                        </span>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </AdminDialog>
  )
}
