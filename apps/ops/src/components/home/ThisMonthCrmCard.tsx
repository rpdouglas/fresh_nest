// Below-the-fold Sales & CRM monthly summary card (P3-E45):
// Pairs cleanly with Camelo's "This pay period so far" scorecard.
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { TodayCrmData } from './useTodayCrmData'

export function ThisMonthCrmCard({ crm }: { crm: TodayCrmData }) {
  const { t } = useTranslation()
  if (!crm.live) return null

  return (
    <section aria-labelledby="home-kpis-heading" className="space-y-4 rounded border border-sand bg-white p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 id="home-kpis-heading" className="font-display text-lg font-bold text-charcoal">
          {t('admin.home.kpis.title')}
        </h2>
        <Link
          to="/reports"
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded px-3 font-body text-sm font-semibold text-slate-brand transition-colors hover:bg-slate-pale hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('admin.home.kpis.viewReports')}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          to="/bookings"
          className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span className="font-body text-sm text-text-muted">{t('admin.home.kpis.totalBookings')}</span>
          <span className="font-display text-2xl font-bold text-charcoal tabular-nums">
            {crm.totalBookings === null ? '…' : crm.totalBookings}
          </span>
        </Link>

        <Link
          to="/leads"
          className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span className="font-body text-sm text-text-muted">{t('admin.home.kpis.openPipeline')}</span>
          <span className="font-display text-2xl font-bold text-charcoal tabular-nums">{crm.openPipeline}</span>
          <span className="font-body text-sm text-text-muted">
            {t('admin.home.kpis.conversionRate', { rate: crm.conversionRate })}
          </span>
        </Link>

        <Link
          to="/agreements"
          className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span className="font-body text-sm text-text-muted">{t('admin.home.kpis.signedThisMonth')}</span>
          <span className="font-display text-2xl font-bold text-charcoal tabular-nums">{crm.signedThisMonth}</span>
        </Link>
      </div>
    </section>
  )
}
