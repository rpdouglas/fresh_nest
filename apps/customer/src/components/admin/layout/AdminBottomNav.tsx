import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarCheck, FileSignature, Kanban, LayoutDashboard, Menu } from 'lucide-react'
import { cn } from '@/lib/utils/utils'
import type { AdminNavBadges } from '../hooks/useAdminNavBadges'

interface AdminBottomNavProps {
  badges: AdminNavBadges
  moreOpen: boolean
  onOpenMore: () => void
}

/**
 * P3-E43: Phone (<768px) 5-item bottom navigation bar with 48px+ touch targets (P3 Margaret).
 * Items: Home · Leads · Bookings · Agreements · More.
 */
export function AdminBottomNav({ badges, moreOpen, onOpenMore }: AdminBottomNavProps) {
  const { t } = useTranslation()

  const items = [
    {
      id: 'home',
      to: '/admin',
      end: true,
      label: t('admin.nav.bottom.home'),
      icon: LayoutDashboard,
      badge: 0,
    },
    {
      id: 'leads',
      to: '/admin/leads',
      end: false,
      label: t('admin.nav.bottom.leads'),
      icon: Kanban,
      badge: badges.leads,
    },
    {
      id: 'bookings',
      to: '/admin/bookings',
      end: false,
      label: t('admin.nav.bottom.bookings'),
      icon: CalendarCheck,
      badge: badges.bookings,
    },
    {
      id: 'agreements',
      to: '/admin/agreements',
      end: false,
      label: t('admin.nav.bottom.agreements'),
      icon: FileSignature,
      badge: badges.agreements,
    },
  ] as const

  return (
    <nav
      aria-label={t('admin.nav.bottomNavLabel')}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-sand"
    >
      <div className="grid grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.id}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative min-h-[56px] min-w-0 px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 font-body text-sm transition-colors',
                  'focus:outline-none focus:ring-2 focus:ring-inset focus:ring-slate-brand',
                  isActive
                    ? 'text-slate-dark font-semibold bg-slate-pale'
                    : 'text-charcoal hover:bg-cream',
                )
              }
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5" aria-hidden="true" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-3 min-w-[18px] px-1 rounded bg-slate-brand text-white text-sm font-semibold leading-tight text-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full leading-tight">{item.label}</span>
            </NavLink>
          )
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-expanded={moreOpen}
          className={cn(
            'min-h-[56px] min-w-0 px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 font-body text-sm transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-inset focus:ring-slate-brand',
            moreOpen ? 'text-slate-dark font-semibold bg-slate-pale' : 'text-charcoal hover:bg-cream',
          )}
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
          <span className="truncate max-w-full leading-tight">{t('admin.nav.bottom.more')}</span>
        </button>
      </div>
    </nav>
  )
}
