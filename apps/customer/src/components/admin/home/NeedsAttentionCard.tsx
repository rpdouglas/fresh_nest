import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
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
import { StatusBadge, type StatusBadgeTone } from '../ui/StatusBadge'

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
 * P3-E43: Action queue card on Admin Home ("Today").
 * Displays only live operational items with count > 0, each row `min-h-[48px]` linking
 * directly to the pre-filtered list view.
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
      to: '/admin/leads?filter=overdue&owner=all',
      tone: 'danger',
      icon: AlertTriangle,
    },
    {
      id: 'newLeads',
      count: counts.newLeads,
      label: t('admin.home.needsAttention.newLeads'),
      to: '/admin/leads?stage=new&owner=all',
      tone: 'brand',
      icon: Sparkles,
    },
    {
      id: 'unsyncedWon',
      count: counts.unsyncedWonLeads,
      label: t('admin.home.needsAttention.unsyncedWon'),
      to: '/admin/leads?filter=unsynced&owner=all',
      tone: 'warning',
      icon: CloudUpload,
    },
    {
      id: 'awaitingAgreements',
      count: counts.awaitingAgreements,
      label: t('admin.home.needsAttention.awaitingAgreements'),
      to: '/admin/agreements?status=sent',
      tone: 'info',
      icon: FileSignature,
    },
    {
      id: 'pendingBookings',
      count: counts.pendingBookings,
      label: t('admin.home.needsAttention.pendingBookings'),
      to: '/admin/bookings?status=pending',
      tone: 'warning',
      icon: CalendarCheck,
    },
    {
      id: 'pendingReviews',
      count: counts.pendingReviews,
      label: t('admin.home.needsAttention.pendingReviews'),
      to: '/admin/reviews',
      tone: 'neutral',
      icon: Star,
    },
  ]
  const rows = allRows.filter((row) => row.count > 0)

  return (
    <section
      aria-labelledby="needs-attention-heading"
      className="bg-white border border-sand rounded shadow-sm p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="needs-attention-heading" className="font-sub text-xl text-charcoal">
          {t('admin.home.needsAttention.title')}
        </h2>
      </div>

      {loading && rows.length === 0 ? (
        <div className="py-6 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-slate-brand border-t-transparent rounded animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex items-center gap-3 p-4 rounded bg-warm-white border border-sand">
          <CheckCircle2 className="w-5 h-5 text-slate-brand shrink-0" aria-hidden="true" />
          <p className="font-body text-base text-charcoal">
            {t('admin.home.needsAttention.allClear')}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-sand">
          {rows.map((row) => {
            const Icon = row.icon
            return (
              <li key={row.id}>
                <Link
                  to={row.to}
                  className="min-h-[48px] py-3 px-2 -mx-2 rounded hover:bg-warm-white flex items-center justify-between gap-3 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 text-slate-brand shrink-0" aria-hidden="true" />
                    <span className="font-body text-base text-charcoal truncate">
                      {row.label}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <StatusBadge tone={row.tone}>{row.count}</StatusBadge>
                    <ChevronRight className="w-4 h-4 text-text-muted" aria-hidden="true" />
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
