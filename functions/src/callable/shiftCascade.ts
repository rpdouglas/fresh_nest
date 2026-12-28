/**
 * P3-E62: Automatic Late-Clean Shift Cascading & Delay Notification Callables.
 *
 * Exports:
 *  - `reportVisitRunningLate` (cleaner-callable: proactive +15 / +30 / +45 min ETA tap)
 *  - `approveShiftCascade` (Owner/Manager: 1-tap apply for proposed/escalated cascade)
 *  - `undoShiftCascade` (Owner/Manager: revert shifted visits & cancel pending client SMS)
 *  - `dismissShiftCascade` (Owner/Manager: dismiss proposed/escalated/unconfirmed alert)
 *  - `evaluateAndRecordShiftCascade` (shared helper also invoked reactively by `recordTimeEvent` on late `depart`)
 *  - `sendClientDelayNotifications` (shared helper also invoked by `onShiftOverrunSweep` after Undo expiry)
 */
import { FieldValue, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { serverStamp } from '../lib/audit'
import { notify, type NotifyDeps } from '../lib/notify'
import { requireOffice } from '../lib/roles'
import { normalizeDatabaseId } from '../shared/agreements'
import { normalizePolicySettings } from '../shared/policy'
import type { TimeOffRequestRecord, WeeklyAvailabilityDay } from '../shared/availability'
import type { BlockedWindowLike } from '../shared/scheduling'
import { timeToMinutes } from '../shared/scheduling'
import type { NativeVisitRecord, SchedulerStaffProfile } from '../shared/scheduler'
import {
  planShiftCascade,
  type CascadeAffectedVisit,
  type CascadeBlockedVisit,
  type ShiftCascadeStatus,
  type ShiftCascadeTrigger,
} from '../shared/shiftCascade'

const ReportRunningLateInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  extraMinutes: z.union([z.literal(15), z.literal(30), z.literal(45)]),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const CascadeActionInput = z.object({
  cascadeId: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(500).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

export interface ShiftCascadeActionResult {
  cascadeId: string | null
  outcome: 'no_change' | 'auto_apply' | 'proposed' | 'escalated'
  status: ShiftCascadeStatus | null
  affectedVisits: CascadeAffectedVisit[]
  blockedVisits: CascadeBlockedVisit[]
  undoExpiresAtMs: number | null
}

function docToVisit(id: string, v: Record<string, unknown>): NativeVisitRecord {
  return {
    id,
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
    noAutoShift: v.noAutoShift === true,
    latestEndTime: typeof v.latestEndTime === 'string' ? v.latestEndTime : null,
    originalStartTime: typeof v.originalStartTime === 'string' ? v.originalStartTime : null,
    originalEndTime: typeof v.originalEndTime === 'string' ? v.originalEndTime : null,
    cumulativeShiftMinutes:
      typeof v.cumulativeShiftMinutes === 'number' ? v.cumulativeShiftMinutes : 0,
    clientDelayNotifiedAt: v.clientDelayNotifiedAt ?? null,
    overrunAlertedAt: v.overrunAlertedAt ?? null,
  }
}

interface StaffContact {
  profile: SchedulerStaffProfile
  email: string | null
  phone: string | null
  smsConsent: boolean
}

async function loadStaffContacts(
  db: Firestore,
  uids: string[],
): Promise<Map<string, StaffContact>> {
  const unique = [...new Set(uids)]
  const map = new Map<string, StaffContact>()
  if (unique.length === 0) return map

  const snaps = await Promise.all(unique.map((uid) => db.collection('staff').doc(uid).get()))
  for (const snap of snaps) {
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

    map.set(snap.id, {
      profile: {
        uid: snap.id,
        name,
        role: typeof s.role === 'string' ? s.role : 'staff',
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
  return map
}

async function notifyCleanersOfShiftChange(
  db: Firestore,
  affectedVisits: CascadeAffectedVisit[],
  direction: 'shifted' | 'reverted',
  now: Date,
  notifyDeps?: Omit<NotifyDeps, 'db'>,
): Promise<void> {
  const allUids = affectedVisits.flatMap((v) => v.assignedUids)
  const contacts = await loadStaffContacts(db, allUids)

  for (const v of affectedVisits) {
    for (const uid of v.assignedUids) {
      const target = contacts.get(uid)
      if (!target) continue
      const isFr = target.profile.language === 'fr'
      const fromRange =
        direction === 'shifted'
          ? `${v.previousStartTime}–${v.previousEndTime}`
          : `${v.newStartTime}–${v.newEndTime}`
      const toRange =
        direction === 'shifted'
          ? `${v.newStartTime}–${v.newEndTime}`
          : `${v.previousStartTime}–${v.previousEndTime}`

      const title = isFr
        ? direction === 'shifted'
          ? 'Visite déplacée plus tard'
          : 'Horaire rétabli'
        : direction === 'shifted'
          ? 'Visit shifted later'
          : 'Visit time restored'

      const body = isFr
        ? `Votre visite à ${v.siteName} passe de ${fromRange} à ${toRange}.`
        : `Your visit at ${v.siteName} moved from ${fromRange} to ${toRange}.`

      await notify(
        {
          recipientUid: uid,
          recipientEmail: target.email,
          recipientPhone: target.phone,
          smsConsent: target.smsConsent,
          language: target.profile.language,
          templateKey: direction === 'shifted' ? 'shift_cascade_updated' : 'shift_cascade_reverted',
          urgent: true,
          title,
          body,
        },
        { db, now, ...notifyDeps },
      )
    }
  }
}

export async function sendClientDelayNotifications(
  db: Firestore,
  affectedVisits: CascadeAffectedVisit[],
  now: Date,
  notifyDeps?: Omit<NotifyDeps, 'db'>,
): Promise<number> {
  const eligible = affectedVisits.filter((v) => v.clientNotifyEligible)
  if (eligible.length === 0) return 0

  let sentCount = 0
  for (const v of eligible) {
    if (!v.clientId) continue
    const clientSnap = await db.collection('clients').doc(v.clientId).get()
    if (!clientSnap.exists) continue
    const c = clientSnap.data() as Record<string, unknown>
    const language: 'en' | 'fr' = c.language === 'fr' ? 'fr' : 'en'
    const email = typeof c.email === 'string' ? c.email : null
    const phone = typeof c.phone === 'string' ? c.phone : null
    const smsConsent = c.smsConsent === true || Boolean(phone)

    const title =
      language === 'fr'
        ? 'Mise à jour de votre heure d’arrivée — Fresh Nest Co.'
        : 'Arrival time update — Fresh Nest Co.'
    const body =
      language === 'fr'
        ? `Bonjour, notre équipe termine un nettoyage précédent avec un léger retard. Votre visite aujourd’hui est maintenant prévue pour ${v.newStartTime} (au lieu de ${v.previousStartTime}). Merci de votre patience!`
        : `Hi there — our team is running slightly behind on an earlier clean. Your visit today is now expected around ${v.newStartTime} (previously ${v.previousStartTime}). Thank you for your patience!`

    await notify(
      {
        recipientUid: null,
        recipientEmail: email,
        recipientPhone: phone,
        smsConsent,
        language,
        templateKey: 'client_arrival_delay',
        urgent: false,
        title,
        body,
      },
      { db, now, ...notifyDeps },
    )

    await db
      .collection('visits')
      .doc(v.visitId)
      .set({ clientDelayNotifiedAt: FieldValue.serverTimestamp() }, { merge: true })
    sentCount += 1
  }
  return sentCount
}

/**
 * Core server cascade evaluator used by both `reportVisitRunningLate` (proactive)
 * and `recordTimeEvent` (reactive late `depart`).
 */
export async function evaluateAndRecordShiftCascade(params: {
  db: Firestore
  sourceVisitId: string
  projectedSourceEndMinutes: number
  trigger: ShiftCascadeTrigger
  actorUid: string
  actorEmail: string
  now?: Date
  notifyDeps?: Omit<NotifyDeps, 'db'>
}): Promise<ShiftCascadeActionResult> {
  const { db, sourceVisitId, projectedSourceEndMinutes, trigger, actorUid, actorEmail } = params
  const now = params.now ?? new Date()

  const [policySnap, sourceSnap] = await Promise.all([
    db.collection('settings').doc('policy').get(),
    db.collection('visits').doc(sourceVisitId).get(),
  ])

  const policy = normalizePolicySettings(
    policySnap.exists ? (policySnap.data() as Record<string, unknown>) : undefined,
  )

  if (policy.autoShiftMode === 'off' || !sourceSnap.exists) {
    return {
      cascadeId: null,
      outcome: 'no_change',
      status: null,
      affectedVisits: [],
      blockedVisits: [],
      undoExpiresAtMs: null,
    }
  }

  const sourceVisit = docToVisit(sourceSnap.id, sourceSnap.data() as Record<string, unknown>)
  if (sourceVisit.status !== 'published') {
    return {
      cascadeId: null,
      outcome: 'no_change',
      status: null,
      affectedVisits: [],
      blockedVisits: [],
      undoExpiresAtMs: null,
    }
  }

  const [sameDaySnap, timeOffSnap] = await Promise.all([
    db.collection('visits').where('dateYmd', '==', sourceVisit.dateYmd).get(),
    db.collection('timeOffRequests').where('status', '==', 'approved').get(),
  ])

  const sameDayVisits = sameDaySnap.docs.map((d) =>
    docToVisit(d.id, d.data() as Record<string, unknown>),
  )
  const involvedUids = [...new Set(sameDayVisits.flatMap((v) => v.assignedUids))]
  const staffContacts = await loadStaffContacts(db, involvedUids)

  const staffByUid: Record<string, SchedulerStaffProfile> = {}
  for (const [uid, contact] of staffContacts.entries()) {
    staffByUid[uid] = contact.profile
  }

  const approvedTimeOffByUid: Record<
    string,
    Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]
  > = {}
  for (const d of timeOffSnap.docs) {
    const r = d.data() as Record<string, unknown>
    const uid = typeof r.uid === 'string' ? r.uid : ''
    if (!uid) continue
    approvedTimeOffByUid[uid] = approvedTimeOffByUid[uid] ?? []
    approvedTimeOffByUid[uid].push({
      startDateYmd: typeof r.startDateYmd === 'string' ? r.startDateYmd : '',
      endDateYmd: typeof r.endDateYmd === 'string' ? r.endDateYmd : '',
      status: 'approved',
    })
  }

  const plan = planShiftCascade({
    mode: policy.autoShiftMode,
    sourceVisit,
    projectedSourceEndMinutes,
    sameDayVisits,
    staffByUid,
    approvedTimeOffByUid,
    config: {
      maxMinutes: policy.autoShiftMaxMinutes,
      clientNotifyMinMinutes: policy.autoShiftClientNotifyMinMinutes,
      roundingMinutes: policy.autoShiftRoundingMinutes,
    },
  })

  if (plan.outcome === 'no_change') {
    return {
      cascadeId: null,
      outcome: 'no_change',
      status: null,
      affectedVisits: [],
      blockedVisits: [],
      undoExpiresAtMs: null,
    }
  }

  const stamp = serverStamp(actorEmail, {
    source: 'system',
    reason: `P3-E62 shift cascade (${trigger})`,
  })

  const cascadeRef = db.collection('shiftCascades').doc()
  let status: ShiftCascadeStatus =
    plan.outcome === 'auto_apply'
      ? 'pending_undo'
      : plan.outcome === 'proposed'
        ? 'proposed'
        : 'escalated'

  const undoExpiresAtMs =
    status === 'pending_undo'
      ? now.getTime() + policy.autoShiftUndoWindowMinutes * 60 * 1000
      : null

  await db.runTransaction(async (tx) => {
    if (status === 'pending_undo') {
      for (const aff of plan.affectedVisits) {
        const vRef = db.collection('visits').doc(aff.visitId)
        const vSnap = await tx.get(vRef)
        const prevRev =
          vSnap.exists && typeof vSnap.data()?.rev === 'number' ? (vSnap.data()!.rev as number) : 1
        tx.set(
          vRef,
          {
            startTime: aff.newStartTime,
            endTime: aff.newEndTime,
            originalStartTime: aff.originalStartTime,
            originalEndTime: aff.originalEndTime,
            cumulativeShiftMinutes: aff.cumulativeShiftMinutes,
            rev: prevRev + 1,
            updatedAt: FieldValue.serverTimestamp(),
            lastChange: stamp,
          },
          { merge: true },
        )
      }
    }

    tx.set(cascadeRef, {
      dateYmd: sourceVisit.dateYmd,
      sourceVisitId: sourceVisit.id,
      sourceSiteName: sourceVisit.siteName,
      triggeredByUid: actorUid,
      trigger,
      status,
      projectedSourceEndTime: plan.projectedSourceEndTime,
      affectedVisits: plan.affectedVisits,
      blockedVisits: plan.blockedVisits,
      undoExpiresAt: undoExpiresAtMs ? Timestamp.fromMillis(undoExpiresAtMs) : null,
      clientNotificationsSentAt: null,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })
  })

  await db.collection('auditLog').add({
    collection: 'shiftCascades',
    docId: cascadeRef.id,
    action: status === 'pending_undo' ? 'auto_shift' : status,
    actorUid,
    actorEmail,
    source: `callable:${trigger}`,
    summary: `Shift cascade (${plan.outcome}) from ${sourceVisit.siteName}: ${plan.affectedVisits.length} shifted, ${plan.blockedVisits.length} blocked`,
    timestamp: FieldValue.serverTimestamp(),
  })

  if (status === 'pending_undo' && plan.affectedVisits.length > 0) {
    await notifyCleanersOfShiftChange(db, plan.affectedVisits, 'shifted', now, params.notifyDeps)
  }

  return {
    cascadeId: cascadeRef.id,
    outcome: plan.outcome,
    status,
    affectedVisits: plan.affectedVisits,
    blockedVisits: plan.blockedVisits,
    undoExpiresAtMs,
  }
}

export async function handleReportVisitRunningLate(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<ShiftCascadeActionResult> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to report a running-late visit.')
  }
  const parsed = ReportRunningLateInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid running-late payload.')
  }

  const { visitId, extraMinutes } = parsed.data
  const visitSnap = await db.collection('visits').doc(visitId).get()
  if (!visitSnap.exists) {
    throw new HttpsError('not-found', 'Visit not found.')
  }
  const visit = docToVisit(visitSnap.id, visitSnap.data() as Record<string, unknown>)
  const role = typeof auth.token.role === 'string' ? auth.token.role : ''
  const isOffice = role === 'owner' || role === 'manager'
  if (!isOffice && !visit.assignedUids.includes(auth.uid)) {
    throw new HttpsError('permission-denied', 'You are not assigned to this visit.')
  }

  const actorEmail =
    typeof auth.token.email === 'string' ? auth.token.email.toLowerCase() : auth.uid
  const projectedEndMinutes = timeToMinutes(visit.endTime) + extraMinutes

  return evaluateAndRecordShiftCascade({
    db,
    sourceVisitId: visitId,
    projectedSourceEndMinutes: projectedEndMinutes,
    trigger: 'cleaner_eta',
    actorUid: auth.uid,
    actorEmail,
    now: opts.now,
    notifyDeps: opts.notifyDeps,
  })
}

export async function handleApproveShiftCascade(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<{ cascadeId: string; appliedCount: number; clientNotifiedCount: number }> {
  const role = await requireOffice(auth as never, db, 'approveShiftCascade')
  const parsed = CascadeActionInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid cascade approval payload.')
  }

  const now = opts.now ?? new Date()
  const actorEmail =
    typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, {
    source: 'admin',
    reason: parsed.data.reason ?? 'Approved shift cascade',
  })

  const cascadeRef = db.collection('shiftCascades').doc(parsed.data.cascadeId)
  const affectedVisits = await db.runTransaction(async (tx) => {
    const snap = await tx.get(cascadeRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Shift cascade not found.')
    }
    const c = snap.data() as Record<string, unknown>
    if (c.status !== 'proposed' && c.status !== 'escalated') {
      throw new HttpsError('failed-precondition', `Cascade is already ${String(c.status)}.`)
    }
    const affected = Array.isArray(c.affectedVisits)
      ? (c.affectedVisits as CascadeAffectedVisit[])
      : []

    for (const aff of affected) {
      const vRef = db.collection('visits').doc(aff.visitId)
      const vSnap = await tx.get(vRef)
      const prevRev =
        vSnap.exists && typeof vSnap.data()?.rev === 'number' ? (vSnap.data()!.rev as number) : 1
      tx.set(
        vRef,
        {
          startTime: aff.newStartTime,
          endTime: aff.newEndTime,
          originalStartTime: aff.originalStartTime,
          originalEndTime: aff.originalEndTime,
          cumulativeShiftMinutes: aff.cumulativeShiftMinutes,
          rev: prevRev + 1,
          updatedAt: FieldValue.serverTimestamp(),
          lastChange: stamp,
        },
        { merge: true },
      )
    }

    tx.set(
      cascadeRef,
      {
        status: 'applied',
        resolvedBy: actorEmail,
        resolvedAt: FieldValue.serverTimestamp(),
        clientNotificationsSentAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        lastChange: stamp,
      },
      { merge: true },
    )
    return affected
  })

  await notifyCleanersOfShiftChange(db, affectedVisits, 'shifted', now, opts.notifyDeps)
  const clientNotifiedCount = await sendClientDelayNotifications(
    db,
    affectedVisits,
    now,
    opts.notifyDeps,
  )

  await db.collection('auditLog').add({
    collection: 'shiftCascades',
    docId: parsed.data.cascadeId,
    action: 'approve',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:approveShiftCascade',
    summary: `Approved shift cascade (${affectedVisits.length} visit(s), ${clientNotifiedCount} client alert(s))`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return {
    cascadeId: parsed.data.cascadeId,
    appliedCount: affectedVisits.length,
    clientNotifiedCount,
  }
}

export async function handleUndoShiftCascade(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<{ cascadeId: string; revertedCount: number; clientSmsCancelled: boolean }> {
  const role = await requireOffice(auth as never, db, 'undoShiftCascade')
  const parsed = CascadeActionInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid cascade undo payload.')
  }

  const now = opts.now ?? new Date()
  const actorEmail =
    typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, {
    source: 'admin',
    reason: parsed.data.reason ?? 'Undid shift cascade',
  })

  const cascadeRef = db.collection('shiftCascades').doc(parsed.data.cascadeId)
  const { affectedVisits, clientSmsCancelled } = await db.runTransaction(async (tx) => {
    const snap = await tx.get(cascadeRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Shift cascade not found.')
    }
    const c = snap.data() as Record<string, unknown>
    if (c.status !== 'pending_undo' && c.status !== 'applied') {
      throw new HttpsError('failed-precondition', `Cannot undo cascade in state ${String(c.status)}.`)
    }
    const wasPendingUndo = c.status === 'pending_undo'
    const affected = Array.isArray(c.affectedVisits)
      ? (c.affectedVisits as CascadeAffectedVisit[])
      : []

    for (const aff of affected) {
      const vRef = db.collection('visits').doc(aff.visitId)
      const vSnap = await tx.get(vRef)
      const prevRev =
        vSnap.exists && typeof vSnap.data()?.rev === 'number' ? (vSnap.data()!.rev as number) : 1
      const backToOriginal = aff.previousStartTime === aff.originalStartTime
      tx.set(
        vRef,
        {
          startTime: aff.previousStartTime,
          endTime: aff.previousEndTime,
          cumulativeShiftMinutes: Math.max(0, aff.cumulativeShiftMinutes - aff.shiftDeltaMinutes),
          ...(backToOriginal ? { originalStartTime: null, originalEndTime: null } : {}),
          rev: prevRev + 1,
          updatedAt: FieldValue.serverTimestamp(),
          lastChange: stamp,
        },
        { merge: true },
      )
    }

    tx.set(
      cascadeRef,
      {
        status: 'undone',
        resolvedBy: actorEmail,
        resolvedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        lastChange: stamp,
      },
      { merge: true },
    )

    return { affectedVisits: affected, clientSmsCancelled: wasPendingUndo }
  })

  await notifyCleanersOfShiftChange(db, affectedVisits, 'reverted', now, opts.notifyDeps)

  await db.collection('auditLog').add({
    collection: 'shiftCascades',
    docId: parsed.data.cascadeId,
    action: 'undo',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:undoShiftCascade',
    summary: `Undid shift cascade (${affectedVisits.length} visit(s) restored, clientSmsCancelled=${clientSmsCancelled})`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return {
    cascadeId: parsed.data.cascadeId,
    revertedCount: affectedVisits.length,
    clientSmsCancelled,
  }
}

export async function handleDismissShiftCascade(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<{ cascadeId: string; status: 'dismissed' }> {
  const role = await requireOffice(auth as never, db, 'dismissShiftCascade')
  const parsed = CascadeActionInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid cascade dismiss payload.')
  }

  const actorEmail =
    typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : auth!.uid
  const stamp = serverStamp(actorEmail, {
    source: 'admin',
    reason: parsed.data.reason ?? 'Dismissed shift cascade alert',
  })

  const cascadeRef = db.collection('shiftCascades').doc(parsed.data.cascadeId)
  const snap = await cascadeRef.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Shift cascade not found.')
  }

  await cascadeRef.set(
    {
      status: 'dismissed',
      resolvedBy: actorEmail,
      resolvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    },
    { merge: true },
  )

  await db.collection('auditLog').add({
    collection: 'shiftCascades',
    docId: parsed.data.cascadeId,
    action: 'dismiss',
    actorUid: auth!.uid,
    actorEmail,
    actorRole: role,
    source: 'callable:dismissShiftCascade',
    summary: `Dismissed shift cascade ${parsed.data.cascadeId}`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return { cascadeId: parsed.data.cascadeId, status: 'dismissed' }
}

export const reportVisitRunningLate = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleReportVisitRunningLate(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    db,
  )
})

export const approveShiftCascade = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleApproveShiftCascade(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    db,
  )
})

export const undoShiftCascade = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleUndoShiftCascade(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    db,
  )
})

export const dismissShiftCascade = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleDismissShiftCascade(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    db,
  )
})
