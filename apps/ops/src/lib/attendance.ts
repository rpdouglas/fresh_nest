// Unplanned employee attendance: range calculation, filtering, per-cleaner rollups,
// worked-day absence rates, day-of-week patterns, threshold badges, and formula-safe CSV (P3-E47).
import type {
  AttendanceCoverage,
  AttendanceNotice,
  AttendanceRecord,
  AttendanceScope,
  AttendanceType,
  Timesheet,
} from '../types'
import { notOnCall } from './schedule'
import { TZ, addDays } from './week'

export const ATTENDANCE_TYPES: readonly AttendanceType[] = [
  'sick',
  'family_caregiver',
  'personal',
  'no_show',
  'left_early',
]

export const ATTENDANCE_SCOPES: readonly AttendanceScope[] = ['full_day', 'partial_day']

export const ATTENDANCE_NOTICES: readonly AttendanceNotice[] = [
  'advance',
  'night_before',
  'same_morning',
  'under_2h',
  'none',
]

export const ATTENDANCE_COVERAGES: readonly AttendanceCoverage[] = [
  'covered',
  'solo',
  'rescheduled',
  'cancelled',
  'unneeded',
]

export type AttendanceRangeKey = '30' | '90' | '365' | 'ytd'
export const ATTENDANCE_RANGES: readonly AttendanceRangeKey[] = ['30', '90', '365', 'ytd']

/** Absence rate fetches Camelo timesheets a week at a time; cap at 90 days like Client feedback. */
export const ATTENDANCE_RATE_MAX_DAYS = 90

const DAY_MS = 86_400_000

export interface AttendanceDateWindow {
  from: string
  to: string
  days: number
  canComputeRate: boolean
}

export function attendanceDateRange(today: string, range: AttendanceRangeKey): AttendanceDateWindow {
  const from =
    range === 'ytd'
      ? `${today.slice(0, 4)}-01-01`
      : addDays(today, -(Number(range) - 1))
  const days = Math.max(1, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS) + 1)
  return { from, to: today, days, canComputeRate: days <= ATTENDANCE_RATE_MAX_DAYS }
}

/** 0 = Sunday .. 6 = Saturday, evaluated at UTC noon to avoid timezone/DST drift. */
export function dayOfWeekOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}

export function isShortNotice(notice: AttendanceNotice): boolean {
  return notice === 'under_2h' || notice === 'none'
}

/**
 * Distinct local workdays per employee from Camelo timesheets.
 * Excludes rejected entries, LeaveRequest entries, and On Call entries.
 */
export function countWorkedDays(timesheets: Timesheet[]): Map<string, number> {
  const daysByEmp = new Map<string, Set<string>>()
  for (const t of timesheets as (Timesheet & { referenceObject?: { __typename?: string } | null })[]) {
    if (!t.employee || t.state === 'REJECTED' || t.referenceObject?.__typename === 'LeaveRequest' || !notOnCall(t)) {
      continue
    }
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: t.timezone || TZ }).format(new Date(t.from))
    const set = daysByEmp.get(t.employee.id) ?? new Set<string>()
    set.add(day)
    daysByEmp.set(t.employee.id, set)
  }
  return new Map([...daysByEmp].map(([id, set]) => [id, set.size]))
}

export interface AttendanceFilters {
  employeeId: string
  type: '' | AttendanceType
  notice: '' | AttendanceNotice
  coverage: '' | AttendanceCoverage
  query: string
}

export const NO_ATTENDANCE_FILTERS: AttendanceFilters = {
  employeeId: '',
  type: '',
  notice: '',
  coverage: '',
  query: '',
}

export function filterAttendance(entries: AttendanceRecord[], f: AttendanceFilters): AttendanceRecord[] {
  const q = f.query.trim().toLowerCase()
  return entries.filter((e) => {
    if (f.employeeId && e.employeeId !== f.employeeId) return false
    if (f.type && e.type !== f.type) return false
    if (f.notice && e.notice !== f.notice) return false
    if (f.coverage && e.coverage !== f.coverage) return false
    if (!q) return true
    return [
      e.employeeName,
      e.coveredBy?.name,
      e.note,
      ...e.affectedClients,
    ].some((x) => x?.toLowerCase().includes(q))
  })
}

export type AttendanceThreshold = 'none' | 'watch' | 'flag'

export interface DayPattern {
  /** 0 = Sun .. 6 = Sat */
  dow: number
  count: number
}

export interface CleanerAttendanceRow {
  id: string
  name: string
  total: number
  fullDays: number
  partialDays: number
  sick: number
  familyCaregiver: number
  personal: number
  noShows: number
  leftEarly: number
  shortNotice: number
  coveredForOthers: number
  /** Top recurring days of week (count >= 1, sorted by count desc, Mon..Sun tie-break), up to 3. */
  topDays: DayPattern[]
  workedDays: number | null
  /** total / (workedDays + total), or null when workedDays is unavailable or denominator is 0. */
  absenceRate: number | null
  threshold: AttendanceThreshold
}

const MON_FIRST_ORDER = [6, 0, 1, 2, 3, 4, 5] // maps Sun(0)->6, Mon(1)->0 .. Sat(6)->5

/**
 * Per-cleaner absenteeism & coverage rollup for the active entries.
 * Default threshold rules (P3-E47):
 * - Flag: any no-show in view, OR >= 3 absences in last 30 days, OR >= 5 absences in last 90 days
 * - Watch: >= 2 absences in last 30 days, OR >= 4 absences in last 90 days
 */
export function cleanerAttendanceTotals(
  entries: AttendanceRecord[],
  today: string,
  workedDays: Map<string, number> | null = null,
): CleanerAttendanceRow[] {
  const cutoff30 = addDays(today, -29)
  const cutoff90 = addDays(today, -89)

  interface Acc {
    id: string
    name: string
    total: number
    fullDays: number
    partialDays: number
    sick: number
    familyCaregiver: number
    personal: number
    noShows: number
    leftEarly: number
    shortNotice: number
    coveredForOthers: number
    recent30: number
    recent90: number
    dowCounts: Map<number, number>
  }

  const map = new Map<string, Acc>()
  const ensure = (id: string, name: string): Acc => {
    const existing = map.get(id)
    if (existing) return existing
    const created: Acc = {
      id,
      name,
      total: 0,
      fullDays: 0,
      partialDays: 0,
      sick: 0,
      familyCaregiver: 0,
      personal: 0,
      noShows: 0,
      leftEarly: 0,
      shortNotice: 0,
      coveredForOthers: 0,
      recent30: 0,
      recent90: 0,
      dowCounts: new Map(),
    }
    map.set(id, created)
    return created
  }

  for (const e of entries) {
    const a = ensure(e.employeeId, e.employeeName)
    a.total += 1
    if (e.scope === 'partial_day') a.partialDays += 1
    else a.fullDays += 1

    if (e.type === 'sick') a.sick += 1
    else if (e.type === 'family_caregiver') a.familyCaregiver += 1
    else if (e.type === 'personal') a.personal += 1
    else if (e.type === 'no_show') a.noShows += 1
    else if (e.type === 'left_early') a.leftEarly += 1

    if (isShortNotice(e.notice)) a.shortNotice += 1
    if (e.date >= cutoff30 && e.date <= today) a.recent30 += 1
    if (e.date >= cutoff90 && e.date <= today) a.recent90 += 1

    const dow = dayOfWeekOf(e.date)
    a.dowCounts.set(dow, (a.dowCounts.get(dow) ?? 0) + 1)

    if (e.coverage === 'covered' && e.coveredBy) {
      ensure(e.coveredBy.id, e.coveredBy.name).coveredForOthers += 1
    }
  }

  return [...map.values()]
    .map((a): CleanerAttendanceRow => {
      const topDays: DayPattern[] = [...a.dowCounts.entries()]
        .map(([dow, count]) => ({ dow, count }))
        .sort((x, y) => y.count - x.count || MON_FIRST_ORDER[x.dow] - MON_FIRST_ORDER[y.dow])
        .slice(0, 3)

      const worked = workedDays ? (workedDays.get(a.id) ?? 0) : null
      const denom = worked !== null ? worked + a.total : 0
      const absenceRate = worked !== null && denom > 0 ? a.total / denom : null

      let threshold: AttendanceThreshold = 'none'
      if (a.noShows >= 1 || a.recent30 >= 3 || a.recent90 >= 5) {
        threshold = 'flag'
      } else if (a.recent30 >= 2 || a.recent90 >= 4) {
        threshold = 'watch'
      }

      return {
        id: a.id,
        name: a.name,
        total: a.total,
        fullDays: a.fullDays,
        partialDays: a.partialDays,
        sick: a.sick,
        familyCaregiver: a.familyCaregiver,
        personal: a.personal,
        noShows: a.noShows,
        leftEarly: a.leftEarly,
        shortNotice: a.shortNotice,
        coveredForOthers: a.coveredForOthers,
        topDays,
        workedDays: worked,
        absenceRate,
        threshold,
      }
    })
    .sort((a, b) => b.total - a.total || b.noShows - a.noShows || b.coveredForOthers - a.coveredForOthers || a.name.localeCompare(b.name))
}

export interface AttendanceOverview {
  total: number
  sick: number
  noShows: number
  shortNotice: number
  coveredCount: number
  coverageRate: number | null
}

export function attendanceOverview(entries: AttendanceRecord[]): AttendanceOverview {
  const total = entries.length
  let sick = 0
  let noShows = 0
  let shortNotice = 0
  let coveredCount = 0
  for (const e of entries) {
    if (e.type === 'sick') sick += 1
    if (e.type === 'no_show') noShows += 1
    if (isShortNotice(e.notice)) shortNotice += 1
    if (e.coverage === 'covered') coveredCount += 1
  }
  return {
    total,
    sick,
    noShows,
    shortNotice,
    coveredCount,
    coverageRate: total > 0 ? coveredCount / total : null,
  }
}

export function formatPercent(rate: number | null): string {
  if (rate === null) return '–'
  return `${Math.round(rate * 100)}%`
}

export interface AttendanceCsvLabels {
  headers: [string, string, string, string, string, string, string, string, string, string, string]
  typeLabel: (t: AttendanceType) => string
  scopeLabel: (s: AttendanceScope) => string
  noticeLabel: (n: AttendanceNotice) => string
  coverageLabel: (c: AttendanceCoverage) => string
}

const csvCell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`

export function attendanceCsv(entries: AttendanceRecord[], labels: AttendanceCsvLabels): string {
  const rows = entries.map((e) => [
    e.date,
    e.employeeName,
    labels.typeLabel(e.type),
    labels.scopeLabel(e.scope),
    e.hoursMissed !== null ? String(e.hoursMissed) : '',
    labels.noticeLabel(e.notice),
    labels.coverageLabel(e.coverage),
    e.coveredBy?.name ?? '',
    e.affectedClients.join('; '),
    e.note ?? '',
    e.createdBy,
  ])
  return [labels.headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
