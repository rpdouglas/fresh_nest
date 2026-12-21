/**
 * P3-E59 (Wave B1b-2, W1-4): Weekly Availability & Ontario ESA Time-Off Callables.
 *
 * Exports:
 * - `saveMyWeeklyAvailability` (staff / contractor / office)
 * - `requestTimeOff` (staff / contractor / office)
 * - `cancelMyTimeOffRequest` (request owner while `pending`)
 * - `reviewTimeOffRequest` (Owner / Manager -> approves or declines & notifies via `notify()`)
 */
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { serverStamp } from '../lib/audit'
import { notify, type NotifyDeps } from '../lib/notify'
import { requireOffice } from '../lib/roles'
import { normalizeDatabaseId } from '../shared/agreements'
import { isValidDateRangeYmd, ONTARIO_LEAVE_TYPES, type OntarioLeaveType } from '../shared/availability'

const WeeklyDaySchema = z.object({
  dayOfWeek: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  state: z.enum(['available', 'preferred', 'unavailable']),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
})

const SaveWeeklyAvailabilityInput = z.object({
  availability: z.array(WeeklyDaySchema).min(1).max(7),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const RequestTimeOffInput = z.object({
  startDateYmd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDateYmd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leaveType: z.enum(['vacation', 'sick', 'family_responsibility', 'personal', 'unpaid']),
  note: z.string().trim().max(500).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const CancelTimeOffInput = z.object({
  requestId: z.string().trim().min(1).max(128),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const ReviewTimeOffInput = z.object({
  requestId: z.string().trim().min(1).max(128),
  decision: z.enum(['approved', 'declined']),
  officeNote: z.string().trim().max(500).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

function assertStaffCaller(auth: { uid: string; token: Record<string, unknown> } | undefined): {
  uid: string
  email: string
  role: string
} {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in required.')
  }
  const role = typeof auth.token.role === 'string' ? auth.token.role : ''
  if (!['staff', 'supervisor', 'contractor', 'owner', 'manager'].includes(role)) {
    throw new HttpsError('permission-denied', 'Staff access required.')
  }
  const email = typeof auth.token.email === 'string' ? auth.token.email.toLowerCase() : auth.uid
  return { uid: auth.uid, email, role }
}

export async function handleSaveMyWeeklyAvailability(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<{ saved: true; days: number }> {
  const caller = assertStaffCaller(auth)
  const parsed = SaveWeeklyAvailabilityInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid weekly availability payload.')
  }

  const deduped = new Map<number, (typeof parsed.data.availability)[number]>()
  for (const day of parsed.data.availability) {
    deduped.set(day.dayOfWeek, {
      dayOfWeek: day.dayOfWeek,
      state: day.state,
      startTime: day.startTime ?? null,
      endTime: day.endTime ?? null,
    })
  }
  const normalized = [...deduped.values()].sort((a, b) => a.dayOfWeek - b.dayOfWeek)

  await db.collection('staff').doc(caller.uid).set(
    {
      availability: normalized,
      lastChange: serverStamp(caller.email, { source: 'staff_app' }),
    },
    { merge: true },
  )

  return { saved: true, days: normalized.length }
}

export async function handleRequestTimeOff(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<{ id: string; status: 'pending' }> {
  const caller = assertStaffCaller(auth)
  const parsed = RequestTimeOffInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid time-off request payload.')
  }

  const { startDateYmd, endDateYmd, leaveType, note } = parsed.data
  if (!isValidDateRangeYmd(startDateYmd, endDateYmd)) {
    throw new HttpsError('invalid-argument', 'End date must be on or after start date.')
  }
  if (!ONTARIO_LEAVE_TYPES.includes(leaveType as OntarioLeaveType)) {
    throw new HttpsError('invalid-argument', 'Invalid leave type.')
  }

  const staffSnap = await db.collection('staff').doc(caller.uid).get()
  const staffData = staffSnap.exists ? (staffSnap.data() as Record<string, unknown>) : null
  const first = typeof staffData?.firstName === 'string' ? staffData.firstName.trim() : ''
  const last = typeof staffData?.lastName === 'string' ? staffData.lastName.trim() : ''
  const staffName = `${first} ${last}`.trim() || caller.email
  const prefs = staffData?.preferences as { language?: unknown } | undefined
  const staffLanguage: 'en' | 'fr' = prefs?.language === 'fr' ? 'fr' : 'en'

  const ref = db.collection('timeOffRequests').doc()
  const stamp = serverStamp(caller.email, { source: 'staff_app' })

  await ref.set({
    uid: caller.uid,
    staffName,
    staffLanguage,
    startDateYmd,
    endDateYmd,
    leaveType,
    note: note?.trim() || null,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    reviewedAt: null,
    reviewedBy: null,
    officeNote: null,
    lastChange: stamp,
  })

  await db.collection('auditLog').add({
    collection: 'timeOffRequests',
    docId: ref.id,
    action: 'create',
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    source: 'callable:requestTimeOff',
    summary: `Requested ${leaveType} (${startDateYmd} to ${endDateYmd})`,
    timestamp: FieldValue.serverTimestamp(),
  })

  return { id: ref.id, status: 'pending' }
}

export async function handleCancelMyTimeOffRequest(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<{ id: string; status: 'cancelled' }> {
  const caller = assertStaffCaller(auth)
  const parsed = CancelTimeOffInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid request ID.')
  }

  const ref = db.collection('timeOffRequests').doc(parsed.data.requestId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Time-off request not found.')
  }
  const existing = snap.data() as Record<string, unknown>
  if (existing.uid !== caller.uid) {
    throw new HttpsError('permission-denied', 'You can only cancel your own requests.')
  }
  if (existing.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'Only pending requests can be cancelled.')
  }

  await ref.update({
    status: 'cancelled',
    lastChange: serverStamp(caller.email, { source: 'staff_app' }),
  })

  return { id: ref.id, status: 'cancelled' }
}

export async function handleReviewTimeOffRequest(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
  notifyDeps?: Omit<NotifyDeps, 'db'>,
): Promise<{ id: string; status: 'approved' | 'declined' }> {
  const role = await requireOffice(auth as never, db, 'reviewTimeOffRequest')
  const parsed = ReviewTimeOffInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid review payload.')
  }

  const actorUid = auth!.uid
  const actorEmail = typeof auth!.token.email === 'string' ? auth!.token.email.toLowerCase() : actorUid

  const ref = db.collection('timeOffRequests').doc(parsed.data.requestId)
  const snap = await ref.get()
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Time-off request not found.')
  }
  const existing = snap.data() as Record<string, unknown>
  if (existing.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'This request has already been reviewed.')
  }

  const decision = parsed.data.decision
  const officeNote = parsed.data.officeNote?.trim() || null

  await ref.update({
    status: decision,
    reviewedAt: FieldValue.serverTimestamp(),
    reviewedBy: actorEmail,
    officeNote,
    lastChange: serverStamp(actorEmail, { source: 'admin', reason: officeNote }),
  })

  await db.collection('auditLog').add({
    collection: 'timeOffRequests',
    docId: ref.id,
    action: 'update',
    actorUid,
    actorEmail,
    actorRole: role,
    source: 'callable:reviewTimeOffRequest',
    summary: `Time-off ${decision} for ${String(existing.staffName ?? existing.uid)}`,
    timestamp: FieldValue.serverTimestamp(),
  })

  // Notify cleaner in their preferred language via unified notify()
  const targetUid = typeof existing.uid === 'string' ? existing.uid : null
  if (targetUid) {
    const staffSnap = await db.collection('staff').doc(targetUid).get()
    const staffData = staffSnap.exists ? (staffSnap.data() as Record<string, unknown>) : null
    const lang: 'en' | 'fr' = existing.staffLanguage === 'fr' ? 'fr' : 'en'
    const range = `${String(existing.startDateYmd)} – ${String(existing.endDateYmd)}`
    const title =
      lang === 'fr'
        ? decision === 'approved'
          ? 'Congé approuvé'
          : 'Demande de congé refusée'
        : decision === 'approved'
          ? 'Time-off approved'
          : 'Time-off declined'
    const body =
      lang === 'fr'
        ? `Votre demande de congé (${range}) a été ${decision === 'approved' ? 'approuvée' : 'refusée'}.${officeNote ? ` Note : ${officeNote}` : ''}`
        : `Your time-off request (${range}) was ${decision}.${officeNote ? ` Note: ${officeNote}` : ''}`

    await notify(
      {
        recipientUid: targetUid,
        recipientEmail: typeof staffData?.email === 'string' ? staffData.email : null,
        recipientPhone: typeof staffData?.phone === 'string' ? staffData.phone : null,
        smsConsent: staffData?.smsConsent === true,
        language: lang,
        templateKey: `time_off_${decision}`,
        urgent: false,
        title,
        body,
      },
      { db, ...notifyDeps },
    )
  }

  return { id: ref.id, status: decision }
}

export const saveMyWeeklyAvailability = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleSaveMyWeeklyAvailability(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const requestTimeOff = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleRequestTimeOff(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const cancelMyTimeOffRequest = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleCancelMyTimeOffRequest(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})

export const reviewTimeOffRequest = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleReviewTimeOffRequest(
    request.auth ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> } : undefined,
    request.data,
    db,
  )
})
