/**
 * P3-E48: Automated Timesheet Approval — Pure Rule Engine.
 *
 * Single source of truth shared between `apps/ops` (via `@freshnest/shared`) and
 * `functions-ops` (synced into `functions-ops/src/shared/autoApprove.ts` and guarded
 * by a byte-for-byte parity test in `functions-ops/src/core.test.ts`).
 *
 * Rules (Owner-approved 2026-12-09):
 *  - Scheduled time window (±scheduleToleranceMinutes, default 15):
 *      |actualStart - scheduledStart| <= tol
 *      AND |actualEnd - scheduledEnd| <= tol
 *      AND |actualDuration - scheduledDuration| <= tol
 *  - Multi-cleaner team window (±teamSpreadMinutes, default 5):
 *      All scheduled partners must have a completed linked timesheet.
 *      Partners sharing the same scheduled start must clock in within ±spread (max - min <= spread).
 *      Partners sharing the same scheduled end must clock out within ±spread (max - min <= spread).
 *      Staggered shifts compare whichever boundary matches on the schedule and check staggered
 *      boundaries against each cleaner's own ±scheduleToleranceMinutes window.
 *      Already-approved partners still participate in the timestamp comparison.
 *      Whole-visit hold: if any unapproved partner on the visit is flagged, all unapproved
 *      timesheets on that visit are held together.
 *  - Hard stops & policy guards:
 *      Unmatched / overlap-guessed shift (direct TimeCard shiftId link required),
 *      hand-entered entry (referenceObject.__typename === 'TimeCard' required),
 *      open / still clocked in, REJECTED, PROCESSED, LeaveRequest, On Call,
 *      >12h entry, overlapping timesheets for the same cleaner, split/multiple
 *      timesheets on the same shift, incomplete checklists (<100%), and any human
 *      note or non-system Camelo comment (referenceObject.note or !systemGenerated comment).
 */

export type AutoApproveMode = 'off' | 'dry_run' | 'live'

export interface AutoApproveSettings {
  mode: AutoApproveMode
  scheduleToleranceMinutes: number
  teamSpreadMinutes: number
  coolOffMinutes: number
  /** Epoch ms when mode entered 'live' (non-retroactive cutoff); null when never enabled or off/dry_run. */
  liveEnabledAt: number | null
  updatedAt: number | null
  updatedBy: string | null
}

export interface AutoApproveRunItem {
  timesheetId: string
  employee: string | null
  clientName: string
  sheetFrom: string
  minutes: number
  status: 'approved' | 'would_approve' | 'failed'
  message?: string | null
}

export interface AutoApproveLastRun {
  at: number
  mode: 'dry_run' | 'live'
  periodStart: string
  scannedCount: number
  eligibleCount: number
  approvedCount: number
  heldCount: number
  failedCount: number
  error: string | null
  items: AutoApproveRunItem[]
}

export const AUTO_APPROVE_ACTOR_EMAIL = 'auto-approve@system'
export const AUTO_APPROVE_ACTION = 'auto-approve'
export const AUTO_APPROVE_LONG_ENTRY_MINUTES = 12 * 60

export const DEFAULT_AUTO_APPROVE_SETTINGS: Readonly<AutoApproveSettings> = {
  mode: 'off',
  scheduleToleranceMinutes: 15,
  teamSpreadMinutes: 5,
  coolOffMinutes: 60,
  liveEnabledAt: null,
  updatedAt: null,
  updatedBy: null,
}

export const AUTO_APPROVE_BOUNDS = {
  scheduleToleranceMinutes: { min: 5, max: 60 },
  teamSpreadMinutes: { min: 1, max: 30 },
  coolOffMinutes: { min: 0, max: 240 },
} as const

export function normalizeAutoApproveSettings(raw?: Partial<Record<keyof AutoApproveSettings, unknown>> | null): AutoApproveSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUTO_APPROVE_SETTINGS }
  const mode: AutoApproveMode = raw.mode === 'dry_run' || raw.mode === 'live' ? raw.mode : 'off'
  const num = (val: unknown, fallback: number, min: number, max: number): number =>
    typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max ? val : fallback

  return {
    mode,
    scheduleToleranceMinutes: num(
      raw.scheduleToleranceMinutes,
      DEFAULT_AUTO_APPROVE_SETTINGS.scheduleToleranceMinutes,
      AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.min,
      AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.max,
    ),
    teamSpreadMinutes: num(
      raw.teamSpreadMinutes,
      DEFAULT_AUTO_APPROVE_SETTINGS.teamSpreadMinutes,
      AUTO_APPROVE_BOUNDS.teamSpreadMinutes.min,
      AUTO_APPROVE_BOUNDS.teamSpreadMinutes.max,
    ),
    coolOffMinutes: num(
      raw.coolOffMinutes,
      DEFAULT_AUTO_APPROVE_SETTINGS.coolOffMinutes,
      AUTO_APPROVE_BOUNDS.coolOffMinutes.min,
      AUTO_APPROVE_BOUNDS.coolOffMinutes.max,
    ),
    liveEnabledAt: typeof raw.liveEnabledAt === 'number' && Number.isFinite(raw.liveEnabledAt) ? raw.liveEnabledAt : null,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : null,
    updatedBy: typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? raw.updatedBy.trim() : null,
  }
}

export interface AutoApproveSheetInput {
  id: string
  state: string
  from: string
  to: string | null
  totalDuration: number | null
  timezone: string | null
  comments?: number
  employee: { id: string; name: string | null } | null
  group: { id?: string; name: string | null } | null
  client: { id: string; name: string | null } | null
  jobSite: { id?: string; name: string | null } | null
  referenceObject?: { __typename?: string | null; shiftId?: string | null; note?: string | null } | null
}

export interface AutoApproveShiftInput {
  id: string
  startTime: string
  endTime: string
  timezone: string | null
  breakDuration: number | null
  client: { id: string; name: string | null } | null
  assignee: { id: string; name: string | null } | null
  jobSite: { id?: string; name: string | null } | null
  group: { id?: string; name: string | null } | null
  checklistAssignments?: { completionPercentage: number | null; checklist: { name: string | null } | null }[] | null
  shiftPartners?: { id: string; assignee: { id: string; name: string | null } | null }[] | null
}

export type HoldReasonCode =
  | 'processed'
  | 'rejected'
  | 'leave'
  | 'on_call'
  | 'open'
  | 'long_entry'
  | 'overlap_timesheet'
  | 'hand_entered'
  | 'unlinked_shift'
  | 'split_shift'
  | 'incomplete_checklist'
  | 'has_note'
  | 'notes_loading'
  | 'start_variance'
  | 'end_variance'
  | 'duration_variance'
  | 'partner_missing'
  | 'team_start_spread'
  | 'team_end_spread'
  | 'partner_flagged'
  | 'cool_off'
  | 'before_live_cutoff'

export interface HoldReason {
  code: HoldReasonCode
  label: string
}

export interface AutoApproveRowResult {
  timesheetId: string
  eligible: boolean
  reasons: HoldReason[]
  shiftId: string | null
  partnerCount: number
  startDiffMinutes: number | null
  endDiffMinutes: number | null
  durationDiffMinutes: number | null
  completedAtMs: number | null
}

export interface AutoApproveEvaluation {
  byId: Map<string, AutoApproveRowResult>
  eligibleIds: string[]
  heldIds: string[]
}

export interface EvaluateAutoApproveInput {
  timesheets: readonly AutoApproveSheetInput[]
  shifts: readonly AutoApproveShiftInput[]
  otherShifts?: readonly AutoApproveShiftInput[]
  settings: Pick<AutoApproveSettings, 'scheduleToleranceMinutes' | 'teamSpreadMinutes' | 'coolOffMinutes' | 'liveEnabledAt'>
  /** Timesheet IDs confirmed to have at least one non-system (`!systemGenerated`) Camelo comment. */
  humanCommentIds?: ReadonlySet<string>
  /** Timesheet IDs whose Camelo comments are still being loaded in the UI (conservatively held). */
  commentsLoadingIds?: ReadonlySet<string>
  /** Current epoch ms (required when enforceCoolOff is true). */
  now?: number
  /** Enforce cool-off delay after max(shift.endTime, sheet.to). True for background runs; false for 1-click UI. */
  enforceCoolOff?: boolean
  /** Epoch ms floor for completed visits (used in Live background runs: settings.liveEnabledAt). */
  minCompletedAfterMs?: number | null
}

const ON_CALL_RE = /\bon[\s-]?call\b/i
const isOnCallGroup = (name: string | null | undefined) => !!name && ON_CALL_RE.test(name.trim())

const ms = (iso: string) => Date.parse(iso)
const roundMin = (diffMs: number) => Math.round(diffMs / 60_000)
const signedMin = (n: number) => `${n > 0 ? '+' : ''}${n}m`

function hasIncompleteChecklist(
  assignments: { completionPercentage: number | null; checklist: { name: string | null } | null }[] | null | undefined,
): boolean {
  if (!assignments || assignments.length === 0) return false
  const map = new Map<string, number | null>()
  for (const a of assignments) {
    const name = a.checklist?.name?.trim() || 'Checklist'
    const curr = map.get(name)
    if (curr === undefined) {
      map.set(name, a.completionPercentage)
    } else if (a.completionPercentage != null && (curr == null || a.completionPercentage > curr)) {
      map.set(name, a.completionPercentage)
    }
  }
  for (const pct of map.values()) {
    if (pct == null || pct < 100) return true
  }
  return false
}

function scheduledWorkMinutes(s: { startTime: string; endTime: string; breakDuration: number | null }): number {
  return Math.max(0, roundMin(ms(s.endTime) - ms(s.startTime)) - (s.breakDuration ?? 0))
}

function sheetEndMs(t: Pick<AutoApproveSheetInput, 'from' | 'to' | 'totalDuration'>): number {
  return t.to ? ms(t.to) : ms(t.from) + Math.max(1, t.totalDuration ?? 0) * 60_000
}

function sheetShiftOverlapMs(
  t: Pick<AutoApproveSheetInput, 'from' | 'to' | 'totalDuration'>,
  s: Pick<AutoApproveShiftInput, 'startTime' | 'endTime'>,
): number {
  return Math.min(sheetEndMs(t), ms(s.endTime)) - Math.max(ms(t.from), ms(s.startTime))
}

function findOverlappingSheetIds(timesheets: readonly AutoApproveSheetInput[]): Set<string> {
  const byPerson = new Map<string, AutoApproveSheetInput[]>()
  for (const t of timesheets) {
    if (!t.employee?.id || t.state === 'REJECTED' || t.referenceObject?.__typename === 'LeaveRequest') continue
    const list = byPerson.get(t.employee.id)
    if (list) list.push(t)
    else byPerson.set(t.employee.id, [t])
  }
  const overlapping = new Set<string>()
  for (const list of byPerson.values()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => ms(a.from) - ms(b.from))
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]
      if (!a.to) continue
      const aEnd = ms(a.to)
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]
        if (ms(b.from) < aEnd) {
          overlapping.add(a.id)
          overlapping.add(b.id)
        }
      }
    }
  }
  return overlapping
}

/**
 * Evaluates every unapproved timesheet in the period against P3-E48 auto-approval rules.
 * Already-approved timesheets are not included in `byId`, `eligibleIds`, or `heldIds`,
 * but ARE considered when checking cleaner overlaps and multi-cleaner partner timestamps.
 */
export function evaluateAutoApprove(input: EvaluateAutoApproveInput): AutoApproveEvaluation {
  const {
    timesheets,
    shifts,
    otherShifts = [],
    settings,
    humanCommentIds,
    commentsLoadingIds,
    now,
    enforceCoolOff = false,
    minCompletedAfterMs = null,
  } = input

  const shiftMap = new Map<string, AutoApproveShiftInput>()
  for (const s of [...shifts, ...otherShifts]) {
    shiftMap.set(s.id, s)
  }

  const overlappingIds = findOverlappingSheetIds(timesheets)

  // Active (non-rejected, non-leave) timesheets grouped by Camelo's direct shiftId link.
  // Includes APPROVED timesheets so already-approved partners still participate in ±5 min checks.
  const activeSheetsByShift = new Map<string, AutoApproveSheetInput[]>()
  for (const t of timesheets) {
    if (t.state === 'REJECTED' || t.referenceObject?.__typename === 'LeaveRequest') continue
    const sid = t.referenceObject?.shiftId?.trim()
    if (!sid) continue
    const list = activeSheetsByShift.get(sid)
    if (list) list.push(t)
    else activeSheetsByShift.set(sid, [t])
  }

  const byId = new Map<string, AutoApproveRowResult>()
  const addReason = (row: AutoApproveRowResult, code: HoldReasonCode, label: string) => {
    if (!row.reasons.some((r) => r.code === code && r.label === label)) {
      row.reasons.push({ code, label })
    }
  }

  const unapproved = timesheets.filter((t) => t.state !== 'APPROVED')

  // Pass 1: individual timesheet checks
  for (const t of unapproved) {
    const linkedShiftId = t.referenceObject?.shiftId?.trim() || null
    const shift = linkedShiftId ? (shiftMap.get(linkedShiftId) ?? null) : null
    const partnerIds = shift
      ? (shift.shiftPartners ?? []).filter((p) => p.id !== shift.id && !!p.assignee).map((p) => p.id)
      : []

    const row: AutoApproveRowResult = {
      timesheetId: t.id,
      eligible: false,
      reasons: [],
      shiftId: shift?.id ?? null,
      partnerCount: partnerIds.length,
      startDiffMinutes: null,
      endDiffMinutes: null,
      durationDiffMinutes: null,
      completedAtMs: null,
    }
    byId.set(t.id, row)

    if (t.state === 'PROCESSED') addReason(row, 'processed', 'Already processed')
    if (t.state === 'REJECTED') addReason(row, 'rejected', 'Rejected entry')
    if (t.referenceObject?.__typename === 'LeaveRequest') addReason(row, 'leave', 'Leave request')
    if (isOnCallGroup(t.group?.name) || (shift && isOnCallGroup(shift.group?.name))) {
      addReason(row, 'on_call', 'On Call shift')
    }
    if (!t.to) addReason(row, 'open', 'Still clocked in')
    if ((t.totalDuration ?? 0) > AUTO_APPROVE_LONG_ENTRY_MINUTES) {
      addReason(row, 'long_entry', 'Over 12 hours')
    }
    if (overlappingIds.has(t.id)) {
      addReason(row, 'overlap_timesheet', 'Overlaps another timesheet')
    }
    if (t.referenceObject?.__typename !== 'TimeCard') {
      addReason(row, 'hand_entered', 'Entered by hand')
    }
    if (!shift) {
      addReason(row, 'unlinked_shift', 'No linked shift')
    } else {
      const linkedForShift = activeSheetsByShift.get(shift.id) ?? []
      if (linkedForShift.length > 1) {
        addReason(row, 'split_shift', 'Multiple timesheets on shift')
      }
      if (hasIncompleteChecklist(shift.checklistAssignments)) {
        addReason(row, 'incomplete_checklist', 'Incomplete checklist')
      }
    }

    const hasCardNote = !!(t.referenceObject?.note && t.referenceObject.note.trim())
    const hasHumanComment = !!humanCommentIds?.has(t.id)
    if (hasCardNote || hasHumanComment) {
      addReason(row, 'has_note', 'Has cleaner/office note')
    } else if (commentsLoadingIds?.has(t.id)) {
      addReason(row, 'notes_loading', 'Checking notes…')
    }

    if (shift && t.to) {
      const startDiff = roundMin(ms(t.from) - ms(shift.startTime))
      const endDiff = roundMin(ms(t.to) - ms(shift.endTime))
      const schedMin = scheduledWorkMinutes(shift)
      const actualMin = t.totalDuration ?? Math.max(0, roundMin(ms(t.to) - ms(t.from)))
      const durDiff = actualMin - schedMin

      row.startDiffMinutes = startDiff
      row.endDiffMinutes = endDiff
      row.durationDiffMinutes = durDiff
      row.completedAtMs = Math.max(ms(shift.endTime), ms(t.to))

      const tol = settings.scheduleToleranceMinutes
      if (Math.abs(startDiff) > tol) {
        addReason(row, 'start_variance', `Start ${signedMin(startDiff)}`)
      }
      if (Math.abs(endDiff) > tol) {
        addReason(row, 'end_variance', `End ${signedMin(endDiff)}`)
      }
      if (Math.abs(durDiff) > tol) {
        addReason(row, 'duration_variance', `Duration ${signedMin(durDiff)}`)
      }

      if (minCompletedAfterMs != null && row.completedAtMs <= minCompletedAfterMs) {
        addReason(row, 'before_live_cutoff', 'Before Live cutoff')
      }
      if (enforceCoolOff && now != null && settings.coolOffMinutes > 0) {
        const readyAt = row.completedAtMs + settings.coolOffMinutes * 60_000
        if (now < readyAt) {
          const left = Math.max(1, Math.ceil((readyAt - now) / 60_000))
          addReason(row, 'cool_off', `Cool-off (${left}m left)`)
        }
      }
    }
  }

  // Pass 2: multi-cleaner visit checks (connected partner shift components).
  // Unlike Pass 1 (which strictly requires a direct TimeCard shiftId for a sheet itself to auto-approve),
  // Pass 2 also maps unlinked active sheets (e.g. a duplicated partner draft created via draftTimesheet)
  // to the overlapping non-On-Call shift of that employee with greatest overlap:
  //  - while unapproved, that draft holds the visit under whole-visit hold ("Partner held: Name");
  //  - once manually approved by the office, it satisfies partner coverage and ±teamSpreadMinutes checks.
  const shiftsByAssignee = new Map<string, AutoApproveShiftInput[]>()
  for (const s of shiftMap.values()) {
    if (!s.assignee?.id || isOnCallGroup(s.group?.name)) continue
    const list = shiftsByAssignee.get(s.assignee.id)
    if (list) list.push(s)
    else shiftsByAssignee.set(s.assignee.id, [s])
  }

  const partnerSheetsByShift = new Map<string, AutoApproveSheetInput[]>()
  const effectiveShiftBySheetId = new Map<string, string>()
  for (const t of timesheets) {
    if (t.state === 'REJECTED' || t.referenceObject?.__typename === 'LeaveRequest' || isOnCallGroup(t.group?.name)) {
      continue
    }
    let targetShiftId = t.referenceObject?.shiftId?.trim() || null
    if (!targetShiftId && t.employee?.id) {
      const candidates = (shiftsByAssignee.get(t.employee.id) ?? []).filter((s) => sheetShiftOverlapMs(t, s) > 0)
      if (candidates.length > 0) {
        candidates.sort(
          (a, b) =>
            sheetShiftOverlapMs(t, b) - sheetShiftOverlapMs(t, a) ||
            ms(a.startTime) - ms(b.startTime) ||
            a.id.localeCompare(b.id),
        )
        targetShiftId = candidates[0].id
      }
    }
    if (!targetShiftId) continue
    effectiveShiftBySheetId.set(t.id, targetShiftId)
    const list = partnerSheetsByShift.get(targetShiftId)
    if (list) list.push(t)
    else partnerSheetsByShift.set(targetShiftId, [t])
  }

  const visitedShiftIds = new Set<string>()
  const unapprovedByShift = new Map<string, AutoApproveSheetInput[]>()
  for (const t of unapproved) {
    const sid = effectiveShiftBySheetId.get(t.id)
    if (!sid || !shiftMap.has(sid)) continue
    const list = unapprovedByShift.get(sid)
    if (list) list.push(t)
    else unapprovedByShift.set(sid, [t])
  }

  for (const startShiftId of unapprovedByShift.keys()) {
    if (visitedShiftIds.has(startShiftId)) continue
    const startShift = shiftMap.get(startShiftId)
    if (!startShift || isOnCallGroup(startShift.group?.name)) continue

    // BFS across shiftPartners to find the complete multi-cleaner visit
    const visitShiftIds: string[] = []
    const queue: string[] = [startShiftId]
    visitedShiftIds.add(startShiftId)
    let missingPartnerFromMap = false

    while (queue.length > 0) {
      const curId = queue.shift()!
      visitShiftIds.push(curId)
      const cur = shiftMap.get(curId)
      if (!cur) continue
      for (const p of cur.shiftPartners ?? []) {
        if (!p.assignee || p.id === curId) continue
        if (!shiftMap.has(p.id)) {
          missingPartnerFromMap = true
          continue
        }
        if (!visitedShiftIds.has(p.id)) {
          const ps = shiftMap.get(p.id)!
          if (!isOnCallGroup(ps.group?.name)) {
            visitedShiftIds.add(p.id)
            queue.push(p.id)
          }
        }
      }
    }

    if (visitShiftIds.length < 2 && !missingPartnerFromMap) continue

    const visitUnapprovedSheets: AutoApproveSheetInput[] = []
    for (const sid of visitShiftIds) {
      for (const s of unapprovedByShift.get(sid) ?? []) visitUnapprovedSheets.push(s)
    }
    if (visitUnapprovedSheets.length === 0) continue

    // Update partnerCount on each unapproved row in the visit
    const partnerCount = Math.max(1, visitShiftIds.length - 1 + (missingPartnerFromMap ? 1 : 0))
    for (const s of visitUnapprovedSheets) {
      const row = byId.get(s.id)
      if (row) row.partnerCount = partnerCount
    }

    if (missingPartnerFromMap) {
      for (const s of visitUnapprovedSheets) {
        const row = byId.get(s.id)!
        addReason(row, 'partner_missing', 'Partner shift outside period')
      }
      continue
    }

    // 2a. Verify every scheduled partner has exactly one completed timesheet (linked or overlap-matched)
    const partnerCompleted = new Map<string, { shift: AutoApproveShiftInput; sheet: AutoApproveSheetInput }>()
    const missingPartnerNames: { shiftId: string; label: string }[] = []

    for (const sid of visitShiftIds) {
      const shift = shiftMap.get(sid)!
      const linked = partnerSheetsByShift.get(sid) ?? []
      const name = shift.assignee?.name?.trim() || 'Partner'
      if (linked.length === 0) {
        missingPartnerNames.push({ shiftId: sid, label: `Waiting for ${name}'s timesheet` })
      } else if (linked.length > 1) {
        missingPartnerNames.push({ shiftId: sid, label: `${name} has multiple timesheets` })
      } else if (!linked[0].to) {
        missingPartnerNames.push({ shiftId: sid, label: `${name} still clocked in` })
      } else {
        partnerCompleted.set(sid, { shift, sheet: linked[0] })
      }
    }

    if (missingPartnerNames.length > 0) {
      for (const s of visitUnapprovedSheets) {
        const row = byId.get(s.id)!
        const ownShiftId = effectiveShiftBySheetId.get(s.id) ?? row.shiftId
        const others = missingPartnerNames.filter((m) => m.shiftId !== ownShiftId)
        if (others.length > 0) {
          addReason(row, 'partner_missing', others[0].label)
        }
      }
    } else {
      // 2b. Compare clock-in spread among partners sharing the same scheduled startTime,
      // and clock-out spread among partners sharing the same scheduled endTime.
      const entries = [...partnerCompleted.values()]
      const bySchedStart = new Map<number, typeof entries>()
      const bySchedEnd = new Map<number, typeof entries>()

      for (const item of entries) {
        const st = ms(item.shift.startTime)
        const et = ms(item.shift.endTime)
        const sl = bySchedStart.get(st)
        if (sl) sl.push(item)
        else bySchedStart.set(st, [item])
        const el = bySchedEnd.get(et)
        if (el) el.push(item)
        else bySchedEnd.set(et, [item])
      }

      const spreadLimit = settings.teamSpreadMinutes

      for (const group of bySchedStart.values()) {
        if (group.length < 2) continue
        const froms = group.map((g) => ms(g.sheet.from))
        const spreadMin = roundMin(Math.max(...froms) - Math.min(...froms))
        if (spreadMin > spreadLimit) {
          for (const g of group) {
            const row = byId.get(g.sheet.id)
            if (row) addReason(row, 'team_start_spread', `Team clock-in spread ${spreadMin}m`)
          }
        }
      }

      for (const group of bySchedEnd.values()) {
        if (group.length < 2) continue
        const tos = group.map((g) => ms(g.sheet.to!))
        const spreadMin = roundMin(Math.max(...tos) - Math.min(...tos))
        if (spreadMin > spreadLimit) {
          for (const g of group) {
            const row = byId.get(g.sheet.id)
            if (row) addReason(row, 'team_end_spread', `Team clock-out spread ${spreadMin}m`)
          }
        }
      }
    }

    // 2c. Whole-visit hold: if ANY unapproved partner on the visit is flagged, hold all unapproved partners.
    const flaggedPartners = visitUnapprovedSheets
      .map((s) => ({ sheet: s, row: byId.get(s.id)! }))
      .filter(({ row }) => row.reasons.length > 0)

    if (flaggedPartners.length > 0) {
      for (const s of visitUnapprovedSheets) {
        const row = byId.get(s.id)!
        if (row.reasons.length === 0) {
          const partnerName = flaggedPartners[0].sheet.employee?.name?.trim() || 'partner'
          addReason(row, 'partner_flagged', `Partner held: ${partnerName}`)
        }
      }
    }
  }

  const eligibleIds: string[] = []
  const heldIds: string[] = []
  for (const t of unapproved) {
    const row = byId.get(t.id)!
    row.eligible = row.reasons.length === 0
    if (row.eligible) eligibleIds.push(t.id)
    else heldIds.push(t.id)
  }

  return { byId, eligibleIds, heldIds }
}

/**
 * Returns unapproved timesheet IDs that have `comments > 0` and passed all non-comment checks
 * (i.e. are currently eligible on a first pass without humanCommentIds). Used by the background
 * runner to avoid fetching Camelo comments for timesheets that are already held for other reasons.
 */
export function candidateIdsNeedingCommentCheck(
  timesheets: readonly AutoApproveSheetInput[],
  firstPass: AutoApproveEvaluation,
): string[] {
  const sheetById = new Map(timesheets.map((t) => [t.id, t]))
  return firstPass.eligibleIds.filter((id) => (sheetById.get(id)?.comments ?? 0) > 0)
}
