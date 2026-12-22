/**
 * P3-E61 (Wave B2b): Pure Camelo Write-Through, Schedule Drift & Open Shifts Domain.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/writeThrough.ts`
 * by `functions/scripts/sync-shared.cjs`.
 *
 * Hard Operating Rule (ADR-025):
 * - Production defaults to `mode: 'off'`.
 * - `freshnest-dev` ALWAYS forces `'dry_run'` even if `'live'` is configured.
 */

export type WriteThroughMode = 'off' | 'dry_run' | 'live'

export const WRITE_THROUGH_MODES: readonly WriteThroughMode[] = ['off', 'dry_run', 'live']

export interface WriteThroughSettings {
  mode: WriteThroughMode
  updatedAtMs: number | null
  updatedBy: string | null
}

export const DEFAULT_WRITE_THROUGH_SETTINGS: WriteThroughSettings = {
  mode: 'off',
  updatedAtMs: null,
  updatedBy: null,
}

export type VisitCameloSyncStatus = 'not_synced' | 'dry_run' | 'synced' | 'failed'

export interface VisitCameloSyncState {
  status: VisitCameloSyncStatus
  cameloShiftIds: string[]
  lastAttemptAtMs: number | null
  lastError: string | null
}

export interface EffectiveWriteThroughResolution {
  configuredMode: WriteThroughMode
  effectiveMode: WriteThroughMode
  forcedDryRun: boolean
}

/**
 * Resolves the effective Camelo write-through mode for a given Firestore database.
 * `freshnest-dev` can NEVER execute live Camelo shift mutations: `'live'` is always
 * downgraded to `'dry_run'`.
 */
export function resolveEffectiveWriteThroughMode(
  configuredMode: WriteThroughMode,
  databaseId: string,
): EffectiveWriteThroughResolution {
  if (databaseId === 'freshnest-dev' && configuredMode === 'live') {
    return {
      configuredMode,
      effectiveMode: 'dry_run',
      forcedDryRun: true,
    }
  }
  return {
    configuredMode,
    effectiveMode: configuredMode,
    forcedDryRun: false,
  }
}

/**
 * Converts a Toronto local calendar date (`YYYY-MM-DD`) and 24h wall-clock time (`HH:mm`)
 * into an ISO-8601 UTC timestamp, accurately handling EST (-05:00) and EDT (-04:00).
 */
export function torontoLocalToIso(dateYmd: string, hhmm: string): string {
  const [y, m, d] = dateYmd.split('-').map(Number)
  const [hh, mm] = hhmm.split(':').map(Number)
  const desiredUtcWallMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0)

  // Probe the America/Toronto wall-clock time for a UTC guess and adjust by the exact offset.
  let guessMs = desiredUtcWallMs + 5 * 60 * 60 * 1000 // initial EST guess
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(guessMs))

    const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0')
    const pHour = getPart('hour') === 24 ? 0 : getPart('hour')
    const observedWallMs = Date.UTC(
      getPart('year'),
      getPart('month') - 1,
      getPart('day'),
      pHour,
      getPart('minute'),
      0,
      0,
    )
    const diffMs = desiredUtcWallMs - observedWallMs
    if (diffMs === 0) break
    guessMs += diffMs
  }
  return new Date(guessMs).toISOString()
}

/**
 * Extracts a privacy-safe city/area label from a street address for Open Shifts cards
 * so cleaners never see full client street addresses or door codes before claiming.
 */
export function extractOpenShiftArea(address: string | null | undefined): string | null {
  if (!address || !address.trim()) return null
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length >= 2) {
    return parts.slice(1).join(', ')
  }
  return null
}

/** Privacy-minimized Open Shift card returned to eligible cleaners on `/me/week`. */
export interface NativeOpenShiftCard {
  visitId: string
  dateYmd: string
  startTime: string
  endTime: string
  durationMinutes: number
  siteName: string
  area: string | null
  generalNotes: string | null
  isHandoff: boolean
}

export interface DriftNativeVisitInput {
  id: string
  dateYmd: string
  startTime: string
  endTime: string
  status: 'draft' | 'published' | 'cancelled'
  cameloEmployeeIds: string[]
  cameloShiftIds: string[]
}

export interface DriftCameloShiftInput {
  id: string
  dateYmd: string
  startTime: string
  endTime: string
  employeeId: string | null
}

export interface DriftMissingInCamelo {
  visitId: string
  dateYmd: string
  startTime: string
  endTime: string
  employeeId: string
}

export interface DriftExtraInCamelo {
  cameloShiftId: string
  dateYmd: string
  startTime: string
  endTime: string
  employeeId: string | null
}

export interface DriftTimeMismatch {
  visitId: string
  cameloShiftId: string
  dateYmd: string
  nativeStart: string
  nativeEnd: string
  cameloStart: string
  cameloEnd: string
}

export interface ScheduleDriftReport {
  matchedCount: number
  missingInCamelo: DriftMissingInCamelo[]
  extraInCamelo: DriftExtraInCamelo[]
  timeMismatches: DriftTimeMismatch[]
}

/**
 * Compares published native visits against Camelo shifts to detect schedule drift
 * during dual-run before Wave C Camelo retirement.
 */
export function computeScheduleDrift(
  nativeVisits: readonly DriftNativeVisitInput[],
  cameloShifts: readonly DriftCameloShiftInput[],
): ScheduleDriftReport {
  const cameloById = new Map<string, DriftCameloShiftInput>()
  for (const s of cameloShifts) {
    cameloById.set(s.id, s)
  }

  const consumedCameloIds = new Set<string>()
  let matchedCount = 0
  const missingInCamelo: DriftMissingInCamelo[] = []
  const timeMismatches: DriftTimeMismatch[] = []

  const published = nativeVisits.filter((v) => v.status === 'published')

  for (const visit of published) {
    for (const employeeId of visit.cameloEmployeeIds) {
      // 1. Prefer explicit cameloShiftId match for this employee
      let matchedShift: DriftCameloShiftInput | undefined
      for (const sid of visit.cameloShiftIds) {
        if (consumedCameloIds.has(sid)) continue
        const candidate = cameloById.get(sid)
        if (candidate && candidate.employeeId === employeeId) {
          matchedShift = candidate
          break
        }
      }

      // 2. Fallback match by (dateYmd, employeeId, startTime)
      if (!matchedShift) {
        matchedShift = cameloShifts.find(
          (s) =>
            !consumedCameloIds.has(s.id) &&
            s.dateYmd === visit.dateYmd &&
            s.employeeId === employeeId &&
            s.startTime === visit.startTime,
        )
      }

      if (!matchedShift) {
        missingInCamelo.push({
          visitId: visit.id,
          dateYmd: visit.dateYmd,
          startTime: visit.startTime,
          endTime: visit.endTime,
          employeeId,
        })
        continue
      }

      consumedCameloIds.add(matchedShift.id)
      if (
        matchedShift.dateYmd === visit.dateYmd &&
        matchedShift.startTime === visit.startTime &&
        matchedShift.endTime === visit.endTime
      ) {
        matchedCount++
      } else {
        timeMismatches.push({
          visitId: visit.id,
          cameloShiftId: matchedShift.id,
          dateYmd: visit.dateYmd,
          nativeStart: visit.startTime,
          nativeEnd: visit.endTime,
          cameloStart: matchedShift.startTime,
          cameloEnd: matchedShift.endTime,
        })
      }
    }
  }

  const extraInCamelo: DriftExtraInCamelo[] = cameloShifts
    .filter((s) => !consumedCameloIds.has(s.id))
    .map((s) => ({
      cameloShiftId: s.id,
      dateYmd: s.dateYmd,
      startTime: s.startTime,
      endTime: s.endTime,
      employeeId: s.employeeId,
    }))

  return {
    matchedCount,
    missingInCamelo,
    extraInCamelo,
    timeMismatches,
  }
}
