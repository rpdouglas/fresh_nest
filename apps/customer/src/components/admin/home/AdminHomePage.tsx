import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CalendarPlus, FileSignature, UserPlus } from 'lucide-react'
import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  isOpenPipelineStage,
  sortLeadsByPriority,
  todayInZone,
  toMillis,
} from '@freshnest/shared'
import { useAdminAuthContext, useAdminShellActions } from '../layout/AdminAuthContext'
import { usePolicySettings } from '../hooks/usePolicySettings'
import { usePipeline } from '../hooks/usePipeline'
import { useBookingCounts } from '../hooks/useBookingCounts'
import { useAgreements } from '../hooks/useAgreements'
import { LEADS_BADGE_QUERY_KEY, usePendingReviewsCount } from '../hooks/useAdminNavBadges'
import { NeedsAttentionCard } from './NeedsAttentionCard'
import { MyLeadsCard } from './MyLeadsCard'
import { OpsHubBridgeCard } from './OpsHubBridgeCard'

/**
 * P3-E43 (Slice 2): Live-first Admin Home ("Today") workbench.
 * 100% backed by live Phase 1–2 production workflows (Leads/Pipeline, Won→Camelo queue,
 * E-Agreements, exact Pending Bookings count, Pending Reviews, and Ops Hub bridge).
 */
export function AdminHomePage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { user, isAuthorized } = useAdminAuthContext()
  const { openNewBooking, openNewAgreement, openRegisterStaff } = useAdminShellActions()

  const adminEmail = user?.email?.trim().toLowerCase() ?? ''
  const { policy } = usePolicySettings(isAuthorized)
  const pipeline = usePipeline(isAuthorized, adminEmail, policy)
  const bookingCountsQuery = useBookingCounts(isAuthorized)
  const agreementsState = useAgreements(isAuthorized)
  const pendingReviewsQuery = usePendingReviewsCount(isAuthorized)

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

  // Publish live leads attention badge into TanStack Query cache so sidebar/bottom nav stay synced
  useEffect(() => {
    if (!pipeline.loading) {
      queryClient.setQueryData(LEADS_BADGE_QUERY_KEY, metrics.leadsBadge)
    }
  }, [pipeline.loading, metrics.leadsBadge, queryClient])

  const displayName = user?.displayName || user?.email || t('admin.dashboard.fallbackName')

  return (
    <div className="space-y-6">
      {/* Compact Welcome + Quick Actions Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="font-sub text-xl text-charcoal">
            {t('admin.home.greeting', { name: displayName })}
          </p>
          <p className="font-body text-base text-text-muted mt-0.5">
            {t('admin.home.subtitle')}
          </p>
        </div>

        <div
          aria-label={t('admin.home.quickActions.label')}
          className="flex flex-wrap items-center gap-2.5"
        >
          <button
            type="button"
            onClick={openNewBooking}
            className="min-h-[48px] px-4 py-2 rounded bg-slate-brand hover:bg-slate-dark text-white font-body text-base font-medium inline-flex items-center gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <CalendarPlus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.newBooking')}</span>
          </button>

          <button
            type="button"
            onClick={openNewAgreement}
            className="min-h-[48px] px-4 py-2 rounded border border-slate-brand bg-white hover:bg-slate-pale text-slate-dark font-body text-base font-medium inline-flex items-center gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <FileSignature className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.newAgreement')}</span>
          </button>

          <button
            type="button"
            onClick={openRegisterStaff}
            className="min-h-[48px] px-4 py-2 rounded border border-sand bg-white hover:bg-cream text-charcoal font-body text-base font-medium inline-flex items-center gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <UserPlus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t('admin.home.quickActions.registerStaff')}</span>
          </button>
        </div>
      </div>

      {/* Main 2-column Triage Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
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

          <MyLeadsCard
            leads={metrics.myTopLeads}
            policy={policy}
            loading={pipeline.loading}
          />
        </div>

        <div className="lg:col-span-5 space-y-6">
          <OpsHubBridgeCard />

          {/* This Month KPI Strip */}
          <section
            aria-labelledby="home-kpis-heading"
            className="bg-white border border-sand rounded shadow-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="home-kpis-heading" className="font-sub text-xl text-charcoal">
                {t('admin.home.kpis.title')}
              </h2>
              <Link
                to="/admin/reports"
                className="min-h-[48px] px-3 rounded inline-flex items-center gap-1.5 font-body text-base font-medium text-slate-brand hover:bg-slate-pale hover:text-slate-dark transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <span>{t('admin.home.kpis.viewReports')}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-3">
              <Link
                to="/admin/bookings"
                className="min-h-[48px] p-3.5 rounded border border-sand bg-warm-white hover:bg-cream transition-colors flex flex-col gap-1 focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <span className="font-body text-base text-text-muted">
                  {t('admin.home.kpis.totalBookings')}
                </span>
                <span className="font-display text-3xl font-bold text-charcoal">
                  {bookingCountsQuery.data?.totalCount ?? '—'}
                </span>
              </Link>

              <Link
                to="/admin/leads"
                className="min-h-[48px] p-3.5 rounded border border-sand bg-warm-white hover:bg-cream transition-colors flex flex-col gap-1 focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <span className="font-body text-base text-text-muted">
                  {t('admin.home.kpis.openPipeline')}
                </span>
                <span className="font-display text-3xl font-bold text-slate-brand">
                  {metrics.openPipeline}
                </span>
                <span className="font-body text-base text-text-muted">
                  {t('admin.home.kpis.conversionRate', { rate: metrics.conversionRate })}
                </span>
              </Link>

              <Link
                to="/admin/agreements"
                className="min-h-[48px] p-3.5 rounded border border-sand bg-warm-white hover:bg-cream transition-colors flex flex-col gap-1 focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <span className="font-body text-base text-text-muted">
                  {t('admin.home.kpis.signedThisMonth')}
                </span>
                <span className="font-display text-3xl font-bold text-charcoal">
                  {metrics.signedThisMonth}
                </span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export default AdminHomePage
