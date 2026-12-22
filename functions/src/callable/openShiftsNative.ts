/**
 * P3-E61 (Wave B2b): Native Open Shifts & Shift Hand-Off Callables (`openShiftsNative.ts`).
 *
 * Exports:
 * - `listNativeOpenShifts` (Cleaners/Staff/Office — returns ONLY shifts with zero hard blocks AND zero warnings
 *   from `validateAssignment()`, so P9 Mike's blocked windows are hidden, never greyed, and P7 Carla / P13 Marcus
 *   ODSP/OSAP caps are protected from self-claim)
 * - `claimNativeOpenShift` (Transactional self-claim verifying open status + strict `validateAssignment()`)
 * - `requestShiftHandoff` (Assigned cleaner requests a hand-off on a published native visit)
 * - `releaseVisitToOpenShifts` (Owner/Manager clears `assignedUids` to release a visit to Open Shifts)
 */
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { serverStamp } from '../lib/audit'
import { requireOffice } from '../lib/roles'
import { normalizeDatabaseId } from '../shared/agreements'
import type { TimeOffRequestRecord, WeeklyAvailabilityDay } from '../shared/availability'
import {
  validateAssignment,
  type NativeVisitRecord,
  type SchedulerStaffProfile,
} from '../shared/scheduler'
import type { BlockedWindowLike } from '../shared/scheduling'
import { extractOpenShiftArea, type NativeOpenShiftCard } from '../shared/writeThrough'

const CLEANER_ROLES = new Set(['staff', 'supervisor', 'owner', 'manager'])

const ListOpenShiftsInput = z.object({
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const ClaimOpenShiftInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const RequestHandoffInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(500).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const ReleaseToOpenShiftsInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

function todayTorontoYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function assertCleanerAccess(auth: { uid: string; token: Record<string, unknown> } | undefined): {
  uid: string
  email: string
} {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to access Open Shifts.')
  }
  const role = typeof auth.token.role === 'string' ? auth.token.role : ''
  if (!CLEANER_ROLES.has(role)) {
    throw new HttpsError('permission-denied', 'Your account does not have Open Shifts access.')
  }
  const email =
    typeof auth.token.email === 'string' && auth.token.email.trim()
      ? auth.token.email.trim().toLowerCase()
      : auth.uid
  return { uid: auth.uid, email }
}

function mapStaffProfile(uid: string, s: Record<string, unknown> | undefined): SchedulerStaffProfile {
  const first = typeof s?.firstName === 'string' ? s.firstName.trim() : ''
  const last = typeof s?.lastName === 'string' ? s.lastName.trim() : ''
  const name = `${first} ${last}`.trim() || (typeof s?.email === 'string' ? s.email : uid)
  const prefs = s?.preferences as { language?: unknown } | undefined
  const constraints = s?.constraints as
    | { blockedWindows?: BlockedWindowLike[]; transportMode?: string; transitBufferMinutes?: number }
    | undefined
  const financials = s?.financials as
    | { monthlyEarningsLimitCents?: number | null; currentMonthEarningsCents?: number }
    | undefined

  return {
    uid,
    name,
    role: typeof s?.role === 'string' ? s.role : 'cleaner',
    language: prefs?.language === 'fr' ? 'fr' : 'en',
    availability: Array.isArray(s?.availability) ? (s.availability as WeeklyAvailabilityDay[]) : [],
    blockedWindows: Array.isArray(constraints?.blockedWindows) ? constraints.blockedWindows : [],
    transportMode: constraints?.transportMode,
    transitBufferMinutes: constraints?.transitBufferMinutes,
    monthlyEarningsLimitCents: financials?.monthlyEarningsLimitCents ?? null,
    currentMonthEarningsCents: financials?.currentMonthEarningsCents ?? 0,
    currentHourlyRateCents:
      typeof s?.currentHourlyRateCents === 'number' ? s.currentHourlyRateCents : null,
  }
}

function mapVisitDoc(id: string, v: Record<string, unknown>): NativeVisitRecord & { releasedFromHandoff: boolean } {
  return {
    id,
    clientId: typeof v.clientId === 'string' ? v.clientId : '',
    siteId: typeof v.siteId === 'string' ? v.siteId : '',
    clientName: typeof v.clientName === 'string' ? v.clientName : '',
    siteName: typeof v.siteName === 'string' ? v.siteName : 'Site',
    address: typeof v.address === 'string' ? v.address : null,
    dateYmd: typeof v.dateYmd === 'string' ? v.dateYmd : '',
    startTime: typeof v.startTime === 'string' ? v.startTime : '09:00',
    endTime: typeof v.endTime === 'string' ? v.endTime : '11:00',
    durationMinutes: typeof v.durationMinutes === 'number' ? v.durationMinutes : 120,
    status: v.status === 'published' || v.status === 'cancelled' ? v.status : 'draft',
    assignedUids: Array.isArray(v.assignedUids) ? (v.assignedUids as string[]) : [],
    seriesId: typeof v.seriesId === 'string' ? v.seriesId : null,
    notes: typeof v.notes === 'string' ? v.notes : null,
    overrideReason: typeof v.overrideReason === 'string' ? v.overrideReason : null,
    rev: typeof v.rev === 'number' ? v.rev : 1,
    releasedFromHandoff: v.releasedFromHandoff === true,
  }
}

export interface OpenShiftsDeps {
  db: Firestore
  now?: Date
}

export async function handleListNativeOpenShifts(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  deps: OpenShiftsDeps,
): Promise<{ shifts: NativeOpenShiftCard[] }> {
  const { uid } = assertCleanerAccess(auth)
  const parsed = ListOpenShiftsInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid Open Shifts request.')
  }

  const todayYmd = todayTorontoYmd(deps.now)

  const [staffSnap, visitsSnap, timeOffSnap] = await Promise.all([
    deps.db.collection('staff').doc(uid).get(),
    deps.db.collection('visits').get(),
    deps.db.collection('timeOffRequests').where('status', '==', 'approved').get(),
  ])

  const staffProfile = mapStaffProfile(
    uid,
    staffSnap.exists ? (staffSnap.data() as Record<string, unknown>) : undefined,
  )

  const allVisits = visitsSnap.docs.map((d) => mapVisitDoc(d.id, d.data() as Record<string, unknown>))
  const approvedTimeOff: Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[] = []
  for (const d of timeOffSnap.docs) {
    const r = d.data() as Record<string, unknown>
    if (r.uid !== uid) continue
    approvedTimeOff.push({
      startDateYmd: typeof r.startDateYmd === 'string' ? r.startDateYmd : '',
      endDateYmd: typeof r.endDateYmd === 'string' ? r.endDateYmd : '',
      status: 'approved',
    })
  }

  const eligible: NativeOpenShiftCard[] = []
  for (const v of allVisits) {
    if (v.status !== 'published') continue
    if (v.assignedUids.length > 0) continue
    if (v.dateYmd < todayYmd) continue

    const validation = validateAssignment({
      candidate: {
        visitId: v.id,
        dateYmd: v.dateYmd,
        startTime: v.startTime,
        endTime: v.endTime,
        address: v.address,
      },
      staff: staffProfile,
      existingVisits: allVisits,
      approvedTimeOff,
    })

    // Strict self-claim gate: zero hard blocks AND zero warnings (hides Mike's blocked windows & Carla/Marcus caps)
    if (validation.hardBlocks.length > 0 || validation.warnings.length > 0) continue

    eligible.push({
      visitId: v.id,
      dateYmd: v.dateYmd,
      startTime: v.startTime,
      endTime: v.endTime,
      durationMinutes: v.durationMinutes,
      siteName: v.siteName,
      area: extractOpenShiftArea(v.address),
      generalNotes: v.notes,
      isHandoff: v.releasedFromHandoff,
    })
  }

  eligible.sort((a, b) =>
    a.dateYmd !== b.dateYmd ? a.dateYmd.localeCompare(b.dateYmd) : a.startTime.localeCompare(b.startTime),
  )

  return { shifts: eligible }
}

export async function handleClaimNativeOpenShift(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  deps: OpenShiftsDeps,
): Promise<{ visitId: string; claimedBy: string }> {
  const { uid, email } = assertCleanerAccess(auth)
  const parsed = ClaimOpenShiftInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid visitId is required.')
  }

  const { visitId } = parsed.data
  const todayYmd = todayTorontoYmd(deps.now)

  const [staffSnap, visitsSnap, timeOffSnap] = await Promise.all([
    deps.db.collection('staff').doc(uid).get(),
    deps.db.collection('visits').get(),
    deps.db.collection('timeOffRequests').where('status', '==', 'approved').get(),
  ])

  const staffProfile = mapStaffProfile(
    uid,
    staffSnap.exists ? (staffSnap.data() as Record<string, unknown>) : undefined,
  )
  const allVisits = visitsSnap.docs.map((d) => mapVisitDoc(d.id, d.data() as Record<string, unknown>))
  const approvedTimeOff: Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[] = []
  for (const d of timeOffSnap.docs) {
    const r = d.data() as Record<string, unknown>
    if (r.uid !== uid) continue
    approvedTimeOff.push({
      startDateYmd: typeof r.startDateYmd === 'string' ? r.startDateYmd : '',
      endDateYmd: typeof r.endDateYmd === 'string' ? r.endDateYmd : '',
      status: 'approved',
    })
  }

  const visitRef = deps.db.collection('visits').doc(visitId)
  await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(visitRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Open shift not found.')
    }
    const v = mapVisitDoc(snap.id, snap.data() as Record<string, unknown>)
    if (v.status !== 'published') {
      throw new HttpsError('failed-precondition', 'This shift is not open for claiming.')
    }
    if (v.assignedUids.length > 0) {
      throw new HttpsError('already-exists', 'This shift has already been claimed.')
    }
    if (v.dateYmd < todayYmd) {
      throw new HttpsError('failed-precondition', 'Past shifts cannot be claimed.')
    }

    const validation = validateAssignment({
      candidate: {
        visitId: v.id,
        dateYmd: v.dateYmd,
        startTime: v.startTime,
        endTime: v.endTime,
        address: v.address,
      },
      staff: staffProfile,
      existingVisits: allVisits,
      approvedTimeOff,
    })

    if (validation.hardBlocks.length > 0 || validation.warnings.length > 0) {
      throw new HttpsError(
        'failed-precondition',
        'You are not eligible to self-claim this shift due to a schedule or cap constraint.',
      )
    }

    tx.update(visitRef, {
      assignedUids: [uid],
      handoffRequestedBy: null,
      handoffReason: null,
      releasedFromHandoff: false,
      rev: v.rev + 1,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(email, { source: 'staff_app' }),
    })
  })

  await deps.db.collection('auditLog').add({
    action: 'native_open_shift_claimed',
    visitId,
    actorUid: uid,
    actorEmail: email,
    createdAt: FieldValue.serverTimestamp(),
  })

  return { visitId, claimedBy: uid }
}

export async function handleRequestShiftHandoff(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  deps: OpenShiftsDeps,
): Promise<{ visitId: string; handoffRequestedBy: string }> {
  const { uid, email } = assertCleanerAccess(auth)
  const parsed = RequestHandoffInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid visitId is required.')
  }

  const { visitId, reason } = parsed.data
  const visitRef = deps.db.collection('visits').doc(visitId)
  const snap = await visitRef.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Visit not found.')
  }

  const v = mapVisitDoc(snap.id, snap.data() as Record<string, unknown>)
  if (v.status !== 'published') {
    throw new HttpsError('failed-precondition', 'Only published shifts can request a hand-off.')
  }
  if (!v.assignedUids.includes(uid)) {
    throw new HttpsError('permission-denied', 'You are not assigned to this shift.')
  }

  await visitRef.update({
    handoffRequestedBy: uid,
    handoffReason: reason?.trim() || null,
    handoffRequestedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastChange: serverStamp(email, { source: 'staff_app' }),
  })

  await deps.db.collection('auditLog').add({
    action: 'native_shift_handoff_requested',
    visitId,
    actorUid: uid,
    actorEmail: email,
    reason: reason?.trim() || null,
    createdAt: FieldValue.serverTimestamp(),
  })

  return { visitId, handoffRequestedBy: uid }
}

export async function handleReleaseVisitToOpenShifts(
  auth: { uid: string; token: { role?: unknown; email?: string } } | undefined,
  rawData: unknown,
  deps: OpenShiftsDeps,
): Promise<{ visitId: string; released: boolean }> {
  await requireOffice(auth, deps.db, 'release visits to Open Shifts')

  const parsed = ReleaseToOpenShiftsInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid visitId is required.')
  }

  const actorEmail = (auth?.token.email ?? auth?.uid ?? 'office').toLowerCase()
  const { visitId } = parsed.data
  const visitRef = deps.db.collection('visits').doc(visitId)
  const snap = await visitRef.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Visit not found.')
  }

  const v = mapVisitDoc(snap.id, snap.data() as Record<string, unknown>)
  if (v.status !== 'published') {
    throw new HttpsError('failed-precondition', 'Only published visits can be released to Open Shifts.')
  }

  await visitRef.update({
    assignedUids: [],
    handoffRequestedBy: null,
    handoffReason: null,
    releasedFromHandoff: true,
    rev: v.rev + 1,
    updatedAt: FieldValue.serverTimestamp(),
    lastChange: serverStamp(actorEmail, { source: 'admin' }),
  })

  await deps.db.collection('auditLog').add({
    action: 'native_visit_released_to_open_shifts',
    visitId,
    actorUid: auth?.uid ?? null,
    actorEmail,
    createdAt: FieldValue.serverTimestamp(),
  })

  return { visitId, released: true }
}

export const listNativeOpenShifts = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleListNativeOpenShifts(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    { db },
  )
})

export const claimNativeOpenShift = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleClaimNativeOpenShift(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    { db },
  )
})

export const requestShiftHandoff = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleRequestShiftHandoff(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    { db },
  )
})

export const releaseVisitToOpenShifts = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleReleaseVisitToOpenShifts(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as { role?: unknown; email?: string } }
      : undefined,
    request.data,
    { db },
  )
})
