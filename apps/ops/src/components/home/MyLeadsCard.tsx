import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  type Booking,
  type PolicySettingsValues,
} from '@freshnest/shared'
import { ArrowRight, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../admin/components/ui/StatusBadge'
import Spinner from '../Spinner'

interface MyLeadsCardProps {
  leads: Booking[]
  policy: PolicySettingsValues
  loading?: boolean
}

/**
 * Unified Today "My Leads" top-5 priority snapshot for P12 Lauren & P16 Ryan (P3-E44 PR 5).
 * Links straight to `/leads/:leadId` with a one-tap `tel:` button (`min-h-[48px]`).
 */
export function MyLeadsCard({ leads, policy, loading = false }: MyLeadsCardProps) {
  const { t } = useTranslation()

  return (
    <section aria-labelledby="my-leads-heading" className="space-y-4 rounded border border-sand bg-white p-5 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <h2 id="my-leads-heading" className="font-sub text-xl text-charcoal">
          {t('admin.home.myLeads.title')}
        </h2>
        <Link
          to="/leads"
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded px-3 font-body text-base font-medium text-slate-brand transition-colors hover:bg-slate-pale hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('admin.home.myLeads.viewAll')}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {loading && leads.length === 0 ? (
        <div className="flex items-center justify-center py-6">
          <Spinner className="size-6 text-slate-brand" />
        </div>
      ) : leads.length === 0 ? (
        <p className="py-4 font-body text-base text-text-muted">{t('admin.home.myLeads.empty')}</p>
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
              <li key={lead.id} className="flex items-center justify-between gap-3 py-3">
                <Link
                  to={`/leads/${encodeURIComponent(lead.id ?? '')}`}
                  aria-label={t('admin.home.myLeads.openLead', { name: fullName })}
                  className="-mx-2 flex min-h-[48px] min-w-0 flex-1 flex-col justify-center rounded px-2 transition-colors hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-body text-base font-semibold text-charcoal">{fullName}</span>
                    <StatusBadge tone="brand">{lead.language.toUpperCase()}</StatusBadge>
                    {sla.isOverdue ? (
                      <StatusBadge tone="danger">{t('admin.pipeline.badges.overdue')}</StatusBadge>
                    ) : sla.isDueToday ? (
                      <StatusBadge tone="warning">{t('admin.pipeline.badges.dueToday')}</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">{t(`admin.pipeline.stages.${stage}`)}</StatusBadge>
                    )}
                  </span>
                  <span className="mt-0.5 truncate font-body text-base text-text-muted">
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
                    className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded border border-sand bg-warm-white text-slate-brand transition-colors hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <Phone className="h-5 w-5" aria-hidden="true" />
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
