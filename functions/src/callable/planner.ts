/**
 * P3-E60 (Wave B2a): Native Office Scheduler Callables (`planner.ts`).
 *
 * Exports:
 * - `saveNativeVisit` (Owner / Manager — creates or updates a single visit with server-side `validateAssignment()` + opt-in `notify()`)
 * - `createRecurringSeries` (Owner / Manager — creates `series/{id}` + materializes 8-week horizon `visits`)
 * - `updateRecurringSeries` (Owner / Manager — `this_visit` | `this_and_following` | `whole_series`)
 * - `cancelNativeVisit` (Owner / Manager — soft-cancels a visit + optional `notify()`)
 *
 * Hard Operating Rule (ADR-025): Camelo stays 100% untouched during P3-E60.
 */
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { serverStamp } from '../lib/audit'
import { notify, type NotifyDeps } from '../lib/notify'
import { requireOffice } from '../lib/roles'
import { normalizeDatabaseId } from '../shared/agreements'
import {
  computeDurationMinutes,
  generateSeriesDates,
  validateAssignment,
  type AssignmentIssue,
  type NativeVisitRecord,
  type SchedulerStaffProfile,
} from '../shared/scheduler'
import type { TimeOffRequestRecord, WeeklyAvailabilityDay } from '../shared/availability'
import type { BlockedWindowLike } from '../shared/scheduling'

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/
const HHMM_RE = /^\d{2}:\d{2}$/

const SaveNativeVisitInput = z.object({
  visitId: z.string().trim().min(1).max(128).optional(),
  clientId: z.string().trim().min(1).max(128),
  siteId: z.string().trim().min(1).max(128),
  clientName: z.string().trim().min(1).max(160),
  siteName: z.string().trim().min(1).max(160),
  address: z.string().trim().max(300).nullable().optional(),
  dateYmd: z.string().regex(YMD_RE),
  startTime: z.string().regex(HHMM_RE),
  endTime: z.string().regex(HHMM_RE),
  status: z.enum(['draft', 'published']).default('draft'),
  assignedUids: z.array(z.string().trim().min(1).max(128)).max(6).default([]),
  seriesId: z.string().trim().max(128).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  overrideReason: z.string().trim().max(500).nullable().optional(),
  noAutoShift: z.boolean().optional(),
  latestEndTime: z.string().regex(HHMM_RE).nullable().optional(),
  notifyCleaners: z.boolean().default(false),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const CreateSeriesInput = z.object({
  clientId: z.string().trim().min(1).max(128),
  siteId: z.string().trim().min(1).max(128),
  clientName: z.string().trim().min(1).max(160),
  siteName: z.string().trim().min(1).max(160),
  address: z.string().trim().max(300).nullable().optional(),
  cadence: z.enum(['weekly', 'biweekly', 'every_4_weeks']),
  startDateYmd: z.string().regex(YMD_RE),
  endDateYmd: z.string().regex(YMD_RE).nullable().optional(),
  startTime: z.string().regex(HHMM_RE),
  endTime: z.string().regex(HHMM_RE),
  status: z.enum(['draft', 'published']).default('draft'),
  assignedUids: z.array(z.string().trim().min(1).max(128)).max(6).default([]),
  notes: z.string().trim().max(2000).nullable().optional(),
  overrideReason: z.string().trim().max(500).nullable().optional(),
  noAutoShift: z.boolean().optional(),
  latestEndTime: z.string().regex(HHMM_RE).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const UpdateSeriesInput = z.object({
  seriesId: z.string().trim().min(1).max(128),
  visitId: z.string().trim().min(1).max(128),
  fromDateYmd: z.string().regex(YMD_RE),
  scope: z.enum(['this_visit', 'this_and_following', 'whole_series']),
  startTime: z.string().regex(HHMM_RE),
  endTime: z.string().regex(HHMM_RE),
  assignedUids: z.array(z.string().trim().min(1).max(128)).max(6),
  status: z.enum(['draft', 'published']).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  notifyCleaners: z.boolean().default(false),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const CancelNativeVisitInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(500).nullable().optional(),
  notifyCleaners: z.boolean().default(false),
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

interface StaffNotificationTarget {
  profile: SchedulerStaffProfile
  email: string | null
  phone: string | null
  smsConsent: boolean
}

async function loadStaffAndContext(
  db: Firestore,
  uids: string[],
): Promise<{
  staffByUid: Map<string, StaffNotificationTarget>
  existingVisits: NativeVisitRecord[]
  approvedTimeOffByUid: Map<string, Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]>
}> {
  const uniqueUids = [...new Set(uids)]
  const staffByUid = new Map<string, StaffNotificationTarget>()
  const approvedTimeOffByUid = new Map<
    string,
    Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]
  >()

  if (uniqueUids.length === 0) {
    return { staffByUid, existingVisits: [], approvedTimeOffByUid }
  }

  const [staffSnaps, visitsSnap, timeOffSnap] = await Promise.all([
    Promise.all(uniqueUids.map((uid) => db.collection('staff').doc(uid).get())),
    db.collection('visits').get(),
    db.collection('timeOffRequests').where('status', '==', 'approved').get(),
  ])

  for (const snap of staffSnaps) {
    if (!snap.exists) continue
    const s = snap.data() as Record<string, unknown>
    const first = typeof s.firstName === 'string' ? s.firstName.trim() : ''
    const last = typeof s.lastName === 'string' ? s.lastName.trim() : ''
    const name = `${first} ${last}`.trim() || (typeof s.email === 'string' ? s.email : snap.id)
    const prefs = s.preferences as { language?: unknown } | undefined
    const constraints = s.constraints as
      | { blockedWindows?: BlockedWindowLike[]; transportMode?: string; transitBufferMinutes?: number }
      | undefined
    const financials = s.financials as
      | { monthlyEarningsLimitCents?: number | null; currentMonthEarningsCents?: number }
      | undefined

    staffByUid.set(snap.id, {
      profile: {
        uid: snap.id,
        name,
        role: typeof s.role === 'string' ? s.role : 'cleaner',
        language: prefs?.language === 'fr' ? 'fr' : 'en',
        availability: Array.isArray(s.availability) ? (s.availability as WeeklyAvailabilityDay[]) : [],
        blockedWindows: Array.isArray(constraints?.blockedWindows) ? constraints.blockedWindows : [],
        transportMode: constraints?.transportMode,
        transitBufferMinutes: constraints?.transitBufferMinutes,
        monthlyEarningsLimitCents: financials?.monthlyEarningsLimitCents ?? null,
        currentMonthEarningsCents: financials?.currentMonthEarningsCents ?? 0,
        currentHourlyRateCents:
          typeof s.currentHourlyRateCents === 'number' ? s.currentHourlyRateCents : null,
      },
      email: typeof s.email === 'string' ? s.email : null,
      phone: typeof s.phone === 'string' ? s.phone : null,
      smsConsent: s.smsConsent === true,
    })
  }

  const existingVisits: NativeVisitRecord[] = visitsSnap.docs.map((d) => {
    const v = d.data() as Record<string, unknown>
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
      status: v.status === 'published' || v.status === 'cancelled' ? v.status : 'draft',
      assignedUids: Array.isArray(v.assignedUids) ? (v.assignedUids as string[]) : [],
      seriesId: typeof v.seriesId === 'string' ? v.seriesId : null,
      notes: typeof v.notes === 'string' ? v.notes : null,
      overrideReason: typeof v.overrideReason === 'string' ? v.overrideReason : null,
      rev: typeof v.rev === 'number' ? v.rev : 1,
    }
  })

  for (const d of timeOffSnap.docs) {
    const r = d.data() as Record<string, unknown>
    const uid = typeof r.uid === 'string' ? r.uid : ''
    if (!uid) continue
    const list = approvedTimeOffByUid.get(uid) ?? []
    list.push({
      startDateYmd: typeof r.startDateYmd === 'string' ? r.startDateYmd : '',
      endDateYmd: typeof r.endDateYmd === 'string' ? r.endDateYmd : '',
      status: 'approved',
    })
    approvedTimeOffByUid.set(uid, list)
  }

  return { staffByUid, existingVisits, approvedTimeOffByUid }
}

async function notifyAssignedCleaners(
  db: Firestore,
  targets: StaffNotificationTarget[],
  info: { siteName: string; dateYmd: string; startTime: string; endTime: string; action: 'updated' | 'cancelled' },
  now: Date,
  notifyDeps?: Omit<NotifyDeps, 'db'>,
): Promise<void> {
  const today = todayTorontoYmd(now)
  const urgent = info.dateYmd === today
  for (const target of targets) {
    const isFr = target.profile.language === 'fr'
    const title = isFr
      ? info.action === 'cancelled'
        ? 'Visite annulée'
        : 'Horaire modifié'
      : info.action === 'cancelled'
        ? 'Visit cancelled'
        : 'Schedule changed'
    const body = isFr
      ? info.action === 'cancelled'
        ? `Votre visite à ${info.siteName} le ${info.dateYmd} (${info.startTime}–${info.endTime}) a été annulée.`
        : `Votre visite à ${info.siteName} le ${info.dateYmd} est prévue de ${info.startTime} à ${info.endTime}.`
      : info.action === 'cancelled'
        ? `Your visit at ${info.siteName} on ${info.dateYmd} (${info.startTime}–${info.endTime}) was cancelled.`
        : `Your visit at ${info.siteName} on ${info.dateYmd} is scheduled for ${info.startTime}–${info.endTime}.`

    await notify(
      {
        recipientUid: target.profile.uid,
        recipientEmail: target.email,
        recipientPhone: target.phone,
        smsConsent: target.smsConsent,
        language: target.profile.language,
        templateKey: info.action === 'cancelled' ? 'schedule_cancelled' : 'schedule_changed',
        urgent,
        title,
        body,
      },
      { db, now, ...notifyDeps },
    )
  }
}

export async function handleSaveNativeVisit(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<{ id: string; rev: number; warnings: AssignmentIssue[] }> {
  const role = await requireOffice(auth as never, db, 'saveNativeVisit')
  const parsed = SaveNativeVisitInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid visit payload.')
  }

  const data = parsed.data
  const durationMinutes = computeDurationMinutes(data.startTime, data.endTime)
  if (durationMinutes < 60) {
    throw new HttpsError('failed-precondition', 'Visits must be at least 60 minutes long.')
  }

  const uniqueUids = [...new Set(data.assignedUids)]
  const { staffByUid, existingVisits, approvedTimeOffByUid } = await loadStaffAndContext(db, uniqueUids)

  const allHardBlocks: AssignmentIssue[] = []
  const allWarnings: AssignmentIssue[] = []

  for (const uid of uniqueUids) {
    const target = staffByUid.get(uid)
    if (!target) continue
    const res = validateAssignment({
      candidate: {
        visitId: data.visitId ?? null,
        dateYmd: data.dateYmd,
        startTime: data.startTime,
        endTime: data.endTime,
        address: data.address ?? null,
        noAutoShift: data.noAutoShift,
        latestEndTime: data.latestEndTime ?? null,
      },
      staff: target.profile,
      existingVisits,
      approvedTimeOff: approvedTimeOffByUid.get(uid) ?? [],
    })
    allHardBlocks.push(...res.hardBlocks)
    allWarnings.push(...res.warnings)
  }

  if (allHardBlocks.length > 0) {
    throw new HttpsError(
      'failed-precondition',
      allHardBlocks.map((b) => `[${b.code}] ${b.message}`).join(' '),
    )
  }

  if (allWarnings.length > 0 && !data.overrideReason?.trim()) {
    throw new HttpsError(
      'failed-precondition',
      `Override reason required for warnings: ${allWarnings.map((w) => w.code).join(', ')}`,
    )
  }

  const actorEmail = typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const ref = data.visitId ? db.collection('visits').doc(data.visitId) : db.collection('visits').doc()
  const existingSnap = data.visitId ? await ref.get() : null
  const prevRev = existingSnap?.exists && typeof existingSnap.data()?.rev === 'number'
    ? (existingSnap.data()!.rev as number)
    : 0
  const nextRev = prevRev + 1
  const stamp = serverStamp(actorEmail, { source: 'admin', reason: data.overrideReason ?? null })

  await ref.set(
    {
      clientId: data.clientId,
      siteId: data.siteId,
      clientName: data.clientName,
      siteName: data.siteName,
      address: data.address?.trim() || null,
      dateYmd: data.dateYmd,
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      status: data.status,
      assignedUids: uniqueUids,
      seriesId: data.seriesId ?? null,
      notes: data.notes?.trim() || null,
      overrideReason: data.overrideReason?.trim() || null,
      noAutoShift: data.noAutoShift === true,
      latestEndTime: data.latestEndTime ?? null,
      rev: nextRev,
      ...(prevRev === 0 ? { createdAt: FieldValue.serverTimestamp() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    },
    { merge: true },
  )

  await db.collection('auditLog').add({
    collection: 'visits',
    docId: ref.id,
    action: prevRev === 0 ? 'create' : 'update',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:saveNativeVisit',
    summary: `${prevRev === 0 ? 'Created' : 'Updated'} visit ${data.siteName} (${data.dateYmd} ${data.startTime}–${data.endTime})`,
    timestamp: FieldValue.serverTimestamp(),
  })

  if (data.notifyCleaners && data.status === 'published' && uniqueUids.length > 0) {
    const targets = uniqueUids
      .map((u) => staffByUid.get(u))
      .filter((t): t is StaffNotificationTarget => Boolean(t))
    await notifyAssignedCleaners(
      db,
      targets,
      {
        siteName: data.siteName,
        dateYmd: data.dateYmd,
        startTime: data.startTime,
        endTime: data.endTime,
        action: 'updated',
      },
      opts.now ?? new Date(),
      opts.notifyDeps,
    )
  }

  return { id: ref.id, rev: nextRev, warnings: allWarnings }
}

export async function handleCreateRecurringSeries(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<{ seriesId: string; createdVisitIds: string[]; skippedDates: string[] }> {
  const role = await requireOffice(auth as never, db, 'createRecurringSeries')
  const parsed = CreateSeriesInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid recurring series payload.')
  }

  const data = parsed.data
  const durationMinutes = computeDurationMinutes(data.startTime, data.endTime)
  if (durationMinutes < 60) {
    throw new HttpsError('failed-precondition', 'Visits must be at least 60 minutes long.')
  }

  const uniqueUids = [...new Set(data.assignedUids)]
  const dates = generateSeriesDates(data.startDateYmd, data.cadence, data.endDateYmd)
  const { staffByUid, existingVisits, approvedTimeOffByUid } = await loadStaffAndContext(db, uniqueUids)

  const actorEmail = typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, { source: 'admin', reason: data.overrideReason ?? null })

  const seriesRef = db.collection('series').doc()
  await seriesRef.set({
    clientId: data.clientId,
    siteId: data.siteId,
    clientName: data.clientName,
    siteName: data.siteName,
    address: data.address?.trim() || null,
    cadence: data.cadence,
    startDateYmd: data.startDateYmd,
    endDateYmd: data.endDateYmd ?? null,
    startTime: data.startTime,
    endTime: data.endTime,
    durationMinutes,
    assignedUids: uniqueUids,
    status: 'active',
    notes: data.notes?.trim() || null,
    noAutoShift: data.noAutoShift === true,
    latestEndTime: data.latestEndTime ?? null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastChange: stamp,
  })

  const createdVisitIds: string[] = []
  const skippedDates: string[] = []
  const rollingVisits = [...existingVisits]

  for (const dateYmd of dates) {
    let blocked = false
    for (const uid of uniqueUids) {
      const target = staffByUid.get(uid)
      if (!target) continue
      const res = validateAssignment({
        candidate: {
          dateYmd,
          startTime: data.startTime,
          endTime: data.endTime,
          address: data.address ?? null,
        },
        staff: target.profile,
        existingVisits: rollingVisits,
        approvedTimeOff: approvedTimeOffByUid.get(uid) ?? [],
      })
      if (!res.valid) {
        blocked = true
        break
      }
    }

    if (blocked) {
      skippedDates.push(dateYmd)
      continue
    }

    const vRef = db.collection('visits').doc()
    await vRef.set({
      clientId: data.clientId,
      siteId: data.siteId,
      clientName: data.clientName,
      siteName: data.siteName,
      address: data.address?.trim() || null,
      dateYmd,
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      status: data.status,
      assignedUids: uniqueUids,
      seriesId: seriesRef.id,
      notes: data.notes?.trim() || null,
      overrideReason: data.overrideReason?.trim() || null,
      noAutoShift: data.noAutoShift === true,
      latestEndTime: data.latestEndTime ?? null,
      rev: 1,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })

    createdVisitIds.push(vRef.id)
    rollingVisits.push({
      id: vRef.id,
      clientId: data.clientId,
      siteId: data.siteId,
      clientName: data.clientName,
      siteName: data.siteName,
      address: data.address?.trim() || null,
      dateYmd,
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      status: data.status,
      assignedUids: uniqueUids,
      seriesId: seriesRef.id,
      notes: data.notes?.trim() || null,
      overrideReason: data.overrideReason?.trim() || null,
      noAutoShift: data.noAutoShift === true,
      latestEndTime: data.latestEndTime ?? null,
      rev: 1,
    })
  }

  await db.collection('auditLog').add({
    collection: 'series',
    docId: seriesRef.id,
    action: 'create',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:createRecurringSeries',
    summary: `Created ${data.cadence} series for ${data.siteName} (${createdVisitIds.length} visits, ${skippedDates.length} skipped)`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return { seriesId: seriesRef.id, createdVisitIds, skippedDates }
}

export async function handleUpdateRecurringSeries(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date } = {},
): Promise<{ updatedCount: number }> {
  const role = await requireOffice(auth as never, db, 'updateRecurringSeries')
  const parsed = UpdateSeriesInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid series update payload.')
  }

  const data = parsed.data
  const durationMinutes = computeDurationMinutes(data.startTime, data.endTime)
  if (durationMinutes < 60) {
    throw new HttpsError('failed-precondition', 'Visits must be at least 60 minutes long.')
  }

  const today = todayTorontoYmd(opts.now ?? new Date())
  const actorEmail = typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, { source: 'admin' })
  const uniqueUids = [...new Set(data.assignedUids)]

  if (data.scope === 'this_visit') {
    const vRef = db.collection('visits').doc(data.visitId)
    await vRef.update({
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      assignedUids: uniqueUids,
      ...(data.status ? { status: data.status } : {}),
      ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })
    return { updatedCount: 1 }
  }

  const snap = await db.collection('visits').where('seriesId', '==', data.seriesId).get()
  let updatedCount = 0
  for (const d of snap.docs) {
    const v = d.data() as Record<string, unknown>
    const dYmd = typeof v.dateYmd === 'string' ? v.dateYmd : ''
    if (v.status === 'cancelled' || dYmd < today) continue
    if (data.scope === 'this_and_following' && dYmd < data.fromDateYmd) continue

    await db.collection('visits').doc(d.id).update({
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      assignedUids: uniqueUids,
      ...(data.status ? { status: data.status } : {}),
      ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })
    updatedCount++
  }

  await db.collection('series').doc(data.seriesId).set(
    {
      startTime: data.startTime,
      endTime: data.endTime,
      durationMinutes,
      assignedUids: uniqueUids,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    },
    { merge: true },
  )

  await db.collection('auditLog').add({
    collection: 'series',
    docId: data.seriesId,
    action: 'update',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:updateRecurringSeries',
    summary: `Updated series (${data.scope}, ${updatedCount} visits)`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return { updatedCount }
}

export async function handleCancelNativeVisit(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<{ id: string; status: 'cancelled' }> {
  const role = await requireOffice(auth as never, db, 'cancelNativeVisit')
  const parsed = CancelNativeVisitInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid cancel visit payload.')
  }

  const ref = db.collection('visits').doc(parsed.data.visitId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Visit not found.')
  }
  const existing = snap.data() as Record<string, unknown>
  const actorEmail = typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, { source: 'admin', reason: parsed.data.reason ?? null })

  await ref.update({
    status: 'cancelled',
    updatedAt: FieldValue.serverTimestamp(),
    lastChange: stamp,
  })

  await db.collection('auditLog').add({
    collection: 'visits',
    docId: ref.id,
    action: 'delete',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:cancelNativeVisit',
    summary: `Cancelled visit ${String(existing.siteName ?? ref.id)}`,
    timestamp: FieldValue.serverTimestamp(),
  })

  const assignedUids = Array.isArray(existing.assignedUids) ? (existing.assignedUids as string[]) : []
  if (parsed.data.notifyCleaners && existing.status === 'published' && assignedUids.length > 0) {
    const { staffByUid } = await loadStaffAndContext(db, assignedUids)
    const targets = assignedUids
      .map((u) => staffByUid.get(u))
      .filter((t): t is StaffNotificationTarget => Boolean(t))
    await notifyAssignedCleaners(
      db,
      targets,
      {
        siteName: String(existing.siteName ?? 'Visit'),
        dateYmd: String(existing.dateYmd ?? ''),
        startTime: String(existing.startTime ?? ''),
        endTime: String(existing.endTime ?? ''),
        action: 'cancelled',
      },
      opts.now ?? new Date(),
      opts.notifyDeps,
    )
  }

  return { id: ref.id, status: 'cancelled' }
}

export const saveNativeVisit = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleSaveNativeVisit(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const createRecurringSeries = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleCreateRecurringSeries(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const updateRecurringSeries = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleUpdateRecurringSeries(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const cancelNativeVisit = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleCancelNativeVisit(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})
