/**
 * P3-E58 (Wave B1b-1): Pure Cleaner Workspace, Native Time Clock & Visit Photos Domain.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/timeClock.ts`
 * by `functions/scripts/sync-shared.cjs`.
 */

export const GEOFENCE_RADIUS_METERS = 250

export type TimeEventType =
  | 'on_the_way'
  | 'arrive'
  | 'depart'
  | 'break_start'
  | 'break_end'
  | 'correction'

export const TIME_EVENT_TYPES: readonly TimeEventType[] = [
  'on_the_way',
  'arrive',
  'depart',
  'break_start',
  'break_end',
  'correction',
]

export type VisitPhotoCategory = 'before' | 'after' | 'issue'

export const VISIT_PHOTO_CATEGORIES: readonly VisitPhotoCategory[] = ['before', 'after', 'issue']

export type VisitClockStatus =
  | 'not_started'
  | 'on_the_way'
  | 'clocked_in'
  | 'on_break'
  | 'clocked_out'

export interface GeoCoords {
  lat: number
  lng: number
  accuracyM?: number | null
}

export interface GeofenceEvaluation {
  distanceM: number | null
  flagged: boolean
  reasonRequired: boolean
}

export interface TimeEventRecord {
  id: string
  uid: string
  visitKey: string
  source: 'camelo' | 'native'
  eventType: TimeEventType
  clientEventId: string
  deviceAtMs: number
  serverAtMs: number
  lat: number | null
  lng: number | null
  accuracyM: number | null
  geofenceDistanceM: number | null
  geofenceFlagged: boolean
  geofenceReason: string | null
  siteId: string | null
}

export interface VisitPhotoRecord {
  photoId: string
  visitKey: string
  uid: string
  staffName: string
  category: VisitPhotoCategory
  caption: string | null
  storagePath: string
  capturedAtMs: number
  uploadedAtMs: number
}

export interface CleanerAccessNotes {
  doorCode: string | null
  alarmCode: string | null
  lockboxNote: string | null
  keyLocation: string | null
}

export interface CleanerShiftCard {
  /** Stable key: `camelo:${shiftId}` or `native:${visitId}`. */
  visitKey: string
  source: 'camelo' | 'native'
  /** Toronto calendar date `YYYY-MM-DD`. */
  dateYmd: string
  /** UTC epoch ms. */
  startAtMs: number
  /** UTC epoch ms. */
  endAtMs: number
  clientName: string
  siteName: string
  address: string | null
  siteId: string | null
  siteLat: number | null
  siteLng: number | null
  generalNotes: string | null
  /** Populated ONLY for today or tomorrow (Toronto date) when native private access exists. */
  accessNotes: CleanerAccessNotes | null
  /** True when the shift falls in the today/tomorrow reveal window. */
  accessWindowOpen: boolean
  teammates: string[]
  events: TimeEventRecord[]
  photoCount: number
}

export interface CleanerWeekResponse {
  weekStartYmd: string
  weekEndYmd: string
  todayYmd: string
  tomorrowYmd: string
  linkedToCamelo: boolean
  cameloError: string | null
  shifts: CleanerShiftCard[]
}

export interface VisitClockDerivedState {
  status: VisitClockStatus
  arrivedAtMs: number | null
  departedAtMs: number | null
  workedMinutes: number
  breakMinutes: number
  canMarkOnTheWay: boolean
  canClockIn: boolean
  canClockOut: boolean
  canStartBreak: boolean
  canEndBreak: boolean
}

const EARTH_RADIUS_M = 6_371_000

/**
 * Great-circle distance in meters between two WGS84 coordinates, rounded to nearest meter.
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(EARTH_RADIUS_M * c)
}

/**
 * Flag-only geofence evaluation (never blocks punches).
 * Flags when GPS is unavailable or when distance from known site coords exceeds `radiusM` (default 250m).
 */
export function evaluateGeofence(
  punchCoords: GeoCoords | null | undefined,
  siteCoords: { lat: number | null; lng: number | null } | null | undefined,
  radiusM: number = GEOFENCE_RADIUS_METERS,
): GeofenceEvaluation {
  const hasSite =
    siteCoords != null &&
    typeof siteCoords.lat === 'number' &&
    Number.isFinite(siteCoords.lat) &&
    typeof siteCoords.lng === 'number' &&
    Number.isFinite(siteCoords.lng)

  const hasPunch =
    punchCoords != null &&
    typeof punchCoords.lat === 'number' &&
    Number.isFinite(punchCoords.lat) &&
    typeof punchCoords.lng === 'number' &&
    Number.isFinite(punchCoords.lng)

  if (!hasSite) {
    // Site has no coordinates yet: cannot evaluate geofence distance, do not false-flag.
    return { distanceM: null, flagged: false, reasonRequired: false }
  }
  if (!hasPunch) {
    return { distanceM: null, flagged: true, reasonRequired: true }
  }
  const distanceM = haversineMeters(punchCoords.lat, punchCoords.lng, siteCoords.lat!, siteCoords.lng!)
  const flagged = distanceM > radiusM
  return { distanceM, flagged, reasonRequired: flagged }
}

/**
 * True ONLY when `shiftDateYmd` is today or tomorrow in Toronto calendar time.
 * Enforces P3-E58 restricted access code reveal window.
 */
export function isAccessNoteWindow(
  shiftDateYmd: string,
  todayYmd: string,
  tomorrowYmd: string,
): boolean {
  return shiftDateYmd === todayYmd || shiftDateYmd === tomorrowYmd
}

/**
 * Adds `days` to a `YYYY-MM-DD` calendar date string without timezone drift.
 */
export function addCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const yyyy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Returns the Monday (`weekStartYmd`) and Sunday (`weekEndYmd`) containing `anchorYmd`.
 */
export function weekBoundsMondayToSunday(anchorYmd: string): {
  weekStartYmd: string
  weekEndYmd: string
} {
  const [y, m, d] = anchorYmd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const dow = dt.getUTCDay() // 0 = Sun, 1 = Mon, ...
  const offsetToMon = dow === 0 ? -6 : 1 - dow
  const weekStartYmd = addCalendarDays(anchorYmd, offsetToMon)
  const weekEndYmd = addCalendarDays(weekStartYmd, 6)
  return { weekStartYmd, weekEndYmd }
}

/**
 * Derives current cleaner clock status and allowed next actions from append-only `timeEvents`.
 */
export function deriveVisitClockState(
  events: readonly Pick<TimeEventRecord, 'eventType' | 'deviceAtMs' | 'serverAtMs'>[],
): VisitClockDerivedState {
  const ordered = [...events].sort((a, b) => {
    const aMs = a.deviceAtMs || a.serverAtMs
    const bMs = b.deviceAtMs || b.serverAtMs
    return aMs - bMs
  })

  let status: VisitClockStatus = 'not_started'
  let arrivedAtMs: number | null = null
  let departedAtMs: number | null = null
  let breakStartedAtMs: number | null = null
  let breakTotalMs = 0

  for (const ev of ordered) {
    const ts = ev.deviceAtMs || ev.serverAtMs
    switch (ev.eventType) {
      case 'on_the_way':
        if (status === 'not_started') status = 'on_the_way'
        break
      case 'arrive':
        if (arrivedAtMs === null) arrivedAtMs = ts
        status = 'clocked_in'
        break
      case 'break_start':
        if (status === 'clocked_in') {
          breakStartedAtMs = ts
          status = 'on_break'
        }
        break
      case 'break_end':
        if (status === 'on_break' && breakStartedAtMs !== null) {
          breakTotalMs += Math.max(0, ts - breakStartedAtMs)
          breakStartedAtMs = null
          status = 'clocked_in'
        }
        break
      case 'depart':
        if (breakStartedAtMs !== null) {
          breakTotalMs += Math.max(0, ts - breakStartedAtMs)
          breakStartedAtMs = null
        }
        departedAtMs = ts
        status = 'clocked_out'
        break
      case 'correction':
        break
    }
  }

  const breakMinutes = Math.round(breakTotalMs / 60_000)
  const workedMinutes =
    arrivedAtMs !== null && departedAtMs !== null
      ? Math.max(0, Math.round((departedAtMs - arrivedAtMs - breakTotalMs) / 60_000))
      : 0

  return {
    status,
    arrivedAtMs,
    departedAtMs,
    workedMinutes,
    breakMinutes,
    canMarkOnTheWay: status === 'not_started',
    canClockIn: status === 'not_started' || status === 'on_the_way',
    canClockOut: status === 'clocked_in' || status === 'on_break',
    canStartBreak: status === 'clocked_in',
    canEndBreak: status === 'on_break',
  }
}

export interface DerivedNativeTimesheet {
  uid: string
  visitKey: string
  source: 'camelo' | 'native'
  status: 'open' | 'submitted'
  arrivedAtMs: number | null
  departedAtMs: number | null
  breakMinutes: number
  workedMinutes: number
  geofenceFlagged: boolean
  geofenceReasons: string[]
  eventCount: number
}

/**
 * P3-E59: Pure derivation of a native `timesheets/{uid}_{safeVisitKey}` summary from append-only `timeEvents`.
 */
export function deriveNativeTimesheet(
  uid: string,
  visitKey: string,
  source: 'camelo' | 'native',
  events: readonly Pick<
    TimeEventRecord,
    'eventType' | 'deviceAtMs' | 'serverAtMs' | 'geofenceFlagged' | 'geofenceReason'
  >[],
): DerivedNativeTimesheet {
  const state = deriveVisitClockState(events)
  const geofenceFlagged = events.some((e) => e.geofenceFlagged)
  const geofenceReasons = [
    ...new Set(
      events
        .map((e) => (typeof e.geofenceReason === 'string' ? e.geofenceReason.trim() : ''))
        .filter((r) => r.length > 0),
    ),
  ]

  return {
    uid,
    visitKey,
    source,
    status: state.status === 'clocked_out' ? 'submitted' : 'open',
    arrivedAtMs: state.arrivedAtMs,
    departedAtMs: state.departedAtMs,
    breakMinutes: state.breakMinutes,
    workedMinutes: state.workedMinutes,
    geofenceFlagged,
    geofenceReasons,
    eventCount: events.length,
  }
}
