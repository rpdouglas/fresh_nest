import { computeLeadSlaStatus, formatCents, isOpenPipelineStage } from '@freshnest/shared'
import { Calendar, DollarSign, MapPin, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useMyLeads } from './useMyLeads'

export function MyLeadsPage() {
  const { t, i18n } = useTranslation()
  const { leads, loading, error, reload } = useMyLeads()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-bold text-charcoal">{t('fsm.myLeads.title')}</h2>
          <p className="mt-1 font-body text-base text-text-muted">{t('fsm.myLeads.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            void reload()
          }}
          className="min-h-[48px] rounded border border-sand bg-white px-4 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          {t('fsm.myLeads.refresh')}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {t('fsm.myLeads.loadError')}
        </div>
      )}

      {loading ? (
        <div className="rounded border border-sand bg-white p-8 text-center font-body text-base text-text-muted">
          {t('fsm.myLeads.loading')}
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded border border-sand bg-white p-8 text-center font-body text-base text-text-muted">
          {t('fsm.myLeads.empty')}
        </div>
      ) : (
        <div className="space-y-4">
          {leads.map((lead) => {
            const sla = computeLeadSlaStatus({
              stage: lead.pipeline.stage,
              createdAt: new Date(lead.createdAtIso),
              firstContactAt: lead.pipeline.firstContactAtIso ? new Date(lead.pipeline.firstContactAtIso) : null,
              needsSiteVisit: lead.pipeline.needsSiteVisit,
              nextFollowUpDate: lead.pipeline.nextFollowUpDate,
            })
            const open = isOpenPipelineStage(lead.pipeline.stage)
            return (
              <article key={lead.bookingId} className="space-y-3 rounded border border-sand bg-white p-5 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-sub text-xl font-semibold text-charcoal">
                      {lead.firstName} {lead.lastName}
                    </h3>
                    <p className="font-body text-base text-text-muted">
                      {t(`fsm.shifts.serviceTypes.${lead.serviceType}`, { defaultValue: lead.serviceType })} ·{' '}
                      {lead.preferredDate}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-pale px-2.5 py-1 font-body text-sm font-medium text-slate-dark uppercase">
                      {lead.language}
                    </span>
                    <span className="rounded border border-sand bg-cream px-2.5 py-1 font-body text-sm font-medium text-charcoal">
                      {t(`fsm.myLeads.stages.${lead.pipeline.stage}`)}
                    </span>
                    {open && sla.isOverdue && (
                      <span className="rounded bg-red-100 px-2.5 py-1 font-body text-sm font-medium text-red-800">
                        ! {t('fsm.myLeads.overdue')}
                      </span>
                    )}
                    {open && sla.isDueToday && (
                      <span className="rounded bg-amber-100 px-2.5 py-1 font-body text-sm font-medium text-amber-900">
                        {t('fsm.myLeads.dueToday')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Icon-first metadata (P10 Ahmed) */}
                <div className="grid grid-cols-1 gap-2 font-body text-base text-charcoal sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                    <span>{lead.locationDisplay}</span>
                  </div>

                  {lead.pipeline.nextFollowUpDate && (
                    <div className="flex items-center gap-2">
                      <Calendar className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                      <span>{t('fsm.myLeads.followUpOn', { date: lead.pipeline.nextFollowUpDate })}</span>
                    </div>
                  )}

                  {typeof lead.pipeline.quotedPriceCents === 'number' && (
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                      <span>{formatCents(lead.pipeline.quotedPriceCents, i18n.language)}</span>
                    </div>
                  )}
                </div>

                {/* Action row (48px touch targets — P3 Margaret) */}
                <div className="flex flex-wrap gap-3 border-t border-sand pt-2">
                  <a
                    href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded border border-slate-brand px-4 font-body text-base font-medium text-slate-brand hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {t('fsm.myLeads.callClient')}
                  </a>
                  <Link
                    to={`/me/leads/${lead.bookingId}`}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 font-body text-base font-medium text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    {t('fsm.myLeads.openLead')}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default MyLeadsPage
