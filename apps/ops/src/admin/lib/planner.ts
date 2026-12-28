import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import {
  resolveEffectiveWriteThroughMode,
  type AllowedDatabaseId,
  type BlockedWindowLike,
  type CascadeAffectedVisit,
  type CascadeBlockedVisit,
  type NativeVisitRecord,
  type NativeVisitStatus,
  type SchedulerStaffProfile,
  type SeriesCadence,
  type SeriesEditScope,
  type ShiftCascadeStatus,
  type ShiftCascadeTrigger,
  type TimeOffRequestRecord,
  type VisitCameloSyncState,
  type VisitCameloSyncStatus,
  type WeeklyAvailabilityDay,
  type WriteThroughMode,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions } from './firebase'
import { fetchNativeClients, fetchNativeSites } from './masterRecords'

export interface PlannerVisitView extends NativeVisitRecord {
  cameloSync: VisitCameloSyncState | null
  handoffRequestedBy: string | null
  handoffReason: string | null
}

export interface PlannerSiteOption {
  siteId: string
  clientId: string
  clientName: string
  siteName: string
  address: string | null
}

export interface PlannerShiftCascadeView {
  id: string
  dateYmd: string
  sourceVisitId: string
  sourceSiteName: string
  trigger: ShiftCascadeTrigger
  status: ShiftCascadeStatus
  projectedSourceEndTime: string
  affectedVisits: CascadeAffectedVisit[]
  blockedVisits: CascadeBlockedVisit[]
  undoExpiresAtMs: number | null
}

export interface PlannerDataset {
  visits: PlannerVisitView[]
  cascades: PlannerShiftCascadeView[]
  staff: SchedulerStaffProfile[]
  sites: PlannerSiteOption[]
  approvedTimeOffByUid: Record<
    string,
    Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]
  >
  writeThroughMode: WriteThroughMode
  effectiveWriteThroughMode: WriteThroughMode
  forcedDryRun: boolean
}

export async function fetchPlannerDataset(): Promise<PlannerDataset> {
  const db = getOpsDb()
  const [visitsSnap, staffSnap, timeOffSnap, clients, sites, wtSnap, cascadesSnap] = await Promise.all([
    getDocs(collection(db, 'visits')),
    getDocs(collection(db, 'staff')),
    getDocs(query(collection(db, 'timeOffRequests'), where('status', '==', 'approved'))),
    fetchNativeClients(),
    fetchNativeSites(),
    getDoc(doc(db, 'scheduleSettings', 'writeThrough')).catch(() => null),
    getDocs(
      query(
        collection(db, 'shiftCascades'),
        where('status', 'in', ['pending_undo', 'proposed', 'escalated']),
      ),
    ).catch(() => null),
  ])

  const rawMode = wtSnap && wtSnap.exists() ? (wtSnap.data() as Record<string, unknown>).mode : 'off'
  const writeThroughMode: WriteThroughMode =
    rawMode === 'dry_run' || rawMode === 'live' ? rawMode : 'off'
  const resolvedWt = resolveEffectiveWriteThroughMode(writeThroughMode, getOpsDatabaseId())

  const visits: PlannerVisitView[] = visitsSnap.docs
    .map((d) => {
      const v = d.data() as Record<string, unknown>
      const status: NativeVisitStatus =
        v.status === 'published' || v.status === 'cancelled' ? v.status : 'draft'
      const rawSync = v.cameloSync as Record<string, unknown> | undefined
      const syncStatus = rawSync?.status
      const cameloSync: VisitCameloSyncState | null =
        syncStatus === 'not_synced' ||
        syncStatus === 'dry_run' ||
        syncStatus === 'synced' ||
        syncStatus === 'failed'
          ? {
              status: syncStatus,
              cameloShiftIds: Array.isArray(rawSync?.cameloShiftIds)
                ? (rawSync.cameloShiftIds as string[])
                : [],
              lastAttemptAtMs:
                typeof rawSync?.lastAttemptAtMs === 'number' ? rawSync.lastAttemptAtMs : null,
              lastError: typeof rawSync?.lastError === 'string' ? rawSync.lastError : null,
            }
          : null

      return {
        id: d.id,
        clientId: typeof v.clientId === 'string' ? v.clientId : '',
        siteId: typeof v.siteId === 'string' ? v.siteId : '',
        clientName: typeof v.clientName === 'string' ? v.clientName : '',
        siteName: typeof v.siteName === 'string' ? v.siteName : '',
        address: typeof v.address === 'string' ? v.address : null,
        dateYmd: typeof v.dateYmd === 'string' ? v.dateYmd : '',
        startTime: typeof v.startTime === 'string' ? v.startTime : '09:00',
        endTime: typeof v.endTime === 'string' ? v.endTime : '11:00',
        durationMinutes: typeof v.durationMinutes === 'number' ? v.durationMinutes : 120,
        status,
        assignedUids: Array.isArray(v.assignedUids) ? (v.assignedUids as string[]) : [],
        seriesId: typeof v.seriesId === 'string' ? v.seriesId : null,
        notes: typeof v.notes === 'string' ? v.notes : null,
        overrideReason: typeof v.overrideReason === 'string' ? v.overrideReason : null,
        rev: typeof v.rev === 'number' ? v.rev : 1,
        noAutoShift: v.noAutoShift === true,
        latestEndTime: typeof v.latestEndTime === 'string' ? v.latestEndTime : null,
        originalStartTime: typeof v.originalStartTime === 'string' ? v.originalStartTime : null,
        originalEndTime: typeof v.originalEndTime === 'string' ? v.originalEndTime : null,
        cumulativeShiftMinutes:
          typeof v.cumulativeShiftMinutes === 'number' ? v.cumulativeShiftMinutes : 0,
        cameloSync,
        handoffRequestedBy:
          typeof v.handoffRequestedBy === 'string' && v.handoffRequestedBy.trim()
            ? v.handoffRequestedBy.trim()
            : null,
        handoffReason:
          typeof v.handoffReason === 'string' && v.handoffReason.trim()
            ? v.handoffReason.trim()
            : null,
      }
    })
    .filter((v) => v.status !== 'cancelled')
    .sort((a, b) => a.dateYmd.localeCompare(b.dateYmd) || a.startTime.localeCompare(b.startTime))

  const staff: SchedulerStaffProfile[] = []
  for (const d of staffSnap.docs) {
    const s = d.data() as Record<string, unknown>
    if (s.isActive === false || s.status === 'inactive') continue
    const role = typeof s.role === 'string' ? s.role : 'cleaner'
    if (role === 'contractor') continue
    const first = typeof s.firstName === 'string' ? s.firstName.trim() : ''
    const last = typeof s.lastName === 'string' ? s.lastName.trim() : ''
    const name = `${first} ${last}`.trim() || (typeof s.email === 'string' ? s.email : d.id)
    const prefs = s.preferences as { language?: unknown } | undefined
    const constraints = s.constraints as
      | { blockedWindows?: BlockedWindowLike[]; transportMode?: string; transitBufferMinutes?: number }
      | undefined
    const financials = s.financials as
      | { monthlyEarningsLimitCents?: number | null; currentMonthEarningsCents?: number }
      | undefined

    // Strip private blockedWindows labels defensively before holding in planner state (P9 Mike)
    const safeBlocked: BlockedWindowLike[] = Array.isArray(constraints?.blockedWindows)
      ? constraints.blockedWindows.map((w) => ({
          dayOfWeek: w.dayOfWeek,
          startTime: w.startTime,
          endTime: w.endTime,
          recurring: w.recurring,
          date: w.date,
        }))
      : []

    staff.push({
      uid: d.id,
      name,
      role,
      language: prefs?.language === 'fr' ? 'fr' : 'en',
      availability: Array.isArray(s.availability) ? (s.availability as WeeklyAvailabilityDay[]) : [],
      blockedWindows: safeBlocked,
      transportMode: constraints?.transportMode,
      transitBufferMinutes: constraints?.transitBufferMinutes,
      monthlyEarningsLimitCents: financials?.monthlyEarningsLimitCents ?? null,
      currentMonthEarningsCents: financials?.currentMonthEarningsCents ?? 0,
      currentHourlyRateCents:
        typeof s.currentHourlyRateCents === 'number' ? s.currentHourlyRateCents : null,
    })
  }
  staff.sort((a, b) => a.name.localeCompare(b.name))

  const clientById = new Map(clients.map((c) => [c.id, c]))
  const siteOptions: PlannerSiteOption[] = sites
    .filter((s) => s.active)
    .map((s) => {
      const cid = s.clientId ?? s.id
      return {
        siteId: s.id,
        clientId: cid,
        clientName: (s.clientId ? clientById.get(s.clientId)?.name : null) ?? s.name,
        siteName: s.name,
        address: s.address || null,
      }
    })
    .sort((a, b) => a.siteName.localeCompare(b.siteName))

  const approvedTimeOffByUid: Record<
    string,
    Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]
  > = {}
  for (const d of timeOffSnap.docs) {
    const r = d.data() as Record<string, unknown>
    const uid = typeof r.uid === 'string' ? r.uid : ''
    if (!uid) continue
    const list = approvedTimeOffByUid[uid] ?? []
    list.push({
      startDateYmd: typeof r.startDateYmd === 'string' ? r.startDateYmd : '',
      endDateYmd: typeof r.endDateYmd === 'string' ? r.endDateYmd : '',
      status: 'approved',
    })
    approvedTimeOffByUid[uid] = list
  }

  const cascades: PlannerShiftCascadeView[] = (cascadesSnap?.docs ?? []).map((d) => {
    const c = d.data() as Record<string, unknown>
    const exp = c.undoExpiresAt as { toMillis?: () => number } | null | undefined
    const undoExpiresAtMs = typeof exp?.toMillis === 'function' ? exp.toMillis() : null
    return {
      id: d.id,
      dateYmd: typeof c.dateYmd === 'string' ? c.dateYmd : '',
      sourceVisitId: typeof c.sourceVisitId === 'string' ? c.sourceVisitId : '',
      sourceSiteName: typeof c.sourceSiteName === 'string' ? c.sourceSiteName : '',
      trigger:
        c.trigger === 'late_depart' || c.trigger === 'unconfirmed_overrun'
          ? c.trigger
          : 'cleaner_eta',
      status:
        c.status === 'pending_undo' ||
        c.status === 'proposed' ||
        c.status === 'escalated' ||
        c.status === 'applied' ||
        c.status === 'undone' ||
        c.status === 'dismissed'
          ? c.status
          : 'proposed',
      projectedSourceEndTime:
        typeof c.projectedSourceEndTime === 'string' ? c.projectedSourceEndTime : '',
      affectedVisits: Array.isArray(c.affectedVisits)
        ? (c.affectedVisits as CascadeAffectedVisit[])
        : [],
      blockedVisits: Array.isArray(c.blockedVisits)
        ? (c.blockedVisits as CascadeBlockedVisit[])
        : [],
      undoExpiresAtMs,
    }
  })

  return {
    visits,
    cascades,
    staff,
    sites: siteOptions,
    approvedTimeOffByUid,
    writeThroughMode,
    effectiveWriteThroughMode: resolvedWt.effectiveMode,
    forcedDryRun: resolvedWt.forcedDryRun,
  }
}

export interface PlannerAgreementPrefill {
  agreementId: string
  clientName: string
  address: string | null
  cadence: 'none' | SeriesCadence
  notes: string
}

export async function fetchAgreementForPlanner(
  agreementId: string,
): Promise<PlannerAgreementPrefill | null> {
  const snap = await getDoc(doc(getOpsDb(), 'agreements', agreementId))
  if (!snap.exists()) return null
  const a = snap.data() as Record<string, unknown>
  const party = (a.party ?? {}) as Record<string, unknown>
  const terms = (a.terms ?? {}) as Record<string, unknown>
  const freq = typeof terms.frequency === 'string' ? terms.frequency : ''
  const cadence: 'none' | SeriesCadence =
    freq === 'weekly'
      ? 'weekly'
      : freq === 'biweekly'
        ? 'biweekly'
        : freq === 'monthly'
          ? 'every_4_weeks'
          : 'none'
  const clientName = typeof party.name === 'string' && party.name.trim() ? party.name.trim() : 'Client'
  const address = typeof party.address === 'string' && party.address.trim() ? party.address.trim() : null
  const scopeNote = typeof terms.scopeNotes === 'string' && terms.scopeNotes.trim() ? terms.scopeNotes.trim() : ''
  const notes = scopeNote ? `Agreement ${agreementId}: ${scopeNote}` : `Activated from signed agreement ${agreementId}`
  return { agreementId, clientName, address, cadence, notes }
}

export async function setWriteThroughMode(mode: WriteThroughMode): Promise<{
  configuredMode: WriteThroughMode
  effectiveMode: WriteThroughMode
  forcedDryRun: boolean
}> {
  const fn = httpsCallable<
    { mode: WriteThroughMode; databaseId: AllowedDatabaseId },
    { configuredMode: WriteThroughMode; effectiveMode: WriteThroughMode; forcedDryRun: boolean }
  >(getOpsFunctions(), 'setWriteThroughMode')
  const res = await fn({ mode, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function pushVisitToCamelo(visitId: string): Promise<{
  visitId: string
  status: VisitCameloSyncStatus
  forcedDryRun: boolean
  cameloShiftIds: string[]
  lastError: string | null
}> {
  const fn = httpsCallable<
    { visitId: string; databaseId: AllowedDatabaseId },
    {
      visitId: string
      status: VisitCameloSyncStatus
      forcedDryRun: boolean
      cameloShiftIds: string[]
      lastError: string | null
    }
  >(getOpsFunctions(), 'pushVisitToCamelo')
  const res = await fn({ visitId, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function releaseVisitToOpenShifts(visitId: string): Promise<{
  visitId: string
  released: boolean
}> {
  const fn = httpsCallable<
    { visitId: string; databaseId: AllowedDatabaseId },
    { visitId: string; released: boolean }
  >(getOpsFunctions(), 'releaseVisitToOpenShifts')
  const res = await fn({ visitId, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function saveNativeVisit(payload: {
  visitId?: string
  clientId: string
  siteId: string
  clientName: string
  siteName: string
  address?: string | null
  dateYmd: string
  startTime: string
  endTime: string
  status: 'draft' | 'published'
  assignedUids: string[]
  seriesId?: string | null
  notes?: string | null
  overrideReason?: string | null
  noAutoShift?: boolean
  latestEndTime?: string | null
  notifyCleaners: boolean
}): Promise<{ id: string; rev: number }> {
  const fn = httpsCallable<
    typeof payload & { databaseId: AllowedDatabaseId },
    { id: string; rev: number }
  >(getOpsFunctions(), 'saveNativeVisit')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function createRecurringSeries(payload: {
  clientId: string
  siteId: string
  clientName: string
  siteName: string
  address?: string | null
  cadence: SeriesCadence
  startDateYmd: string
  endDateYmd?: string | null
  startTime: string
  endTime: string
  status: 'draft' | 'published'
  assignedUids: string[]
  notes?: string | null
  overrideReason?: string | null
  noAutoShift?: boolean
  latestEndTime?: string | null
}): Promise<{ seriesId: string; createdVisitIds: string[]; skippedDates: string[] }> {
  const fn = httpsCallable<
    typeof payload & { databaseId: AllowedDatabaseId },
    { seriesId: string; createdVisitIds: string[]; skippedDates: string[] }
  >(getOpsFunctions(), 'createRecurringSeries')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function updateRecurringSeries(payload: {
  seriesId: string
  visitId: string
  fromDateYmd: string
  scope: SeriesEditScope
  startTime: string
  endTime: string
  assignedUids: string[]
  status?: 'draft' | 'published'
  notes?: string | null
  notifyCleaners: boolean
}): Promise<{ updatedCount: number }> {
  const fn = httpsCallable<
    typeof payload & { databaseId: AllowedDatabaseId },
    { updatedCount: number }
  >(getOpsFunctions(), 'updateRecurringSeries')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function cancelNativeVisit(payload: {
  visitId: string
  reason?: string | null
  notifyCleaners: boolean
}): Promise<{ id: string; status: 'cancelled' }> {
  const fn = httpsCallable<
    typeof payload & { databaseId: AllowedDatabaseId },
    { id: string; status: 'cancelled' }
  >(getOpsFunctions(), 'cancelNativeVisit')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function approveShiftCascade(
  cascadeId: string,
): Promise<{ cascadeId: string; appliedCount: number; clientNotifiedCount: number }> {
  const fn = httpsCallable<
    { cascadeId: string; databaseId: AllowedDatabaseId },
    { cascadeId: string; appliedCount: number; clientNotifiedCount: number }
  >(getOpsFunctions(), 'approveShiftCascade')
  const res = await fn({ cascadeId, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function undoShiftCascade(
  cascadeId: string,
): Promise<{ cascadeId: string; revertedCount: number; clientSmsCancelled: boolean }> {
  const fn = httpsCallable<
    { cascadeId: string; databaseId: AllowedDatabaseId },
    { cascadeId: string; revertedCount: number; clientSmsCancelled: boolean }
  >(getOpsFunctions(), 'undoShiftCascade')
  const res = await fn({ cascadeId, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function dismissShiftCascade(
  cascadeId: string,
): Promise<{ cascadeId: string; status: 'dismissed' }> {
  const fn = httpsCallable<
    { cascadeId: string; databaseId: AllowedDatabaseId },
    { cascadeId: string; status: 'dismissed' }
  >(getOpsFunctions(), 'dismissShiftCascade')
  const res = await fn({ cascadeId, databaseId: getOpsDatabaseId() })
  return res.data
}
