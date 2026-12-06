// Right-column card 2 on /today (P3-E45):
// Shows active follow-ups (`contacted`, `site_visit`, `quoted`) assigned to the signed-in
// Owner/Manager — strictly non-overlapping with IncomingQuotesCard (`stage === 'new'`).
import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  type Booking,
  type PipelineStage,
  type PolicySettingsValues,
} from '@freshnest/shared'
import { ArrowRight, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { StatusBadge, type StatusBadgeTone } from '../../admin/components/ui/StatusBadge'
import Spinner from '../Spinner'

interface MyFollowUpsCardProps {
  leads: Booking[]
  policy: PolicySettingsValues
  loading: boolean
  live: boolean
}

function formatCadCents(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}

function stageTone(stage: PipelineStage): StatusBadgeTone {
  switch (stage) {
    case 'quoted':
      return 'brand'
    case 'site_visit':
      return 'warning'
    case 'contacted':
      return 'info'
    default:
      return 'neutral'
  }
}

export function MyFollowUpsCard({ leads, policy, loading, live }: MyFollowUpsCardProps) {
  const { t } = useTranslation()

  return (
    <section aria-labelledby="my-followups-heading" className="overflow-hidden rounded border border-sand bg-white shadow-soft">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 id="my-followups-heading" className="font-display text-lg font-bold text-charcoal">
            {t('ops.home.followUps.title')}
          </h2>
          {live && !loading && (
            <span className="inline-flex min-w-[24px] items-center justify-center rounded bg-cream px-2 py-0.5 font-body text-xs font-bold text-charcoal tabular-nums">
              {leads.length}
            </span>
          )}
        </div>
        <Link
          to="/leads"
          className="inline-flex min-h-[48px] items-center gap-1 rounded px-2 font-body text-sm font-semibold text-slate-brand transition-colors hover:bg-slate-pale hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('ops.home.followUps.viewAll')}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </header>

      {!live ? (
        <div className="px-4 py-4">
          <p className="font-body text-base text-text-muted">{t('ops.home.followUps.offlineNote')}</p>
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 px-4 py-6 text-text-muted">
          <Spinner className="h-5 w-5 text-slate-brand" />
          <span className="font-body text-base">{t('ops.common.loading')}</span>
        </div>
      ) : leads.length === 0 ? (
        <div className="px-4 py-5">
          <p className="font-body text-base text-text-muted">{t('ops.home.followUps.empty')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-sand">
          {leads.map((lead) => {
            const stage = inferPipelineStageFromBooking(lead)
            const langCode = lead.language === 'fr' ? 'FR' : 'EN'
            const sla = computeLeadSlaStatus({
              stage,
              createdAt: lead.createdAt,
              firstContactAt: lead.pipeline?.firstContactAt ?? null,
              needsSiteVisit: Boolean(lead.pipeline?.needsSiteVisit),
              nextFollowUpDate: lead.pipeline?.nextFollowUpDate ?? null,
              firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
              siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
            })
            const name = `${lead.firstName} ${lead.lastName}`.trim()
            const sanitizedPhone = lead.phone.replace(/[^+\d]/g, '')
            const quoted = lead.pipeline?.quotedPriceCents

            return (
              <li key={lead.id ?? lead.email} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <Link
                  to={lead.id ? `/leads/${encodeURIComponent(lead.id)}` : '/leads'}
                  aria-label={t('admin.home.myLeads.openLead', { name })}
                  className="-mx-2 flex min-h-[48px] min-w-0 flex-1 flex-col justify-center rounded px-2 py-1 transition-colors hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-body text-base font-semibold text-charcoal">{name}</span>
                    <StatusBadge tone={stageTone(stage)} className="px-2 py-0 text-xs">
                      {t(`admin.pipeline.stages.${stage}`)}
                    </StatusBadge>
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 font-body text-xs font-bold uppercase ${
                        langCode === 'FR' ? 'bg-slate-pale text-slate-dark' : 'bg-cream text-text-muted'
                      }`}
                    >
                      {langCode}
                    </span>
                    {sla.isOverdue && (
                      <span className="inline-flex items-center rounded bg-red-100 px-1.5 py-0.5 font-body text-xs font-bold text-red-800">
                        {t('ops.home.slaOverdue')}
                      </span>
                    )}
                  </span>
                  <span className="truncate font-body text-sm text-text-muted">
                    {typeof quoted === 'number' && quoted > 0 ? `${formatCadCents(quoted)} · ` : ''}
                    {lead.pipeline?.nextFollowUpDate
                      ? t('ops.home.followUps.followUpOn', { date: lead.pipeline.nextFollowUpDate })
                      : lead.preferredDate}
                  </span>
                </Link>

                {sanitizedPhone && (
                  <a
                    href={`tel:${sanitizedPhone}`}
                    aria-label={t('admin.home.myLeads.callLead', { name })}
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
