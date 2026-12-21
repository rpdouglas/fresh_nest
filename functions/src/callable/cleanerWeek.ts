/**
 * P3-E58 (Wave B1b-1): Server-side read-only Cleaner Week callable (`getMyCleanerWeek`).
 *
 * - Reads the authenticated cleaner's shifts from Camelo via `staff/{uid}.cameloEmployeeId`
 *   (strictly read-only; Camelo stays 100% live and untouched).
 * - Enriches shifts with native `sites` + restricted `sites/{id}/private/access` ONLY for
 *   visits on today or tomorrow (Toronto calendar date).
 * - Attaches the cleaner's own `timeEvents` and `visitPhotos` count for each visit.
 */
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import { z } from 'zod'
import { normalizeDatabaseId } from '../shared/agreements'
import { listCameloShiftsForUser, type CameloCallOptions, type CameloUserShiftNode } from '../lib/cameloClient'
import {
  addCalendarDays,
  isAccessNoteWindow,
  weekBoundsMondayToSunday,
  type CleanerAccessNotes,
  type CleanerShiftCard,
  type CleanerWeekResponse,
  type TimeEventRecord,
} from '../shared/timeClock'

const CAMELO_TOKEN = defineSecret('CAMELO_TOKEN')

const NOT_RELEASED_STATES = new Set(['DRAFT', 'READY', 'OPENING', 'REJECTED'])

const GetMyCleanerWeekInput = z.object({
  /** Optional Toronto calendar date `YYYY-MM-DD` anywhere in the desired week (defaults to today). */
  anchorYmd: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

function formatTorontoYmd(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  return 0
}

function isOnCallGroup(name: string | null | undefined): boolean {
  return typeof name === 'string' && /\bon\s*call\b/i.test(name)
}

export interface CleanerWeekDeps {
  db: Firestore
  now?: Date
  cameloToken?: string
  fetchShifts?: (
    userId: string,
    fromIso: string,
    toIso: string,
    opts: CameloCallOptions,
  ) => Promise<CameloUserShiftNode[]>
}

export async function handleGetMyCleanerWeek(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  rawData: unknown,
  deps: CleanerWeekDeps,
): Promise<CleanerWeekResponse> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to view your schedule.')
  }

  const parsed = GetMyCleanerWeekInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid week request.')
  }

  const role = typeof auth.token.role === 'string' ? auth.token.role : null
  if (!role || !['staff', 'supervisor', 'contractor', 'owner', 'manager'].includes(role)) {
    throw new HttpsError('permission-denied', 'Your account does not have staff schedule access.')
  }

  const now = deps.now ?? new Date()
  const todayYmd = formatTorontoYmd(now)
  const tomorrowYmd = addCalendarDays(todayYmd, 1)
  const anchorYmd = parsed.data.anchorYmd ?? todayYmd
  const { weekStartYmd, weekEndYmd } = weekBoundsMondayToSunday(anchorYmd)

  // Read staff doc to find cameloEmployeeId
  const staffSnap = await deps.db.collection('staff').doc(auth.uid).get()
  const staffData = staffSnap.exists ? (staffSnap.data() as Record<string, unknown>) : null
  const cameloEmployeeId =
    typeof staffData?.cameloEmployeeId === 'string' && staffData.cameloEmployeeId.trim()
      ? staffData.cameloEmployeeId.trim()
      : null

  // Wide UTC window covering Toronto weekStart 00:00 through weekEnd 23:59 (EST/EDT safe)
  const fromIso = `${addCalendarDays(weekStartYmd, -1)}T00:00:00.000Z`
  const toIso = `${addCalendarDays(weekEndYmd, 1)}T23:59:59.999Z`

  let rawShifts: CameloUserShiftNode[] = []
  let cameloError: string | null = null

  if (cameloEmployeeId) {
    const token = deps.cameloToken ?? process.env['CAMELO_TOKEN'] ?? ''
    if (!token) {
      cameloError = 'Camelo schedule connection is not configured.'
    } else {
      try {
        const fetcher = deps.fetchShifts ?? listCameloShiftsForUser
        const fetched = await fetcher(cameloEmployeeId, fromIso, toIso, { token })
        rawShifts = fetched
          .filter(
            (s) =>
              s.assignee?.id === cameloEmployeeId &&
              !NOT_RELEASED_STATES.has(String(s.state ?? '').toUpperCase()) &&
              !isOnCallGroup(s.group?.name),
          )
          .filter((s) => {
            const startMs = Date.parse(s.startTime)
            if (Number.isNaN(startMs)) return false
            const ymd = formatTorontoYmd(new Date(startMs))
            return ymd >= weekStartYmd && ymd <= weekEndYmd
          })
          .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
      } catch (err) {
        cameloError = err instanceof Error ? err.message : 'Could not load shifts from Camelo.'
      }
    }
  }

  // Load native sites indexed by cameloSiteId for enrichment
  const siteByCameloId = new Map<
    string,
    { id: string; name: string; address: string | null; lat: number | null; lng: number | null; generalNotes: string | null }
  >()
  if (rawShifts.length > 0) {
    const sitesSnap = await deps.db.collection('sites').get()
    for (const d of sitesSnap.docs) {
      const s = d.data() as Record<string, unknown>
      const cid = typeof s.cameloSiteId === 'string' && s.cameloSiteId.trim() ? s.cameloSiteId.trim() : null
      if (!cid) continue
      siteByCameloId.set(cid, {
        id: d.id,
        name: typeof s.name === 'string' ? s.name : '',
        address: typeof s.address === 'string' && s.address.trim() ? s.address.trim() : null,
        lat: typeof s.geoLat === 'number' && Number.isFinite(s.geoLat) ? s.geoLat : null,
        lng: typeof s.geoLong === 'number' && Number.isFinite(s.geoLong) ? s.geoLong : null,
        generalNotes: typeof s.generalNotes === 'string' && s.generalNotes.trim() ? s.generalNotes.trim() : null,
      })
    }
  }

  // Load cleaner's own timeEvents and visitPhotos for these visitKeys
  const visitKeys = rawShifts.map((s) => `camelo:${s.id}`)
  const eventsByVisit = new Map<string, TimeEventRecord[]>()
  const photoCountByVisit = new Map<string, number>()

  if (visitKeys.length > 0) {
    const [eventsSnap, photosSnap] = await Promise.all([
      deps.db.collection('timeEvents').where('uid', '==', auth.uid).get(),
      deps.db.collection('visitPhotos').where('uid', '==', auth.uid).get(),
    ])
    const visitKeySet = new Set(visitKeys)

    for (const d of eventsSnap.docs) {
      const e = d.data() as Record<string, unknown>
      const vk = typeof e.visitKey === 'string' ? e.visitKey : ''
      if (!visitKeySet.has(vk)) continue
      const list = eventsByVisit.get(vk) ?? []
      list.push({
        id: d.id,
        uid: auth.uid,
        visitKey: vk,
        source: e.source === 'native' ? 'native' : 'camelo',
        eventType: (e.eventType as TimeEventRecord['eventType']) ?? 'arrive',
        clientEventId: typeof e.clientEventId === 'string' ? e.clientEventId : d.id,
        deviceAtMs: toMs(e.deviceAtMs),
        serverAtMs: toMs(e.serverAt),
        lat: typeof e.lat === 'number' ? e.lat : null,
        lng: typeof e.lng === 'number' ? e.lng : null,
        accuracyM: typeof e.accuracyM === 'number' ? e.accuracyM : null,
        geofenceDistanceM: typeof e.geofenceDistanceM === 'number' ? e.geofenceDistanceM : null,
        geofenceFlagged: e.geofenceFlagged === true,
        geofenceReason: typeof e.geofenceReason === 'string' ? e.geofenceReason : null,
        siteId: typeof e.siteId === 'string' ? e.siteId : null,
      })
      eventsByVisit.set(vk, list)
    }

    for (const d of photosSnap.docs) {
      const p = d.data() as Record<string, unknown>
      const vk = typeof p.visitKey === 'string' ? p.visitKey : ''
      if (!visitKeySet.has(vk)) continue
      photoCountByVisit.set(vk, (photoCountByVisit.get(vk) ?? 0) + 1)
    }
  }

  // Enrich private access notes ONLY for shifts in today/tomorrow Toronto window
  const accessCache = new Map<string, CleanerAccessNotes | null>()
  async function loadPrivateAccess(siteId: string): Promise<CleanerAccessNotes | null> {
    if (accessCache.has(siteId)) return accessCache.get(siteId) ?? null
    const snap = await deps.db.collection('sites').doc(siteId).collection('private').doc('access').get()
    if (!snap.exists) {
      accessCache.set(siteId, null)
      return null
    }
    const a = snap.data() as Record<string, unknown>
    const notes: CleanerAccessNotes = {
      doorCode: typeof a.doorCode === 'string' && a.doorCode.trim() ? a.doorCode.trim() : null,
      alarmCode: typeof a.alarmCode === 'string' && a.alarmCode.trim() ? a.alarmCode.trim() : null,
      lockboxNote: typeof a.lockboxNote === 'string' && a.lockboxNote.trim() ? a.lockboxNote.trim() : null,
      keyLocation: typeof a.keyLocation === 'string' && a.keyLocation.trim() ? a.keyLocation.trim() : null,
    }
    const hasAny = Boolean(notes.doorCode || notes.alarmCode || notes.lockboxNote || notes.keyLocation)
    const value = hasAny ? notes : null
    accessCache.set(siteId, value)
    return value
  }

  const shifts: CleanerShiftCard[] = []
  for (const s of rawShifts) {
    const startAtMs = Date.parse(s.startTime)
    const endAtMs = Date.parse(s.endTime)
    const dateYmd = formatTorontoYmd(new Date(startAtMs))
    const visitKey = `camelo:${s.id}`
    const nativeSite = s.jobSite?.id ? siteByCameloId.get(s.jobSite.id) : undefined
    const accessWindowOpen = isAccessNoteWindow(dateYmd, todayYmd, tomorrowYmd)
    const accessNotes =
      accessWindowOpen && nativeSite ? await loadPrivateAccess(nativeSite.id) : null

    const generalNotesParts = [
      nativeSite?.generalNotes,
      typeof s.jobSite?.note === 'string' && s.jobSite.note.trim() ? s.jobSite.note.trim() : null,
      typeof s.note === 'string' && s.note.trim() ? s.note.trim() : null,
    ].filter((v): v is string => Boolean(v))

    shifts.push({
      visitKey,
      source: 'camelo',
      dateYmd,
      startAtMs,
      endAtMs: Number.isNaN(endAtMs) ? startAtMs : endAtMs,
      clientName: (s.client?.name ?? s.jobSite?.name ?? '').trim() || 'Client',
      siteName: (nativeSite?.name || s.jobSite?.name || s.client?.name || '').trim() || 'Site',
      address: nativeSite?.address ?? (s.jobSite?.address?.trim() || null),
      siteId: nativeSite?.id ?? null,
      siteLat: nativeSite?.lat ?? (typeof s.jobSite?.geoLat === 'number' ? s.jobSite.geoLat : null),
      siteLng: nativeSite?.lng ?? (typeof s.jobSite?.geoLong === 'number' ? s.jobSite.geoLong : null),
      generalNotes: generalNotesParts.length > 0 ? [...new Set(generalNotesParts)].join('\n') : null,
      accessNotes,
      accessWindowOpen,
      teammates: (s.shiftPartners ?? [])
        .map((p) => (p.assignee?.name ?? '').trim())
        .filter((n) => n.length > 0),
      events: (eventsByVisit.get(visitKey) ?? []).sort((a, b) => a.deviceAtMs - b.deviceAtMs),
      photoCount: photoCountByVisit.get(visitKey) ?? 0,
    })
  }

  return {
    weekStartYmd,
    weekEndYmd,
    todayYmd,
    tomorrowYmd,
    linkedToCamelo: Boolean(cameloEmployeeId),
    cameloError,
    shifts,
  }
}

export const getMyCleanerWeek = onCall(
  { region: 'us-central1', secrets: [CAMELO_TOKEN] },
  async (request) => {
    const raw = (request.data ?? {}) as { databaseId?: string }
    const db = getFirestore(normalizeDatabaseId(raw.databaseId))
    return handleGetMyCleanerWeek(
      request.auth
        ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
        : undefined,
      request.data,
      { db, cameloToken: CAMELO_TOKEN.value() },
    )
  },
)
