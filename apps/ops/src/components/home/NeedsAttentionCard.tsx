import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileSignature,
  Sparkles,
  Star,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { StatusBadge, type StatusBadgeTone } from '../../admin/components/ui/StatusBadge'
import Spinner from '../Spinner'

export interface AttentionCounts {
  overdueLeads: number
  newLeads: number
  unsyncedWonLeads: number
  awaitingAgreements: number
  pendingBookings: number
  pendingReviews: number
}

interface NeedsAttentionCardProps {
  counts: AttentionCounts
  loading?: boolean
}

/**
 * Unified Today CRM & Sales action queue card (P3-E44 PR 5 / P3-E43).
 * Displays only live CRM/Admin items with count > 0, each row `min-h-[48px]` linking
 * directly to the pre-filtered clean root route on ops.freshnestco.ca.
 */
export function NeedsAttentionCard({ counts, loading = false }: NeedsAttentionCardProps) {
  const { t } = useTranslation()

  const allRows: Array<{
    id: string
    count: number
    label: string
    to: string
    tone: StatusBadgeTone
    icon: typeof AlertTriangle
  }> = [
    {
      id: 'overdueLeads',
      count: counts.overdueLeads,
      label: t('admin.home.needsAttention.overdueLeads'),
      to: '/leads?filter=overdue&owner=all',
      tone: 'danger',
      icon: AlertTriangle,
    },
    {
      id: 'newLeads',
      count: counts.newLeads,
      label: t('admin.home.needsAttention.newLeads'),
      to: '/leads?stage=new&owner=all',
      tone: 'brand',
      icon: Sparkles,
    },
    {
      id: 'unsyncedWon',
      count: counts.unsyncedWonLeads,
      label: t('admin.home.needsAttention.unsyncedWon'),
      to: '/leads?filter=unsynced&owner=all',
      tone: 'warning',
      icon: CloudUpload,
    },
    {
      id: 'awaitingAgreements',
      count: counts.awaitingAgreements,
      label: t('admin.home.needsAttention.awaitingAgreements'),
      to: '/agreements?status=sent',
      tone: 'info',
      icon: FileSignature,
    },
    {
      id: 'pendingBookings',
      count: counts.pendingBookings,
      label: t('admin.home.needsAttention.pendingBookings'),
      to: '/bookings?status=pending',
      tone: 'warning',
      icon: CalendarCheck,
    },
    {
      id: 'pendingReviews',
      count: counts.pendingReviews,
      label: t('admin.home.needsAttention.pendingReviews'),
      to: '/reviews',
      tone: 'neutral',
      icon: Star,
    },
  ]
  const rows = allRows.filter((row) => row.count > 0)

  return (
    <section
      aria-labelledby="crm-attention-heading"
      className="space-y-4 rounded border border-sand bg-white p-5 shadow-soft"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="crm-attention-heading" className="font-sub text-xl text-charcoal">
          {t('ops.today.crmAttentionTitle')}
        </h2>
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center py-6">
          <Spinner className="size-6 text-slate-brand" />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex items-center gap-3 rounded border border-sand bg-warm-white p-4">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
          <p className="font-body text-base text-charcoal">{t('admin.home.needsAttention.allClear')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-sand">
          {rows.map((row) => {
            const Icon = row.icon
            return (
              <li key={row.id}>
                <Link
                  to={row.to}
                  className="-mx-2 flex min-h-[48px] items-center justify-between gap-3 rounded px-2 py-3 transition-colors hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                    <span className="truncate font-body text-base text-charcoal">{row.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusBadge tone={row.tone}>{row.count}</StatusBadge>
                    <ChevronRight className="h-4 w-4 text-text-muted" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
