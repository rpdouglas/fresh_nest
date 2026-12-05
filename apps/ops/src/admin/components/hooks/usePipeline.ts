import { useEffect, useMemo, useState } from 'react'
import { limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import {
  bookingsCollection,
  computeLeadSlaStatus,
  inferPipelineStageFromBooking,
  isOpenPipelineStage,
  isRecurringRenewalBooking,
  sortLeadsByPriority,
  type Booking,
  type PipelineStage,
  type PolicySettingsValues,
} from '@freshnest/shared'
import { getOpsDb, isFirebaseConfigured } from '../../lib/firebase'

export type PipelineOwnerFilter = 'my' | 'unassigned' | 'all'
export type PipelineQuickFilter = 'none' | 'overdue' | 'unsynced'

export interface UsePipelineInitialFilters {
  ownerFilter?: PipelineOwnerFilter
  stageFilter?: PipelineStage | 'open' | 'all'
  quickFilter?: PipelineQuickFilter
}

export function usePipeline(
  isAuthorized: boolean,
  currentEmail: string,
  policy: PolicySettingsValues,
  initial?: UsePipelineInitialFilters,
) {
  const [rawBookings, setRawBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [ownerFilter, setOwnerFilter] = useState<PipelineOwnerFilter>(initial?.ownerFilter ?? 'my')
  const [stageFilter, setStageFilter] = useState<PipelineStage | 'open' | 'all'>(initial?.stageFilter ?? 'open')
  const [quickFilter, setQuickFilter] = useState<PipelineQuickFilter>(initial?.quickFilter ?? 'none')
  const [airbnbOnly, setAirbnbOnly] = useState(false)
  const [siteVisitOnly, setSiteVisitOnly] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!isAuthorized || !isFirebaseConfigured) return
    const q = query(bookingsCollection(getOpsDb()), orderBy('createdAt', 'desc'), limit(300))
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data())
          .filter((b) => !isRecurringRenewalBooking(b))
        setRawBookings(docs)
        setError(null)
        setLoading(false)
      },
      (err) => {
        console.error('Failed to subscribe to pipeline bookings:', err)
        setError(err.message)
        setLoading(false)
      },
    )
    return () => unsub()
  }, [isAuthorized])

  const me = currentEmail.trim().toLowerCase()

  const counts = useMemo(() => {
    let myOpen = 0
    let unassignedOpen = 0
    let allOpen = 0
    for (const b of rawBookings) {
      const stage = inferPipelineStageFromBooking(b)
      if (!isOpenPipelineStage(stage)) continue
      allOpen++
      const owner = b.pipeline?.ownerEmail?.trim().toLowerCase() || null
      if (!owner) unassignedOpen++
      else if (owner === me) myOpen++
    }
    return { myOpen, unassignedOpen, allOpen }
  }, [rawBookings, me])

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase()
    const matches = rawBookings.filter((b) => {
      const stage = inferPipelineStageFromBooking(b)
      const owner = b.pipeline?.ownerEmail?.trim().toLowerCase() || null

      if (ownerFilter === 'my' && owner !== me) return false
      if (ownerFilter === 'unassigned' && owner !== null) return false

      if (quickFilter === 'unsynced') {
        if (stage !== 'won' || Boolean(b.camelo)) return false
      } else if (quickFilter === 'overdue') {
        if (!isOpenPipelineStage(stage)) return false
        const sla = computeLeadSlaStatus({
          stage,
          createdAt: b.createdAt,
          firstContactAt: b.pipeline?.firstContactAt ?? null,
          needsSiteVisit: Boolean(b.pipeline?.needsSiteVisit),
          nextFollowUpDate: b.pipeline?.nextFollowUpDate ?? null,
          firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
          siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
        })
        if (!sla.isOverdue) return false
      } else {
        if (stageFilter === 'open' && !isOpenPipelineStage(stage)) return false
        if (stageFilter !== 'open' && stageFilter !== 'all' && stage !== stageFilter) return false
      }

      if (airbnbOnly && !b.isAirbnb && b.serviceType !== 'airbnb') return false
      if (siteVisitOnly && !b.pipeline?.needsSiteVisit) return false

      if (q) {
        const hay = `${b.firstName} ${b.lastName} ${b.email} ${b.phone} ${b.address}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return sortLeadsByPriority(matches, {
      firstContactTargetMinutes: policy.leadFirstContactTargetMinutes,
      siteVisitTargetMinutes: policy.leadSiteVisitFirstContactTargetMinutes,
    })
  }, [rawBookings, ownerFilter, stageFilter, quickFilter, airbnbOnly, siteVisitOnly, search, me, policy])

  return {
    leads: filteredLeads,
    allLeads: rawBookings,
    counts,
    loading,
    error,
    ownerFilter,
    setOwnerFilter,
    stageFilter,
    setStageFilter,
    quickFilter,
    setQuickFilter,
    airbnbOnly,
    setAirbnbOnly,
    siteVisitOnly,
    setSiteVisitOnly,
    search,
    setSearch,
  }
}
