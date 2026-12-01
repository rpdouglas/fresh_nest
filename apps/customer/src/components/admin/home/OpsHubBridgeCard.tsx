import { useTranslation } from 'react-i18next'
import { CalendarDays, Clock, ExternalLink, LayoutGrid, Receipt } from 'lucide-react'
import { OPS_HUB_LINKS, OPS_HUB_URL } from '../layout/adminNav'

const HUB_ICONS = {
  dashboard: LayoutGrid,
  schedule: CalendarDays,
  payroll: Clock,
  invoicing: Receipt,
} as const

/**
 * P3-E43 (ADR-022 Phase 1–2): Direct bridge card from Admin Home to the 4 key hubs in `ops.freshnestco.ca`.
 */
export function OpsHubBridgeCard() {
  const { t } = useTranslation()

  return (
    <section
      aria-labelledby="ops-hub-bridge-heading"
      className="bg-white border border-sand rounded shadow-sm p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="ops-hub-bridge-heading" className="font-sub text-xl text-charcoal">
            {t('admin.home.opsHub.title')}
          </h2>
          <p className="font-body text-base text-text-muted mt-1">
            {t('admin.home.opsHub.subtitle')}
          </p>
        </div>
        <a
          href={OPS_HUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('admin.home.opsHub.openHub')}
          className="shrink-0 min-h-[48px] min-w-[48px] rounded border border-slate-brand text-slate-brand hover:bg-slate-pale inline-flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <ExternalLink className="w-5 h-5" aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {OPS_HUB_LINKS.map((hub) => {
          const Icon = HUB_ICONS[hub.id]
          return (
            <a
              key={hub.id}
              href={hub.href}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-3.5 py-2.5 rounded border border-sand bg-warm-white hover:bg-slate-pale hover:border-slate-brand text-charcoal font-body text-base font-medium flex items-center justify-between gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
                <span className="truncate">{t(hub.labelKey)}</span>
              </span>
              <ExternalLink className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
            </a>
          )
        })}
      </div>
    </section>
  )
}
