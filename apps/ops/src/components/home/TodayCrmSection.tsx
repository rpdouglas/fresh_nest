// Unified Today CRM & Sales Workbench (P3-E44 PR 5 / ADR-024):
// Pairs directly with Camelo's DashboardView on `/today` so P12 Lauren & P16 Ryan triage
// Camelo ops AND Fresh Nest Sales/CRM (Won->Camelo sync queue, unsigned Agreements, exact
// Pending Bookings, Pending Reviews, My Leads, and Quick Actions) in one 10-second view.
// Makes ZERO Firebase calls in local dev / pretend-Camelo E2E (`!isFirebaseConfigured || dev:`).
import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  isOpenPipelineStage,
  sortLeadsByPriority,
  toMillis,
  todayInZone,
} from '@freshnest/shared'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CalendarPlus, FileSignature, Search, UserPlus } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { LEADS_BADGE_QUERY_KEY, usePendingReviewsCount } from '../../admin/components/hooks/useAdminNavBadges'
import { useAgreements } from '../../admin/components/hooks/useAgreements'
import { useBookingCounts } from '../../admin/components/hooks/useBookingCounts'
import { usePipeline } from '../../admin/components/hooks/usePipeline'
import { usePolicySettings } from '../../admin/components/hooks/usePolicySettings'
import { isFirebaseConfigured } from '../../lib/firebase'
import type { Editor } from '../useEditor'
import { MyLeadsCard } from './MyLeadsCard'
import { NeedsAttentionCard } from './NeedsAttentionCard'

export interface TodayCrmSectionProps {
  editor: Editor
  onOpenPalette: () => void
  onNewBooking: () => void
  onNewAgreement: () => void
  onRegisterStaff: () => void
}

function LiveCrmWorkbench({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const adminEmail = editor.email.trim().toLowerCase()

  const { policy } = usePolicySettings(true)
  const pipeline = usePipeline(true, adminEmail, policy)
  const bookingCountsQuery = useBookingCounts(true)
  const agreementsState = useAgreements(true)
  const pendingReviewsQuery = usePendingReviewsCount(true)

  const metrics = useMemo(() => {
    let overdueLeads = 0
    let newLeads = 0
    let unsyncedWonLeads = 0
    let wonCount = 0
    let lostCount = 0
    const myOpenList = []

    for (const lead of pipeline.allLeads) {
      const stage = inferPipelineStageFromBooking(lead)
      if (stage === 'won') {
        wonCount++
        if (!lead.camelo) unsyncedWonLeads++
        continue
      }
      if (stage === 'lost') {
        lostCount++
        continue
      }
      if (!isOpenPipelineStage(stage)) continue

      if (stage === 'new') newLeads++
      const sla = computeLeadSlaStatus({
        stage,
        createdAt: lead.createdAt,
        firstContactAt: lead.pipeline?.firstContactAt ?? null,
        needsSiteVisit: Boolean(lead.pipeline?.needsSiteVisit),
        nextFollowUpDate: lead.pipeline?.nextFollowUpDate ?? null,
        firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
        siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
      })
      if (sla.isOverdue) overdueLeads++

      const owner = lead.pipeline?.ownerEmail?.trim().toLowerCase() ?? ''
      if (adminEmail && owner === adminEmail) {
        myOpenList.push(lead)
      }
    }

    const myTopLeads = sortLeadsByPriority(myOpenList, {
      firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
      siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
    }).slice(0, 5)

    const closedTotal = wonCount + lostCount
    const conversionRate = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : 0

    const currentMonthPrefix = todayInZone().slice(0, 7)
    const signedThisMonth = agreementsState.agreements.filter((a) => {
      if (a.status !== 'signed' && a.status !== 'active') return false
      const signedMs = toMillis(a.signedAt)
      if (signedMs === null) return false
      const torontoYm = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        timeZone: 'America/Toronto',
      }).format(new Date(signedMs))
      return torontoYm === currentMonthPrefix
    }).length

    return {
      overdueLeads,
      newLeads,
      unsyncedWonLeads,
      leadsBadge: overdueLeads + newLeads + unsyncedWonLeads,
      openPipeline: pipeline.counts.allOpen,
      conversionRate,
      signedThisMonth,
      myTopLeads,
    }
  }, [pipeline.allLeads, pipeline.counts.allOpen, policy, adminEmail, agreementsState.agreements])

  useEffect(() => {
    if (!pipeline.loading) {
      queryClient.setQueryData(LEADS_BADGE_QUERY_KEY, metrics.leadsBadge)
    }
  }, [pipeline.loading, metrics.leadsBadge, queryClient])

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <NeedsAttentionCard
          loading={pipeline.loading && bookingCountsQuery.isLoading}
          counts={{
            overdueLeads: metrics.overdueLeads,
            newLeads: metrics.newLeads,
            unsyncedWonLeads: metrics.unsyncedWonLeads,
            awaitingAgreements: agreementsState.awaitingSignatureCount,
            pendingBookings: bookingCountsQuery.data?.pendingCount ?? 0,
            pendingReviews: pendingReviewsQuery.data ?? 0,
          }}
        />

        <MyLeadsCard leads={metrics.myTopLeads} policy={policy} loading={pipeline.loading} />
      </div>

      <div className="space-y-6 lg:col-span-5">
        <section aria-labelledby="home-kpis-heading" className="space-y-4 rounded border border-sand bg-white p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <h2 id="home-kpis-heading" className="font-sub text-xl text-charcoal">
              {t('admin.home.kpis.title')}
            </h2>
            <Link
              to="/reports"
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded px-3 font-body text-base font-medium text-slate-brand transition-colors hover:bg-slate-pale hover:text-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <span>{t('admin.home.kpis.viewReports')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <Link
              to="/bookings"
              className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <span className="font-body text-base text-text-muted">{t('admin.home.kpis.totalBookings')}</span>
              <span className="font-display text-3xl font-bold text-charcoal">
                {bookingCountsQuery.data?.totalCount ?? '—'}
              </span>
            </Link>

            <Link
              to="/leads"
              className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <span className="font-body text-base text-text-muted">{t('admin.home.kpis.openPipeline')}</span>
              <span className="font-display text-3xl font-bold text-slate-brand">{metrics.openPipeline}</span>
              <span className="font-body text-base text-text-muted">
                {t('admin.home.kpis.conversionRate', { rate: metrics.conversionRate })}
              </span>
            </Link>

            <Link
              to="/agreements"
              className="flex min-h-[48px] flex-col gap-1 rounded border border-sand bg-warm-white p-3.5 transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <span className="font-body text-base text-text-muted">{t('admin.home.kpis.signedThisMonth')}</span>
              <span className="font-display text-3xl font-bold text-charcoal">{metrics.signedThisMonth}</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}

export default function TodayCrmSection({
  editor,
  onOpenPalette,
  onNewBooking,
  onNewAgreement,
  onRegisterStaff,
}: TodayCrmSectionProps) {
  const { t } = useTranslation()
  const liveFirebase = isFirebaseConfigured && !editor.token.startsWith('dev:')

  return (
    <section aria-label={t('ops.today.crmSectionLabel')} className="mt-8 space-y-6 border-t border-sand pt-6 print:hidden">
      {/* Quick Actions strip — accessible on desktop and phone */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-charcoal">{t('ops.today.crmSectionTitle')}</h2>
          <p className="font-body text-base text-text-muted">{t('ops.today.crmSectionSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onNewBooking}
            className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <CalendarPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.newBooking')}</span>
          </button>

          <button
            type="button"
            onClick={onNewAgreement}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <FileSignature className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.newAgreement')}</span>
          </button>

          <button
            type="button"
            onClick={onRegisterStaff}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <UserPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.registerStaff')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenPalette}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-slate-dark transition-colors hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('ops.palette.quickJump')}</span>
            <kbd className="hidden rounded border border-sand bg-white px-1.5 py-0.5 font-body text-xs text-text-muted sm:inline">
              ⌘K
            </kbd>
          </button>
        </div>
      </div>

      {liveFirebase && <LiveCrmWorkbench editor={editor} />}
    </section>
  )
}
