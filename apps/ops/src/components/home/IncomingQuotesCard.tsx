// Right-column card 1 on /today (P3-E45):
// Shows new, uncontacted quote requests (`stage === 'new'`) with EN/FR badge (P1/P5),
// service type, preferred date, Ref #, 1-tap 48px Call button, and direct /leads/:id link.
import { computeLeadSlaStatus, type Booking, type PolicySettingsValues } from '@freshnest/shared'
import { ArrowRight, CheckCircle2, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Spinner from '../Spinner'

interface IncomingQuotesCardProps {
  quotes: Booking[]
  policy: PolicySettingsValues
  loading: boolean
  live: boolean
}

function formatServiceLabel(serviceType: string): string {
  return serviceType
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function IncomingQuotesCard({ quotes, policy, loading, live }: IncomingQuotesCardProps) {
  const { t } = useTranslation()

  return (
    <section aria-labelledby="incoming-quotes-heading" className="overflow-hidden rounded border border-sand bg-white shadow-soft">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 id="incoming-quotes-heading" className="font-display text-lg font-bold text-charcoal">
            {t('ops.home.incomingQuotes.title')}
          </h2>
          {live && !loading && (
            <span
              className={`inline-flex min-w-[24px] items-center justify-center rounded px-2 py-0.5 font-body text-xs font-bold tabular-nums ${
                quotes.length > 0 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {quotes.length}
            </span>
          )}
        </div>
        <Link
          to="/bookings?status=pending"
          className="inline-flex min-h-[48px] items-center gap-1 rounded px-2 font-body text-sm font-semibold text-slate-brand transition-colors hover:bg-slate-pale hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('ops.home.incomingQuotes.viewAll')}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </header>

      {!live ? (
        <div className="px-4 py-4">
          <p className="font-body text-base text-text-muted">{t('ops.home.incomingQuotes.offlineNote')}</p>
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 px-4 py-6 text-text-muted">
          <Spinner className="h-5 w-5 text-slate-brand" />
          <span className="font-body text-base">{t('ops.common.loading')}</span>
        </div>
      ) : quotes.length === 0 ? (
        <div className="flex items-center gap-2.5 px-4 py-5 text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="font-body text-base font-medium">{t('ops.home.incomingQuotes.empty')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-sand">
          {quotes.map((lead) => {
            const name = `${lead.firstName} ${lead.lastName}`.trim()
            const refCode = lead.id ? lead.id.slice(0, 8).toUpperCase() : ''
            const langCode = lead.language === 'fr' ? 'FR' : 'EN'
            const sla = computeLeadSlaStatus({
              stage: 'new',
              createdAt: lead.createdAt,
              firstContactAt: lead.pipeline?.firstContactAt ?? null,
              needsSiteVisit: Boolean(lead.pipeline?.needsSiteVisit),
              nextFollowUpDate: lead.pipeline?.nextFollowUpDate ?? null,
              firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
              siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
            })
            const sanitizedPhone = lead.phone.replace(/[^+\d]/g, '')

            return (
              <li key={lead.id ?? lead.email} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <Link
                  to={lead.id ? `/leads/${encodeURIComponent(lead.id)}` : '/leads'}
                  aria-label={t('admin.home.myLeads.openLead', { name })}
                  className="-mx-2 flex min-h-[48px] min-w-0 flex-1 flex-col justify-center rounded px-2 py-1 transition-colors hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-body text-base font-semibold text-charcoal">{name}</span>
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
                    {formatServiceLabel(lead.serviceType)}
                    {lead.preferredDate ? ` · ${lead.preferredDate}` : ''}
                    {refCode ? ` · Ref #${refCode}` : ''}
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
