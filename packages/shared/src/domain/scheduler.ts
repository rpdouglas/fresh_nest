/**
 * P3-E60 (Wave B2a): Pure Native Scheduler Validation, Recurring Series & Spotfinder Engine.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/scheduler.ts`
 * by `functions/scripts/sync-shared.cjs`.
 *
 * Hard blocks (NEVER overridable):
 *  - OVERLAP (HOTFIX-08): direct same-day shift overlap
 *  - MIN_DURATION_60M: visit shorter than 60 minutes
 *  - TIME_OFF: approved Ontario ESA time-off covering dateYmd
 *  - BLOCKED_WINDOW: P9 Mike private blocked window (never leaks private label)
 *
 * Advisory warnings (overridable by Lauren/Ryan with logged reason):
 *  - DAILY_MAX_10H (> 600 min/day)
 *  - WEEKLY_OT_44H (> 2640 min/week Ontario OT)
 *  - EARNINGS_CAP (P7 Carla ODSP / P13 Marcus OSAP monthly cap)
 *  - DRIVE_BUFFER (standard 15 min, cleaner transitBufferMinutes, or 30 min Akwesasne/Snye/Cornwall Island bridge override)
 *  - WEEKLY_UNAVAILABLE (cleaner marked weekday unavailable)
 */
import { addCalendarDays, weekBoundsMondayToSunday } from './timeClock'
import { shiftsOverlap, timeToMinutes, extractPostalPrefix, type BlockedWindowLike } from './scheduling'
import { resolveDayAvailability, type TimeOffRequestRecord, type WeeklyAvailabilityDay } from './availability'

export type NativeVisitStatus = 'draft' | 'published' | 'cancelled'
export type SeriesCadence = 'weekly' | 'biweekly' | 'every_4_weeks'
export type SeriesEditScope = 'this_visit' | 'this_and_following' | 'whole_series'

export const SERIES_HORIZON_DAYS = 56 // 8 weeks
export const MIN_SHIFT_DURATION_MINUTES = 60
export const DAILY_MAX_MINUTES = 10 * 60
export const WEEKLY_OT_MINUTES = 44 * 60
export const STANDARD_DRIVE_BUFFER_MINUTES = 15
export const BRIDGE_COMMUTE_BUFFER_MINUTES = 30

export type AssignmentHardBlockCode =
  | 'OVERLAP'
  | 'MIN_DURATION_60M'
  | 'TIME_OFF'
  | 'BLOCKED_WINDOW'
  | 'NO_AUTO_SHIFT'
  | 'CLIENT_LATEST_END'

export type AssignmentWarningCode =
  | 'DAILY_MAX_10H'
  | 'WEEKLY_OT_44H'
  | 'EARNINGS_CAP'
  | 'DRIVE_BUFFER'
  | 'WEEKLY_UNAVAILABLE'

export interface AssignmentIssue {
  code: AssignmentHardBlockCode | AssignmentWarningCode
  severity: 'hard' | 'warning'
  staffUid: string
  staffName: string
  message: string
}

export interface AssignmentValidationResult {
  valid: boolean
  hardBlocks: AssignmentIssue[]
  warnings: AssignmentIssue[]
}

export interface NativeVisitRecord {
  id: string
  clientId: string
  siteId: string
  clientName: string
  siteName: string
  address: string | null
  dateYmd: string
  startTime: string
  endTime: string
  durationMinutes: number
  status: NativeVisitStatus
  assignedUids: string[]
  seriesId: string | null
  notes: string | null
  overrideReason: string | null
  rev: number
  /** P3-E62: lock visit against automatic late-clean cascading. */
  noAutoShift?: boolean
  /** P3-E62: optional hard client finish deadline (`HH:mm`, Toronto), e.g. 15:00 for Airbnb turnovers. */
  latestEndTime?: string | null
  /** P3-E62: preserved original scheduled start/end prior to first cascade shift. */
  originalStartTime?: string | null
  originalEndTime?: string | null
  /** P3-E62: cumulative minutes shifted from originalStartTime. */
  cumulativeShiftMinutes?: number
  /** P3-E62: non-null once client has been notified of a delay (enforces no-whipsaw). */
  clientDelayNotifiedAt?: unknown | null
  /** P3-E62: non-null once an unconfirmed-overrun alert has been raised for this visit. */
  overrunAlertedAt?: unknown | null
}

export interface SchedulerStaffProfile {
  uid: string
  name: string
  role: string
  language: 'en' | 'fr'
  availability?: WeeklyAvailabilityDay[]
  blockedWindows?: BlockedWindowLike[]
  transportMode?: string
  transitBufferMinutes?: number
  monthlyEarningsLimitCents?: number | null
  currentMonthEarningsCents?: number
  currentHourlyRateCents?: number | null
}

export interface ValidateAssignmentInput {
  candidate: {
    visitId?: string | null
    dateYmd: string
    startTime: string
    endTime: string
    address: string | null
    noAutoShift?: boolean
    latestEndTime?: string | null
    isAutoShift?: boolean
  }
  staff: SchedulerStaffProfile
  existingVisits: readonly Pick<
    NativeVisitRecord,
    'id' | 'dateYmd' | 'startTime' | 'endTime' | 'address' | 'status' | 'assignedUids'
  >[]
  approvedTimeOff: readonly Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]
}

const BRIDGE_ZONE_RE = /\b(akwesasne|snye|cornwall\s+island|kawehno:?ke)\b/i

export function isBridgeCommuteAddress(address: string | null | undefined): boolean {
  return typeof address === 'string' && BRIDGE_ZONE_RE.test(address)
}

export function requiredDriveBufferMinutes(
  addressA: string | null | undefined,
  addressB: string | null | undefined,
  staff: Pick<SchedulerStaffProfile, 'transportMode' | 'transitBufferMinutes'>,
): number {
  const fsaA = extractPostalPrefix(addressA ?? '')
  const fsaB = extractPostalPrefix(addressB ?? '')
  const crossesBridge = isBridgeCommuteAddress(addressA) || isBridgeCommuteAddress(addressB)

  if (crossesBridge) {
    return Math.max(BRIDGE_COMMUTE_BUFFER_MINUTES, staff.transitBufferMinutes ?? 0)
  }
  if (fsaA && fsaB && fsaA === fsaB && staff.transportMode !== 'transit') {
    return STANDARD_DRIVE_BUFFER_MINUTES
  }
  if (staff.transportMode === 'transit' && typeof staff.transitBufferMinutes === 'number') {
    return Math.max(STANDARD_DRIVE_BUFFER_MINUTES, staff.transitBufferMinutes)
  }
  return STANDARD_DRIVE_BUFFER_MINUTES
}

function dayOfWeekFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

function overlapsPrivateBlockedWindow(
  dateYmd: string,
  startTime: string,
  endTime: string,
  windows: readonly BlockedWindowLike[] | undefined,
): boolean {
  if (!windows || windows.length === 0) return false
  const dow = dayOfWeekFromYmd(dateYmd)
  for (const w of windows) {
    const matchesDate = w.recurring === false ? w.date === dateYmd : w.dayOfWeek === dow
    if (!matchesDate) continue
    if (shiftsOverlap({ startTime, endTime }, { startTime: w.startTime, endTime: w.endTime })) {
      return true
    }
  }
  return false
}

export function computeDurationMinutes(startTime: string, endTime: string): number {
  return timeToMinutes(endTime) - timeToMinutes(startTime)
}

/**
 * Pure assignment validator shared between `/planner` UI and `functions/src/callable/planner.ts`.
 */
export function validateAssignment(input: ValidateAssignmentInput): AssignmentValidationResult {
  const { candidate, staff, existingVisits, approvedTimeOff } = input
  const hardBlocks: AssignmentIssue[] = []
  const warnings: AssignmentIssue[] = []

  const durationMinutes = computeDurationMinutes(candidate.startTime, candidate.endTime)
  if (durationMinutes < MIN_SHIFT_DURATION_MINUTES) {
    hardBlocks.push({
      code: 'MIN_DURATION_60M',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `Shift duration (${Math.max(0, durationMinutes)} min) is below the 60-minute minimum.`,
    })
  }

  // P3-E62: Client-side lock against automatic cascading
  if (candidate.isAutoShift && candidate.noAutoShift === true) {
    hardBlocks.push({
      code: 'NO_AUTO_SHIFT',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: 'This visit is locked against automatic shifting.',
    })
  }

  // P3-E62: Client-side hard finish deadline (e.g. P6 Gallagher Airbnb 11am-3pm turnover window)
  if (
    candidate.latestEndTime &&
    timeToMinutes(candidate.endTime) > timeToMinutes(candidate.latestEndTime)
  ) {
    hardBlocks.push({
      code: 'CLIENT_LATEST_END',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `Visit end time (${candidate.endTime}) exceeds the client deadline (${candidate.latestEndTime}).`,
    })
  }

  // Approved TIME_OFF (hard block)
  const dayAvail = resolveDayAvailability(candidate.dateYmd, staff.availability, approvedTimeOff)
  if (dayAvail === 'time_off') {
    hardBlocks.push({
      code: 'TIME_OFF',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} has approved time off on ${candidate.dateYmd}.`,
    })
  }

  // P9 Mike private blocked windows (hard block; NEVER exposes private window label)
  if (
    overlapsPrivateBlockedWindow(
      candidate.dateYmd,
      candidate.startTime,
      candidate.endTime,
      staff.blockedWindows,
    )
  ) {
    hardBlocks.push({
      code: 'BLOCKED_WINDOW',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} is unavailable during this time window.`,
    })
  }

  // Filter active visits assigned to this cleaner (excluding the visit being edited)
  const staffVisits = existingVisits.filter(
    (v) =>
      v.status !== 'cancelled' &&
      v.id !== candidate.visitId &&
      v.assignedUids.includes(staff.uid),
  )

  const sameDayVisits = staffVisits.filter((v) => v.dateYmd === candidate.dateYmd)
  const startC = timeToMinutes(candidate.startTime)
  const endC = timeToMinutes(candidate.endTime)

  let hasOverlap = false
  let hasDriveConflict = false
  let dailyMinutes = Math.max(0, durationMinutes)

  for (const existing of sameDayVisits) {
    const startE = timeToMinutes(existing.startTime)
    const endE = timeToMinutes(existing.endTime)
    dailyMinutes += Math.max(0, endE - startE)

    if (shiftsOverlap({ startTime: candidate.startTime, endTime: candidate.endTime }, existing)) {
      hasOverlap = true
      continue
    }

    const buffer = requiredDriveBufferMinutes(candidate.address, existing.address, staff)
    const gap = endC <= startE ? startE - endC : endE <= startC ? startC - endE : 0
    if (gap < buffer) {
      hasDriveConflict = true
    }
  }

  if (hasOverlap) {
    hardBlocks.push({
      code: 'OVERLAP',
      severity: 'hard',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} already has an overlapping visit on ${candidate.dateYmd}.`,
    })
  }

  if (hasDriveConflict) {
    warnings.push({
      code: 'DRIVE_BUFFER',
      severity: 'warning',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `Tight travel buffer between visits for ${staff.name} on ${candidate.dateYmd}.`,
    })
  }

  if (dailyMinutes > DAILY_MAX_MINUTES) {
    warnings.push({
      code: 'DAILY_MAX_10H',
      severity: 'warning',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} would exceed 10 hours on ${candidate.dateYmd} (${(dailyMinutes / 60).toFixed(1)} h).`,
    })
  }

  // Weekly 44h Ontario OT check
  const { weekStartYmd, weekEndYmd } = weekBoundsMondayToSunday(candidate.dateYmd)
  let weeklyMinutes = Math.max(0, durationMinutes)
  for (const v of staffVisits) {
    if (v.dateYmd >= weekStartYmd && v.dateYmd <= weekEndYmd) {
      weeklyMinutes += Math.max(0, computeDurationMinutes(v.startTime, v.endTime))
    }
  }
  if (weeklyMinutes > WEEKLY_OT_MINUTES) {
    warnings.push({
      code: 'WEEKLY_OT_44H',
      severity: 'warning',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} would exceed 44 hours this week (${(weeklyMinutes / 60).toFixed(1)} h).`,
    })
  }

  // ODSP / OSAP monthly earnings cap (P7 Carla / P13 Marcus)
  if (
    typeof staff.monthlyEarningsLimitCents === 'number' &&
    staff.monthlyEarningsLimitCents > 0 &&
    typeof staff.currentHourlyRateCents === 'number' &&
    staff.currentHourlyRateCents > 0 &&
    durationMinutes > 0
  ) {
    const shiftCents = Math.round((durationMinutes / 60) * staff.currentHourlyRateCents)
    const projectedCents = (staff.currentMonthEarningsCents ?? 0) + shiftCents
    if (projectedCents > staff.monthlyEarningsLimitCents) {
      warnings.push({
        code: 'EARNINGS_CAP',
        severity: 'warning',
        staffUid: staff.uid,
        staffName: staff.name,
        message: `${staff.name} would exceed their monthly earnings cap ($${(projectedCents / 100).toFixed(0)} / $${(staff.monthlyEarningsLimitCents / 100).toFixed(0)}).`,
      })
    }
  }

  // Weekly unavailable advisory warning
  if (dayAvail === 'unavailable') {
    warnings.push({
      code: 'WEEKLY_UNAVAILABLE',
      severity: 'warning',
      staffUid: staff.uid,
      staffName: staff.name,
      message: `${staff.name} marked this day as unavailable in weekly availability.`,
    })
  }

  return {
    valid: hardBlocks.length === 0,
    hardBlocks,
    warnings,
  }
}

/**
 * Generates Toronto calendar dates (`YYYY-MM-DD`) for a recurring series over an 8-week horizon.
 */
export function generateSeriesDates(
  startDateYmd: string,
  cadence: SeriesCadence,
  endDateYmd?: string | null,
  horizonDays: number = SERIES_HORIZON_DAYS,
): string[] {
  const stepDays = cadence === 'weekly' ? 7 : cadence === 'biweekly' ? 14 : 28
  const horizonEnd = addCalendarDays(startDateYmd, horizonDays)
  const cap = endDateYmd && endDateYmd < horizonEnd ? endDateYmd : horizonEnd

  const dates: string[] = []
  let cursor = startDateYmd
  while (cursor <= cap) {
    dates.push(cursor)
    cursor = addCalendarDays(cursor, stepDays)
  }
  return dates
}

export interface SpotfinderSlot {
  dateYmd: string
  startTime: string
  endTime: string
  staffUids: string[]
  staffNames: string[]
  warningCount: number
  preferredMatches: number
}

function minutesToHhMm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * "Fit it for me" Spotfinder: finds valid zero-hard-block slots across Mon–Sat (`08:00`–`15:00` start)
 * for `crewSize` (1 or 2) cleaners, ranked by fewest warnings and most preferred-day matches.
 */
export function findSpotfinderSlots(params: {
  weekStartYmd: string
  durationMinutes: number
  crewSize: 1 | 2
  address: string | null
  staffList: readonly SchedulerStaffProfile[]
  existingVisits: readonly Pick<
    NativeVisitRecord,
    'id' | 'dateYmd' | 'startTime' | 'endTime' | 'address' | 'status' | 'assignedUids'
  >[]
  approvedTimeOffByUid: Readonly<Record<string, readonly Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]>>
  maxResults?: number
}): SpotfinderSlot[] {
  const {
    weekStartYmd,
    durationMinutes,
    crewSize,
    address,
    staffList,
    existingVisits,
    approvedTimeOffByUid,
    maxResults = 12,
  } = params

  if (durationMinutes < MIN_SHIFT_DURATION_MINUTES || staffList.length < crewSize) return []

  const results: SpotfinderSlot[] = []

  // Scan Mon–Sat (6 days)
  for (let dayOffset = 0; dayOffset < 6; dayOffset++) {
    const dateYmd = addCalendarDays(weekStartYmd, dayOffset)
    // Start times 08:00 (480) through 15:00 (900) in 30-min steps
    for (let startMin = 480; startMin <= 900; startMin += 30) {
      const startTime = minutesToHhMm(startMin)
      const endTime = minutesToHhMm(startMin + durationMinutes)

      const eligible: Array<{ staff: SchedulerStaffProfile; warnings: number; preferred: boolean }> = []
      for (const s of staffList) {
        const timeOff = approvedTimeOffByUid[s.uid] ?? []
        const res = validateAssignment({
          candidate: { dateYmd, startTime, endTime, address },
          staff: s,
          existingVisits,
          approvedTimeOff: timeOff,
        })
        if (res.valid) {
          const avail = resolveDayAvailability(dateYmd, s.availability, timeOff)
          eligible.push({ staff: s, warnings: res.warnings.length, preferred: avail === 'preferred' })
        }
      }

      if (eligible.length < crewSize) continue

      // Pick best `crewSize` cleaners for this slot (fewest warnings, then preferred)
      eligible.sort((a, b) => a.warnings - b.warnings || Number(b.preferred) - Number(a.preferred))
      const chosen = eligible.slice(0, crewSize)
      results.push({
        dateYmd,
        startTime,
        endTime,
        staffUids: chosen.map((c) => c.staff.uid),
        staffNames: chosen.map((c) => c.staff.name),
        warningCount: chosen.reduce((sum, c) => sum + c.warnings, 0),
        preferredMatches: chosen.filter((c) => c.preferred).length,
      })
    }
  }

  return results
    .sort(
      (a, b) =>
        a.warningCount - b.warningCount ||
        b.preferredMatches - a.preferredMatches ||
        a.dateYmd.localeCompare(b.dateYmd) ||
        a.startTime.localeCompare(b.startTime),
    )
    .slice(0, maxResults)
}
