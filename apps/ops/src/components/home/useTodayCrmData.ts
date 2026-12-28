// Shared live Sales & CRM data hook for the unified /today Business Home (P3-E45).
// Splits open leads into two non-overlapping buckets:
// - incomingQuotes: stage === 'new' (uncontacted quote requests)
// - myActiveFollowUps: stage in ('contacted' | 'site_visit' | 'quoted') owned by signed-in user
// Makes ZERO Firestore calls when `enabled === false` (dev pretend-Camelo / ops-e2e).
import {
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  isOpenPipelineStage,
  sortLeadsByPriority,
  toMillis,
  todayInZone,
  type Booking,
  type PolicySettingsValues,
} from '@freshnest/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { collection, getCountFromServer, query, Timestamp, where } from 'firebase/firestore'
import { useEffect, useMemo } from 'react'
import { LEADS_BADGE_QUERY_KEY, usePendingReviewsCount } from '../../admin/components/hooks/useAdminNavBadges'
import { useAgreements } from '../../admin/components/hooks/useAgreements'
import { useBookingCounts } from '../../admin/components/hooks/useBookingCounts'
import { usePipeline } from '../../admin/components/hooks/usePipeline'
import { usePolicySettings } from '../../admin/components/hooks/usePolicySettings'
import { getOpsDb, isFirebaseConfigured } from '../../lib/firebase'

export interface TodayCrmData {
  live: boolean
  loading: boolean
  policy: PolicySettingsValues
  overdueLeads: number
  newLeads: number
  unsyncedWonLeads: number
  awaitingAgreements: number
  pendingBookings: number
  pendingReviews: number
  pendingTimeOff?: number
  failedNotifications24h?: number
  failedCameloSyncs?: number
  pendingShiftCascades?: number
  totalBookings: number | null
  openPipeline: number
  conversionRate: number
  signedThisMonth: number
  salesAttentionCount: number
  incomingQuotes: Booking[]
  myActiveFollowUps: Booking[]
}

export function useTodayCrmData(token: string, email: string): TodayCrmData {
  const live = isFirebaseConfigured && !token.startsWith('dev:')
  const adminEmail = email.trim().toLowerCase()
  const queryClient = useQueryClient()

  const { policy } = usePolicySettings(live)
  const pipeline = usePipeline(live, adminEmail, policy)
  const bookingCountsQuery = useBookingCounts(live)
  const agreementsState = useAgreements(live)
  const pendingReviewsQuery = usePendingReviewsCount(live)
  const teamAlertsQuery = useQuery({
    queryKey: ['today-team-alerts'],
    enabled: live,
    staleTime: 60_000,
    queryFn: async () => {
      const db = getOpsDb()
      const since = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000)
      const [pendingToSnap, failedNotifSnap, failedSyncSnap, cascadeSnap] = await Promise.all([
        getCountFromServer(query(collection(db, 'timeOffRequests'), where('status', '==', 'pending'))),
        getCountFromServer(
          query(
            collection(db, 'notificationDeliveries'),
            where('status', '==', 'failed'),
            where('createdAt', '>=', since),
          ),
        ),
        getCountFromServer(
          query(collection(db, 'visits'), where('cameloSync.status', '==', 'failed')),
        ),
        getCountFromServer(
          query(
            collection(db, 'shiftCascades'),
            where('status', 'in', ['pending_undo', 'proposed', 'escalated']),
          ),
        ).catch(() => null),
      ])
      return {
        pendingTimeOff: pendingToSnap.data().count,
        failedNotifications24h: failedNotifSnap.data().count,
        failedCameloSyncs: failedSyncSnap.data().count,
        pendingShiftCascades: cascadeSnap ? cascadeSnap.data().count : 0,
      }
    },
  })

  const computed = useMemo(() => {
    if (!live) {
      return {
        overdueLeads: 0,
        newLeads: 0,
        unsyncedWonLeads: 0,
        leadsBadge: 0,
        openPipeline: 0,
        conversionRate: 0,
        signedThisMonth: 0,
        incomingQuotes: [] as Booking[],
        myActiveFollowUps: [] as Booking[],
      }
    }

    let overdueLeads = 0
    let newLeads = 0
    let unsyncedWonLeads = 0
    let wonCount = 0
    let lostCount = 0
    const incomingList: Booking[] = []
    const followUpList: Booking[] = []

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

      if (stage === 'new') {
        newLeads++
        incomingList.push(lead)
      } else {
        const owner = lead.pipeline?.ownerEmail?.trim().toLowerCase() ?? ''
        if (adminEmail && owner === adminEmail) {
          followUpList.push(lead)
        }
      }
    }

    const slaOpts = {
      firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
      siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
    }

    const incomingQuotes = sortLeadsByPriority(incomingList, slaOpts).slice(0, 5)
    const myActiveFollowUps = sortLeadsByPriority(followUpList, slaOpts).slice(0, 5)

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
      incomingQuotes,
      myActiveFollowUps,
    }
  }, [live, pipeline.allLeads, pipeline.counts.allOpen, policy, adminEmail, agreementsState.agreements])

  useEffect(() => {
    if (live && !pipeline.loading) {
      queryClient.setQueryData(LEADS_BADGE_QUERY_KEY, computed.leadsBadge)
    }
  }, [live, pipeline.loading, computed.leadsBadge, queryClient])

  const pendingBookings = live ? (bookingCountsQuery.data?.pendingCount ?? 0) : 0
  const awaitingAgreements = live ? agreementsState.awaitingSignatureCount : 0
  const pendingReviews = live ? (pendingReviewsQuery.data ?? 0) : 0
  const pendingTimeOff = live ? (teamAlertsQuery.data?.pendingTimeOff ?? 0) : 0
  const failedNotifications24h = live ? (teamAlertsQuery.data?.failedNotifications24h ?? 0) : 0
  const failedCameloSyncs = live ? (teamAlertsQuery.data?.failedCameloSyncs ?? 0) : 0
  const pendingShiftCascades = live ? (teamAlertsQuery.data?.pendingShiftCascades ?? 0) : 0

  const salesAttentionCount =
    (computed.overdueLeads > 0 ? 1 : 0) +
    (computed.newLeads > 0 ? 1 : 0) +
    (computed.unsyncedWonLeads > 0 ? 1 : 0) +
    (pendingBookings > 0 ? 1 : 0) +
    (awaitingAgreements > 0 ? 1 : 0) +
    (pendingReviews > 0 ? 1 : 0) +
    (pendingTimeOff > 0 ? 1 : 0) +
    (failedNotifications24h > 0 ? 1 : 0) +
    (failedCameloSyncs > 0 ? 1 : 0) +
    (pendingShiftCascades > 0 ? 1 : 0)

  return {
    live,
    loading: live && pipeline.loading && bookingCountsQuery.isLoading,
    policy,
    overdueLeads: computed.overdueLeads,
    newLeads: computed.newLeads,
    unsyncedWonLeads: computed.unsyncedWonLeads,
    awaitingAgreements,
    pendingBookings,
    pendingReviews,
    pendingTimeOff,
    failedNotifications24h,
    failedCameloSyncs,
    pendingShiftCascades,
    totalBookings: live ? (bookingCountsQuery.data?.totalCount ?? null) : null,
    openPipeline: computed.openPipeline,
    conversionRate: computed.conversionRate,
    signedThisMonth: computed.signedThisMonth,
    salesAttentionCount,
    incomingQuotes: computed.incomingQuotes,
    myActiveFollowUps: computed.myActiveFollowUps,
  }
}
