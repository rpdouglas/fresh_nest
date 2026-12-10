import type { AttendanceRecord, ReviewResponse, ReviewSheet, ReviewShift } from '../types'
import type { ReviewRow } from './review'
import { localDay } from './review'
import { formatTime, notOnCall } from './schedule'
import { TZ } from './week'

export interface NamedRef {
  id: string
  name: string
}

export interface PartnerDuplicateTarget {
  partnerShift: ReviewShift
  employeeId: string
  employeeName: string
  sourceSheet: ReviewSheet
  sourceEmployeeName: string
  from: string
  to: string
  position: NamedRef | null
  client: NamedRef | null
  site: NamedRef | null
  /** 'confirm' jumps straight to the 2-click Confirm banner; 'form' opens TimesForm pre-filled. */
  mode: 'confirm' | 'form'
  formNotice: string | null
  absence: AttendanceRecord | null
  absenceWarning: string | null
}

export interface PartnerDuplicateContext {
  shiftMap: Map<string, ReviewShift>
  activeSheetsByShift: Map<string, ReviewSheet[]>
  coveredShiftIds: Set<string>
  attendanceByPersonDay: Map<string, AttendanceRecord>
  teamSpreadMinutes: number
}

const ms = (iso: string) => Date.parse(iso)
const roundMin = (diffMs: number) => Math.round(diffMs / 60_000)

function sheetEndMs(t: ReviewSheet): number {
  return t.to ? ms(t.to) : ms(t.from) + Math.max(1, t.totalDuration ?? 0) * 60_000
}

function overlapMs(t: ReviewSheet, s: ReviewShift): number {
  return Math.min(sheetEndMs(t), ms(s.endTime)) - Math.max(ms(t.from), ms(s.startTime))
}

function isActiveWorkSheet(t: ReviewSheet): boolean {
  return t.state !== 'REJECTED' && t.referenceObject?.__typename !== 'LeaveRequest' && notOnCall(t)
}

function namedRef(
  primary: { id?: string | null; name?: string | null } | null | undefined,
  fallback?: { id?: string | null; name?: string | null } | null,
): NamedRef | null {
  if (primary?.id) return { id: primary.id, name: primary.name?.trim() || 'Unnamed' }
  if (fallback?.id) return { id: fallback.id, name: fallback.name?.trim() || 'Unnamed' }
  return null
}

function statePriority(state: string): number {
  switch (state.toUpperCase()) {
    case 'PROCESSED':
      return 4
    case 'APPROVED':
      return 3
    case 'SUBMITTED':
      return 2
    case 'DRAFT':
      return 1
    default:
      return 0
  }
}

export function formatAbsenceWarning(record: AttendanceRecord): string {
  const scopeLabel = record.scope === 'partial_day' ? 'partial-day' : 'full-day'
  const typeLabel = record.type.replace(/_/g, ' ')
  return `${record.employeeName} has a ${scopeLabel} absence (${typeLabel}) logged on ${record.date} in Attendance — confirm they worked this shift before adding.`
}

/**
 * Indexes shifts, active (linked + overlap-matched) timesheets, and P3-E47 attendance records
 * once per pay period render so both upper and lower tables in ReviewView query in O(1).
 */
export function buildPartnerDuplicateContext(
  data: ReviewResponse,
  attendanceRecords: readonly AttendanceRecord[] = [],
  teamSpreadMinutes = 5,
): PartnerDuplicateContext {
  const shiftMap = new Map<string, ReviewShift>()
  const shiftsByAssignee = new Map<string, ReviewShift[]>()
  for (const s of [...data.shifts, ...data.otherShifts]) {
    shiftMap.set(s.id, s)
    if (!s.assignee?.id || !notOnCall(s)) continue
    const list = shiftsByAssignee.get(s.assignee.id)
    if (list) list.push(s)
    else shiftsByAssignee.set(s.assignee.id, [s])
  }

  const activeSheetsByShift = new Map<string, ReviewSheet[]>()
  const coveredShiftIds = new Set<string>()

  for (const t of data.timesheets) {
    if (!isActiveWorkSheet(t)) continue
    const directId = t.referenceObject?.shiftId?.trim() || null
    let targetShiftId: string | null = directId && shiftMap.has(directId) ? directId : null

    if (!targetShiftId && !directId && t.employee?.id) {
      const candidates = (shiftsByAssignee.get(t.employee.id) ?? []).filter((s) => overlapMs(t, s) > 0)
      if (candidates.length > 0) {
        candidates.sort((a, b) => overlapMs(t, b) - overlapMs(t, a) || ms(a.startTime) - ms(b.startTime) || a.id.localeCompare(b.id))
        targetShiftId = candidates[0].id
      }
    }

    if (targetShiftId) {
      coveredShiftIds.add(targetShiftId)
      const list = activeSheetsByShift.get(targetShiftId)
      if (list) list.push(t)
      else activeSheetsByShift.set(targetShiftId, [t])
    }

    // Any overlapping active timesheet for that employee also marks overlapping shifts covered
    // so we never offer a Duplicate button when an employee already has an overlapping punch/draft.
    if (t.employee?.id) {
      for (const s of shiftsByAssignee.get(t.employee.id) ?? []) {
        if (overlapMs(t, s) > 0) coveredShiftIds.add(s.id)
      }
    }
  }

  const attendanceByPersonDay = new Map<string, AttendanceRecord>()
  for (const r of attendanceRecords) {
    if (r.removedAt != null) continue
    attendanceByPersonDay.set(`${r.employeeId}|${r.date}`, r)
  }

  return { shiftMap, activeSheetsByShift, coveredShiftIds, attendanceByPersonDay, teamSpreadMinutes }
}

/** Connected assigned non-On-Call partner shifts on the same visit (excluding `startShift` itself). */
function visitPartnerShifts(startShift: ReviewShift, shiftMap: ReadonlyMap<string, ReviewShift>): ReviewShift[] {
  const visited = new Set<string>([startShift.id])
  const queue: string[] = [startShift.id]
  const partners: ReviewShift[] = []

  while (queue.length > 0) {
    const curId = queue.shift()!
    const cur = shiftMap.get(curId)
    if (!cur) continue
    for (const p of cur.shiftPartners ?? []) {
      if (!p.assignee?.id || visited.has(p.id)) continue
      const ps = shiftMap.get(p.id)
      if (!ps || !ps.assignee?.id || !notOnCall(ps)) continue
      visited.add(ps.id)
      queue.push(ps.id)
      partners.push(ps)
    }
  }

  return partners.sort(
    (a, b) => (a.assignee?.name ?? '').localeCompare(b.assignee?.name ?? '') || a.id.localeCompare(b.id),
  )
}

function lookupAbsence(
  employeeId: string,
  partnerShift: ReviewShift,
  sourceSheet: ReviewSheet,
  attendanceByPersonDay: ReadonlyMap<string, AttendanceRecord>,
): AttendanceRecord | null {
  const shiftDate = localDay(partnerShift.startTime, partnerShift.timezone)
  const hitShiftDay = attendanceByPersonDay.get(`${employeeId}|${shiftDate}`)
  if (hitShiftDay) return hitShiftDay
  const sheetDate = localDay(sourceSheet.from, sourceSheet.timezone)
  return attendanceByPersonDay.get(`${employeeId}|${sheetDate}`) ?? null
}

function buildTarget(opts: {
  partnerShift: ReviewShift
  sourceShift: ReviewShift
  sourceSheet: ReviewSheet
  mode: 'confirm' | 'form'
  formNotice: string | null
  attendanceByPersonDay: ReadonlyMap<string, AttendanceRecord>
}): PartnerDuplicateTarget {
  const { partnerShift, sourceSheet, mode, formNotice, attendanceByPersonDay } = opts
  const employeeId = partnerShift.assignee!.id
  const employeeName = partnerShift.assignee?.name?.trim() || 'Partner'
  const sourceEmployeeName = sourceSheet.employee?.name?.trim() || 'partner'
  const absence = lookupAbsence(employeeId, partnerShift, sourceSheet, attendanceByPersonDay)
  return {
    partnerShift,
    employeeId,
    employeeName,
    sourceSheet,
    sourceEmployeeName,
    from: sourceSheet.from,
    to: sourceSheet.to!,
    position: namedRef(partnerShift.group, sourceSheet.group),
    client: namedRef(partnerShift.client, sourceSheet.client),
    site: namedRef(partnerShift.jobSite, sourceSheet.jobSite),
    mode,
    formNotice,
    absence,
    absenceWarning: absence ? formatAbsenceWarning(absence) : null,
  }
}

/**
 * Upper "To approve" table: for a completed unapproved row, returns one duplication target
 * per scheduled partner on the visit who currently has zero active linked or overlapping timesheets.
 */
export function findMissingPartnersForRow(row: ReviewRow, ctx: PartnerDuplicateContext): PartnerDuplicateTarget[] {
  const sourceSheet = row.sheet
  const sourceShift = row.shift
  if (!sourceShift || !notOnCall(sourceShift)) return []
  if (!sourceSheet.to || !isActiveWorkSheet(sourceSheet)) return []

  const partners = visitPartnerShifts(sourceShift, ctx.shiftMap)
  const out: PartnerDuplicateTarget[] = []

  for (const ps of partners) {
    if (!ps.assignee?.id || ps.assignee.id === sourceSheet.employee?.id) continue
    if (ctx.coveredShiftIds.has(ps.id)) continue

    const sameSchedule = ms(ps.startTime) === ms(sourceShift.startTime) && ms(ps.endTime) === ms(sourceShift.endTime)
    const employeeName = ps.assignee.name?.trim() || 'Partner'
    const sourceEmployeeName = sourceSheet.employee?.name?.trim() || 'partner'
    const formNotice = sameSchedule
      ? null
      : `${employeeName} was scheduled ${formatTime(ps.startTime, ps.timezone || TZ)} – ${formatTime(ps.endTime, ps.timezone || TZ)} (staggered from ${sourceEmployeeName}'s ${formatTime(sourceShift.startTime, sourceShift.timezone || TZ)} – ${formatTime(sourceShift.endTime, sourceShift.timezone || TZ)}). Check the start and end times before reviewing.`

    out.push(
      buildTarget({
        partnerShift: ps,
        sourceShift,
        sourceSheet,
        mode: sameSchedule ? 'confirm' : 'form',
        formNotice,
        attendanceByPersonDay: ctx.attendanceByPersonDay,
      }),
    )
  }

  return out
}

/**
 * Lower "Scheduled but no timesheet" table: for an uncovered finished shift, finds a completed
 * active partner timesheet on the same visit (including already-approved partners).
 */
export function findPartnerDuplicateForMissingShift(
  missingShift: ReviewShift,
  ctx: PartnerDuplicateContext,
): PartnerDuplicateTarget | null {
  if (!missingShift.assignee?.id || !notOnCall(missingShift)) return null
  if (ctx.coveredShiftIds.has(missingShift.id)) return null

  const partners = visitPartnerShifts(missingShift, ctx.shiftMap)
  if (partners.length === 0) return null

  const completed: { shift: ReviewShift; sheet: ReviewSheet; sameSchedule: boolean }[] = []
  for (const ps of partners) {
    const sheets = (ctx.activeSheetsByShift.get(ps.id) ?? []).filter((t) => !!t.to && isActiveWorkSheet(t))
    // Skip ambiguous split-timesheet partners if another clean single-sheet partner exists; only use single completed sheet
    if (sheets.length !== 1) continue
    const sameSchedule = ms(ps.startTime) === ms(missingShift.startTime) && ms(ps.endTime) === ms(missingShift.endTime)
    completed.push({ shift: ps, sheet: sheets[0], sameSchedule })
  }

  if (completed.length === 0) return null

  completed.sort(
    (a, b) =>
      Number(b.sameSchedule) - Number(a.sameSchedule) ||
      statePriority(b.sheet.state) - statePriority(a.sheet.state) ||
      a.sheet.id.localeCompare(b.sheet.id),
  )

  const primary = completed[0]
  const employeeName = missingShift.assignee.name?.trim() || 'Partner'
  const sourceEmployeeName = primary.sheet.employee?.name?.trim() || 'partner'

  // Check if 2+ completed partners with matching schedule disagree by more than teamSpreadMinutes
  const comparisonPool = completed.some((c) => c.sameSchedule) ? completed.filter((c) => c.sameSchedule) : completed
  let maxSpreadMin = 0
  if (comparisonPool.length >= 2) {
    const froms = comparisonPool.map((c) => ms(c.sheet.from))
    const tos = comparisonPool.map((c) => ms(c.sheet.to!))
    maxSpreadMin = Math.max(roundMin(Math.max(...froms) - Math.min(...froms)), roundMin(Math.max(...tos) - Math.min(...tos)))
  }

  let mode: 'confirm' | 'form' = 'confirm'
  let formNotice: string | null = null

  if (!primary.sameSchedule) {
    mode = 'form'
    formNotice = `${employeeName} was scheduled ${formatTime(missingShift.startTime, missingShift.timezone || TZ)} – ${formatTime(missingShift.endTime, missingShift.timezone || TZ)} (staggered from ${sourceEmployeeName}'s ${formatTime(primary.shift.startTime, primary.shift.timezone || TZ)} – ${formatTime(primary.shift.endTime, primary.shift.timezone || TZ)}). Check the start and end times before reviewing.`
  } else if (comparisonPool.length >= 2 && maxSpreadMin > ctx.teamSpreadMinutes) {
    mode = 'form'
    formNotice = `Partners on this visit clocked different times (${maxSpreadMin} min apart). Pre-filled from ${sourceEmployeeName}'s timesheet — check the start and end times before reviewing.`
  }

  return buildTarget({
    partnerShift: missingShift,
    sourceShift: primary.shift,
    sourceSheet: primary.sheet,
    mode,
    formNotice,
    attendanceByPersonDay: ctx.attendanceByPersonDay,
  })
}
