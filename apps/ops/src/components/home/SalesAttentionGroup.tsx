// First sub-group inside the unified "Needs attention" card on /today (P3-E45):
// Surfaces Sales & Quotes triage items (overdue SLA leads, new uncontacted leads,
// Won->Camelo sync queue, pending quote requests, unsigned agreements, pending reviews)
// right above Camelo Paperwork / Yesterday / Coming up inside ONE single attention box.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { TodayCrmData } from './useTodayCrmData'

interface SalesAttentionItem {
  key: string
  level: 'bad' | 'warn' | 'fyi'
  chip: string
  what: string
  to: string
  cta: string
  count: number
}

const CHIP_STYLE: Record<SalesAttentionItem['level'], string> = {
  bad: 'bg-red-50 text-red-800 before:content-["●"]',
  warn: 'bg-amber-50 text-amber-800 before:content-["▲"]',
  fyi: 'bg-cream text-charcoal before:content-["○"]',
}

const STRIPE_STYLE: Record<SalesAttentionItem['level'], string> = {
  bad: 'border-l-red-600',
  warn: 'border-l-amber-500',
  fyi: 'border-l-transparent',
}

export function SalesAttentionGroup({ crm }: { crm: TodayCrmData }) {
  const { t } = useTranslation()
  if (!crm.live) return null

  const items: SalesAttentionItem[] = [
    ...(crm.overdueLeads > 0
      ? [
          {
            key: 'crm-overdue',
            level: 'bad' as const,
            chip: t('ops.home.attention.chips.overdue'),
            what: t('admin.home.needsAttention.overdueLeads'),
            to: '/leads?filter=overdue&owner=all',
            cta: t('ops.home.attention.openLeads'),
            count: crm.overdueLeads,
          },
        ]
      : []),
    ...(crm.newLeads > 0
      ? [
          {
            key: 'crm-new',
            level: 'warn' as const,
            chip: t('ops.home.attention.chips.newLead'),
            what: t('admin.home.needsAttention.newLeads'),
            to: '/leads?stage=new&owner=all',
            cta: t('ops.home.attention.openLeads'),
            count: crm.newLeads,
          },
        ]
      : []),
    ...(crm.unsyncedWonLeads > 0
      ? [
          {
            key: 'crm-camelo',
            level: 'warn' as const,
            chip: t('ops.home.attention.chips.cameloSync'),
            what: t('admin.home.needsAttention.unsyncedWon'),
            to: '/leads?filter=unsynced&owner=all',
            cta: t('ops.home.attention.syncNow'),
            count: crm.unsyncedWonLeads,
          },
        ]
      : []),
    ...(crm.pendingBookings > 0
      ? [
          {
            key: 'crm-pending-bookings',
            level: 'warn' as const,
            chip: t('ops.home.attention.chips.quote'),
            what: t('admin.home.needsAttention.pendingBookings'),
            to: '/bookings?status=pending',
            cta: t('ops.home.attention.openBookings'),
            count: crm.pendingBookings,
          },
        ]
      : []),
    ...(crm.awaitingAgreements > 0
      ? [
          {
            key: 'crm-agreements',
            level: 'fyi' as const,
            chip: t('ops.home.attention.chips.agreement'),
            what: t('admin.home.needsAttention.awaitingAgreements'),
            to: '/agreements?status=sent',
            cta: t('ops.home.attention.openAgreements'),
            count: crm.awaitingAgreements,
          },
        ]
      : []),
    ...(crm.pendingReviews > 0
      ? [
          {
            key: 'crm-reviews',
            level: 'fyi' as const,
            chip: t('ops.home.attention.chips.review'),
            what: t('admin.home.needsAttention.pendingReviews'),
            to: '/reviews',
            cta: t('ops.home.attention.openReviews'),
            count: crm.pendingReviews,
          },
        ]
      : []),
    ...((crm.pendingTimeOff ?? 0) > 0
      ? [
          {
            key: 'team-time-off',
            level: 'warn' as const,
            chip: t('ops.home.attention.chips.timeOff'),
            what: t('admin.home.needsAttention.pendingTimeOff'),
            to: '/time-off',
            cta: t('ops.home.attention.openTimeOff'),
            count: crm.pendingTimeOff ?? 0,
          },
        ]
      : []),
    ...((crm.failedNotifications24h ?? 0) > 0
      ? [
          {
            key: 'team-notif-failures',
            level: 'bad' as const,
            chip: t('ops.home.attention.chips.notifyFailed'),
            what: t('admin.home.needsAttention.failedNotifications'),
            to: '/audit',
            cta: t('ops.home.attention.openAudit'),
            count: crm.failedNotifications24h ?? 0,
          },
        ]
      : []),
    ...((crm.failedCameloSyncs ?? 0) > 0
      ? [
          {
            key: 'planner-camelo-sync-failed',
            level: 'bad' as const,
            chip: t('ops.home.attention.chips.syncFailed'),
            what: t('admin.home.needsAttention.failedCameloSyncs'),
            to: '/planner',
            cta: t('ops.home.attention.openPlanner'),
            count: crm.failedCameloSyncs ?? 0,
          },
        ]
      : []),
    ...((crm.pendingShiftCascades ?? 0) > 0
      ? [
          {
            key: 'planner-shift-cascades',
            level: 'warn' as const,
            chip: t('ops.home.attention.chips.shiftCascade'),
            what: t('admin.home.needsAttention.pendingShiftCascades'),
            to: '/planner',
            cta: t('ops.home.attention.openPlanner'),
            count: crm.pendingShiftCascades ?? 0,
          },
        ]
      : []),
  ]

  if (items.length === 0) return null

  return (
    <div role="group" aria-labelledby="att-sales-h" className="border-t border-sand">
      <div className="flex flex-wrap items-center gap-2 bg-warm-white px-4 py-2">
        <h3 id="att-sales-h" className="font-body text-xs font-bold tracking-[0.08em] text-text-muted uppercase">
          {t('ops.home.attention.salesGroupTitle')}
        </h3>
        <span className="ml-auto font-body text-xs font-semibold text-text-muted tabular-nums">
          {items.reduce((sum, i) => sum + i.count, 0)}
        </span>
      </div>
      <ul>
        {items.map((item) => (
          <li
            key={item.key}
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-l-4 border-sand px-4 py-2.5 first:border-t-0 ${STRIPE_STYLE[item.level]}`}
          >
            <span
              className={`inline-flex items-center gap-1.5 rounded px-2.5 text-xs leading-6 font-bold whitespace-nowrap before:text-[10px] ${CHIP_STYLE[item.level]}`}
            >
              {item.chip}
            </span>
            <span className="min-w-0 flex-1 basis-52 font-body text-base font-semibold text-charcoal">
              {item.what}{' '}
              <span className="font-bold text-slate-dark tabular-nums">({item.count})</span>
            </span>
            <Link
              to={item.to}
              className="inline-flex min-h-[48px] items-center font-body text-sm font-semibold whitespace-nowrap text-slate-brand hover:text-slate-dark hover:underline focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {item.cta} →
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
