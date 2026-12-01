import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Phone } from 'lucide-react'
import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  type Booking,
  type PolicySettingsValues,
} from '@freshnest/shared'
import { StatusBadge } from '../ui/StatusBadge'

interface MyLeadsCardProps {
  leads: Booking[]
  policy: PolicySettingsValues
  loading?: boolean
}

/**
 * P3-E43: "My Leads" top-5 priority snapshot on Admin Home ("Today") for P12 Lauren & P16 Ryan.
 * Each row links straight to `/admin/leads/:leadId` and provides a one-tap `tel:` button (`min-h-[48px]`).
 */
export function MyLeadsCard({ leads, policy, loading = false }: MyLeadsCardProps) {
  const { t } = useTranslation()

  return (
    <section
      aria-labelledby="my-leads-heading"
      className="bg-white border border-sand rounded shadow-sm p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="my-leads-heading" className="font-sub text-xl text-charcoal">
          {t('admin.home.myLeads.title')}
        </h2>
        <Link
          to="/admin/leads"
          className="min-h-[48px] px-3 rounded inline-flex items-center gap-1.5 font-body text-base font-medium text-slate-brand hover:bg-slate-pale hover:text-slate-dark transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('admin.home.myLeads.viewAll')}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      {loading && leads.length === 0 ? (
        <div className="py-6 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-slate-brand border-t-transparent rounded animate-spin" />
        </div>
      ) : leads.length === 0 ? (
        <p className="font-body text-base text-text-muted py-4">
          {t('admin.home.myLeads.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-sand">
          {leads.map((lead) => {
            const stage = inferPipelineStageFromBooking(lead)
            const sla = computeLeadSlaStatus({
              stage,
              createdAt: lead.createdAt,
              firstContactAt: lead.pipeline?.firstContactAt ?? null,
              needsSiteVisit: Boolean(lead.pipeline?.needsSiteVisit),
              nextFollowUpDate: lead.pipeline?.nextFollowUpDate ?? null,
              firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
              siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
            })
            const fullName = `${lead.firstName} ${lead.lastName}`.trim()
            const dialablePhone = lead.phone.replace(/[^\d+]/g, '')

            return (
              <li key={lead.id} className="py-3 flex items-center justify-between gap-3">
                <Link
                  to={`/admin/leads/${encodeURIComponent(lead.id ?? '')}`}
                  aria-label={t('admin.home.myLeads.openLead', { name: fullName })}
                  className="min-h-[48px] flex-1 min-w-0 flex flex-col justify-center rounded px-2 -mx-2 hover:bg-warm-white transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-body text-base font-semibold text-charcoal truncate">
                      {fullName}
                    </span>
                    <StatusBadge tone="brand">{lead.language.toUpperCase()}</StatusBadge>
                    {sla.isOverdue ? (
                      <StatusBadge tone="danger">{t('admin.pipeline.badges.overdue')}</StatusBadge>
                    ) : sla.isDueToday ? (
                      <StatusBadge tone="warning">{t('admin.pipeline.badges.dueToday')}</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">{t(`admin.pipeline.stages.${stage}`)}</StatusBadge>
                    )}
                  </span>
                  <span className="font-body text-base text-text-muted truncate mt-0.5">
                    {t(`admin.agreements.serviceTypes.${lead.serviceType}`, {
                      defaultValue: lead.serviceType,
                    })}{' '}
                    · {lead.preferredDate}
                  </span>
                </Link>

                {dialablePhone && (
                  <a
                    href={`tel:${dialablePhone}`}
                    aria-label={t('admin.home.myLeads.callLead', { name: fullName })}
                    className="shrink-0 min-h-[48px] min-w-[48px] rounded border border-sand bg-warm-white hover:bg-slate-pale text-slate-brand inline-flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <Phone className="w-5 h-5" aria-hidden="true" />
                  </a>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
