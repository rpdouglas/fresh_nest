/**
 * P3-E59 (Wave B1b-2, W1-4): Pure Four-State Availability & Ontario ESA Time-Off Domain.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/availability.ts`
 * by `functions/scripts/sync-shared.cjs`.
 */

export type AvailabilityState = 'available' | 'preferred' | 'unavailable' | 'time_off'
export type EditableAvailabilityState = 'available' | 'preferred' | 'unavailable'

export const EDITABLE_AVAILABILITY_STATES: readonly EditableAvailabilityState[] = [
  'available',
  'preferred',
  'unavailable',
]

export type OntarioLeaveType =
  | 'vacation'
  | 'sick'
  | 'family_responsibility'
  | 'personal'
  | 'unpaid'

export const ONTARIO_LEAVE_TYPES: readonly OntarioLeaveType[] = [
  'vacation',
  'sick',
  'family_responsibility',
  'personal',
  'unpaid',
]

export type TimeOffStatus = 'pending' | 'approved' | 'declined' | 'cancelled'

export interface WeeklyAvailabilityDay {
  /** 0 = Sunday .. 6 = Saturday */
  dayOfWeek: 0 | 1 | 2 | 3 | 4 | 5 | 6
  state: EditableAvailabilityState
  startTime?: string | null
  endTime?: string | null
}

export interface TimeOffRequestRecord {
  id: string
  uid: string
  staffName: string
  staffLanguage: 'en' | 'fr'
  startDateYmd: string
  endDateYmd: string
  leaveType: OntarioLeaveType
  note: string | null
  status: TimeOffStatus
  createdAtMs: number
  reviewedAtMs: number | null
  reviewedBy: string | null
  officeNote: string | null
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/

/** Default Mon–Fri available, Sat–Sun unavailable template for unconfigured staff. */
export function defaultWeeklyAvailability(): WeeklyAvailabilityDay[] {
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((dayOfWeek) => ({
    dayOfWeek,
    state: dayOfWeek === 0 || dayOfWeek === 6 ? 'unavailable' : 'available',
    startTime: null,
    endTime: null,
  }))
}

export function isValidDateRangeYmd(startDateYmd: string, endDateYmd: string): boolean {
  if (!YMD_RE.test(startDateYmd) || !YMD_RE.test(endDateYmd)) return false
  return startDateYmd <= endDateYmd
}

export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd
}

/**
 * Resolves a staff member's effective four-state availability on a Toronto calendar date `YYYY-MM-DD`.
 * Approved time-off always takes precedence; P9 Mike's private `blockedWindows` are never exposed
 * with labels (only treated as unavailable when a full-day block exists).
 */
export function resolveDayAvailability(
  dateYmd: string,
  weekly: readonly WeeklyAvailabilityDay[] | null | undefined,
  approvedTimeOff: readonly Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[],
): AvailabilityState {
  const onLeave = approvedTimeOff.some(
    (r) => r.status === 'approved' && r.startDateYmd <= dateYmd && dateYmd <= r.endDateYmd,
  )
  if (onLeave) return 'time_off'

  const [y, m, d] = dateYmd.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const match = (weekly ?? []).find((w) => w.dayOfWeek === dow)
  return match?.state ?? 'available'
}
