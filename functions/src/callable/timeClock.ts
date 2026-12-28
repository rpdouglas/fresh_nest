/**
 * P3-E58 (Wave B1b-1): Append-only Native Time Clock callable (`recordTimeEvent`).
 *
 * - Idempotent on `clientEventId` (deterministic doc ID `${uid}_${clientEventId}`) so offline
 *   IndexedDB queue retries never duplicate punches.
 * - Evaluates flag-only 250 m geofence server-side (never blocks a punch).
 * - Stamps authoritative `serverAt: FieldValue.serverTimestamp()` + `lastChange`.
 */
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { normalizeDatabaseId } from '../shared/agreements'
import { BUSINESS_TZ } from '../shared/time'
import {
  deriveNativeTimesheet,
  evaluateGeofence,
  GEOFENCE_RADIUS_METERS,
  type TimeEventRecord,
  type TimeEventType,
} from '../shared/timeClock'
import { evaluateAndRecordShiftCascade } from './shiftCascade'

const RecordTimeEventInput = z.object({
  visitKey: z.string().trim().min(3).max(160),
  source: z.enum(['camelo', 'native']).default('camelo'),
  eventType: z.enum(['on_the_way', 'arrive', 'depart', 'break_start', 'break_end', 'correction']),
  clientEventId: z
    .string()
    .trim()
    .min(6)
    .max(80)
    .regex(/^[A-Za-z0-9_-]+$/),
  deviceAtMs: z.number().int().positive(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  accuracyM: z.number().min(0).max(100_000).nullable().optional(),
  geofenceReason: z.string().trim().max(300).nullable().optional(),
  siteId: z.string().trim().max(120).nullable().optional(),
  siteLat: z.number().min(-90).max(90).nullable().optional(),
  siteLng: z.number().min(-180).max(180).nullable().optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

export interface RecordTimeEventResponse {
  id: string
  visitKey: string
  eventType: TimeEventType
  clientEventId: string
  idempotent: boolean
  geofenceDistanceM: number | null
  geofenceFlagged: boolean
}

export async function handleRecordTimeEvent(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  db: Firestore,
): Promise<RecordTimeEventResponse> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to record time events.')
  }

  const role = typeof auth.token.role === 'string' ? auth.token.role : null
  if (!role || !['staff', 'supervisor', 'contractor', 'owner', 'manager'].includes(role)) {
    throw new HttpsError('permission-denied', 'Your account cannot record time events.')
  }

  const parsed = RecordTimeEventInput.safeParse(rawData)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid time event payload.')
  }

  const data = parsed.data
  const docId = `${auth.uid}_${data.clientEventId}`
  const ref = db.collection('timeEvents').doc(docId)

  // Resolve site coords (prefer Firestore site doc if siteId given, fall back to payload siteLat/siteLng)
  let siteLat: number | null = data.siteLat ?? null
  let siteLng: number | null = data.siteLng ?? null
  if (data.siteId) {
    const siteSnap = await db.collection('sites').doc(data.siteId).get()
    if (siteSnap.exists) {
      const s = siteSnap.data() as Record<string, unknown>
      if (typeof s.geoLat === 'number' && Number.isFinite(s.geoLat)) siteLat = s.geoLat
      if (typeof s.geoLong === 'number' && Number.isFinite(s.geoLong)) siteLng = s.geoLong
    }
  }

  const punchCoords =
    typeof data.lat === 'number' && typeof data.lng === 'number'
      ? { lat: data.lat, lng: data.lng, accuracyM: data.accuracyM ?? null }
      : null

  const geo = evaluateGeofence(punchCoords, { lat: siteLat, lng: siteLng }, GEOFENCE_RADIUS_METERS)
  const actorEmail = typeof auth.token.email === 'string' ? auth.token.email.toLowerCase() : auth.uid

  const result = await db.runTransaction(async (tx) => {
    const existing = await tx.get(ref)
    if (existing.exists) {
      const prev = existing.data() as Record<string, unknown>
      return {
        id: docId,
        visitKey: typeof prev.visitKey === 'string' ? prev.visitKey : data.visitKey,
        eventType: (prev.eventType as TimeEventType) ?? data.eventType,
        clientEventId: data.clientEventId,
        idempotent: true,
        geofenceDistanceM: typeof prev.geofenceDistanceM === 'number' ? prev.geofenceDistanceM : null,
        geofenceFlagged: prev.geofenceFlagged === true,
      }
    }

    tx.create(ref, {
      uid: auth.uid,
      visitKey: data.visitKey,
      source: data.source,
      eventType: data.eventType,
      clientEventId: data.clientEventId,
      deviceAtMs: data.deviceAtMs,
      serverAt: FieldValue.serverTimestamp(),
      lat: data.lat ?? null,
      lng: data.lng ?? null,
      accuracyM: data.accuracyM ?? null,
      geofenceDistanceM: geo.distanceM,
      geofenceFlagged: geo.flagged,
      geofenceReason: data.geofenceReason?.trim() || null,
      siteId: data.siteId ?? null,
      lastChange: {
        actorUid: auth.uid,
        actorEmail,
        actorRole: role,
        source: 'callable:recordTimeEvent',
        reason: data.geofenceReason?.trim() || null,
      },
    })

    return {
      id: docId,
      visitKey: data.visitKey,
      eventType: data.eventType,
      clientEventId: data.clientEventId,
      idempotent: false,
      geofenceDistanceM: geo.distanceM,
      geofenceFlagged: geo.flagged,
    }
  })

  // P3-E59: Derive/upsert native `timesheets/{uid}_{safeVisitKey}` from append-only `timeEvents`.
  if (!result.idempotent && data.eventType !== 'on_the_way') {
    const safeVisitKey = data.visitKey.replace(/[^A-Za-z0-9_-]/g, '_')
    const eventsSnap = await db
      .collection('timeEvents')
      .where('uid', '==', auth.uid)
      .where('visitKey', '==', data.visitKey)
      .get()

    const events: Pick<
      TimeEventRecord,
      'eventType' | 'deviceAtMs' | 'serverAtMs' | 'geofenceFlagged' | 'geofenceReason'
    >[] = eventsSnap.docs.map((d) => {
      const e = d.data() as Record<string, unknown>
      return {
        eventType: (e.eventType as TimeEventType) ?? 'arrive',
        deviceAtMs: typeof e.deviceAtMs === 'number' ? e.deviceAtMs : 0,
        serverAtMs: typeof e.deviceAtMs === 'number' ? e.deviceAtMs : 0,
        geofenceFlagged: e.geofenceFlagged === true,
        geofenceReason: typeof e.geofenceReason === 'string' ? e.geofenceReason : null,
      }
    })

    const derived = deriveNativeTimesheet(auth.uid, data.visitKey, data.source, events)
    await db
      .collection('timesheets')
      .doc(`${auth.uid}_${safeVisitKey}`)
      .set(
        {
          ...derived,
          updatedAt: FieldValue.serverTimestamp(),
          lastChange: {
            actorUid: auth.uid,
            actorEmail,
            actorRole: role,
            source: 'callable:recordTimeEvent',
            reason: null,
          },
        },
        { merge: true },
      )
  }

  // P3-E62: Reactive late-depart cascade check for same-day native visits (never blocks clock-out).
  if (!result.idempotent && data.source === 'native' && data.eventType === 'depart') {
    try {
      const visitId = data.visitKey.startsWith('native:')
        ? data.visitKey.slice('native:'.length)
        : data.visitKey
      const departDate = new Date(data.deviceAtMs)
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: BUSINESS_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      const parts = Object.fromEntries(fmt.formatToParts(departDate).map((p) => [p.type, p.value]))
      const departYmd = `${parts.year}-${parts.month}-${parts.day}`
      const todayYmd = new Intl.DateTimeFormat('en-CA', {
        timeZone: BUSINESS_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())

      // Ignore historical offline queue flushes from previous days
      if (departYmd === todayYmd) {
        const departMinutes = (Number(parts.hour) % 24) * 60 + Number(parts.minute)
        await evaluateAndRecordShiftCascade({
          db,
          sourceVisitId: visitId,
          projectedSourceEndMinutes: departMinutes,
          trigger: 'late_depart',
          actorUid: auth.uid,
          actorEmail,
        })
      }
    } catch {
      // Never fail a cleaner's clock-out punch due to cascade evaluation error
    }
  }

  return result
}

export const recordTimeEvent = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  return handleRecordTimeEvent(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
      : undefined,
    request.data,
    db,
  )
})
