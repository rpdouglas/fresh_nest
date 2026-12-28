/**
 * P3-E62: Pure Late-Clean Shift Cascade Engine.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/shiftCascade.ts`
 * by `functions/scripts/sync-shared.cjs`.
 *
 * Rules (confirmed via `/grill-me`, 2026-12-28):
 *  - Operates on native `visits` only.
 *  - Absorbs extra slack between visits first; NEVER compresses required drive,
 *    transit (P8 Jasmine), or 30-min Akwesasne/Snye bridge (P15 Daniel) buffers.
 *  - Rounds shifted start/end times up to configurable increments (default 5 min),
 *    preserving visit `durationMinutes`.
 *  - Tracks `cumulativeShiftMinutes` from `originalStartTime` (preserving audit history).
 *  - Hard constraints (`NO_AUTO_SHIFT`, `CLIENT_LATEST_END`, `OVERLAP`, `TIME_OFF`,
 *    `BLOCKED_WINDOW` — including P14 Sylvie's 2:30 PM cutoff and P9 Mike's private windows)
 *    NEVER override: halt the cascade at that visit and escalate to Lauren/Ryan.
 *  - Multi-cleaner teams (`assignedUids.length > 1`): shift the whole visit only if EVERY
 *    assigned cleaner passes constraint checks; otherwise halt & escalate.
 *  - No-whipsaw: never auto-pull a visit earlier once shifted / client-notified.
 *  - Hybrid autonomy: `<= maxMinutes` cumulative + zero blocks -> `auto_apply` in
 *    `hybrid_auto` mode; `> maxMinutes` or `propose_only` -> `proposed`; any block -> `escalated`.
 */
import type { AutoShiftMode } from './policy'
import type { TimeOffRequestRecord } from './availability'
import { timeToMinutes } from './scheduling'
import {
  requiredDriveBufferMinutes,
  validateAssignment,
  type AssignmentHardBlockCode,
  type NativeVisitRecord,
  type SchedulerStaffProfile,
} from './scheduler'

export type ShiftCascadeTrigger = 'cleaner_eta' | 'late_depart' | 'unconfirmed_overrun'

export type ShiftCascadeStatus =
  | 'pending_undo'
  | 'applied'
  | 'proposed'
  | 'escalated'
  | 'undone'
  | 'dismissed'

export interface CascadeAffectedVisit {
  visitId: string
  clientId: string
  siteId: string
  clientName: string
  siteName: string
  dateYmd: string
  assignedUids: string[]
  previousStartTime: string
  previousEndTime: string
  newStartTime: string
  newEndTime: string
  originalStartTime: string
  originalEndTime: string
  shiftDeltaMinutes: number
  cumulativeShiftMinutes: number
  clientNotifyEligible: boolean
}

export interface CascadeBlockedVisit {
  visitId: string
  clientName: string
  siteName: string
  assignedUids: string[]
  reasonCode: AssignmentHardBlockCode
  message: string
}

export interface ShiftCascadeConfig {
  maxMinutes: number
  clientNotifyMinMinutes: number
  roundingMinutes: number
}

export const DEFAULT_SHIFT_CASCADE_CONFIG: Readonly<ShiftCascadeConfig> = {
  maxMinutes: 30,
  clientNotifyMinMinutes: 15,
  roundingMinutes: 5,
}

export interface PlanShiftCascadeInput {
  mode: AutoShiftMode
  sourceVisit: NativeVisitRecord
  /** Projected or actual end time of the source visit in minutes since 00:00 Toronto. */
  projectedSourceEndMinutes: number
  /** All active (non-cancelled) visits on `sourceVisit.dateYmd`. */
  sameDayVisits: readonly NativeVisitRecord[]
  /** Optional full-week visits for accurate weekly OT checks (defaults to `sameDayVisits`). */
  allWeekVisits?: readonly NativeVisitRecord[]
  staffByUid: Readonly<Record<string, SchedulerStaffProfile>>
  approvedTimeOffByUid: Readonly<
    Record<string, readonly Pick<TimeOffRequestRecord, 'startDateYmd' | 'endDateYmd' | 'status'>[]>
  >
  config?: Partial<ShiftCascadeConfig>
}

export interface ShiftCascadePlan {
  outcome: 'no_change' | 'auto_apply' | 'proposed' | 'escalated'
  sourceVisitId: string
  dateYmd: string
  projectedSourceEndTime: string
  affectedVisits: CascadeAffectedVisit[]
  blockedVisits: CascadeBlockedVisit[]
}

const MAX_DAY_MINUTES = 23 * 60 + 59

export function roundUpToIncrement(minutes: number, increment: number): number {
  const step = Math.max(1, Math.floor(increment))
  return Math.ceil(minutes / step) * step
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(MAX_DAY_MINUTES, Math.round(totalMinutes)))
  const hh = Math.floor(clamped / 60)
  const mm = clamped % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

interface QueueNode {
  visitId: string
  startMinutes: number
  endMinutes: number
  address: string | null
  assignedUids: readonly string[]
}

/**
 * Pure cascade planner shared between Cloud Functions and `/planner` preview UI.
 */
export function planShiftCascade(input: PlanShiftCascadeInput): ShiftCascadePlan {
  const {
    mode,
    sourceVisit,
    projectedSourceEndMinutes,
    sameDayVisits,
    allWeekVisits = sameDayVisits,
    staffByUid,
    approvedTimeOffByUid,
  } = input

  const config: ShiftCascadeConfig = {
    ...DEFAULT_SHIFT_CASCADE_CONFIG,
    ...input.config,
  }

  const projectedSourceEndTime = minutesToTime(projectedSourceEndMinutes)
  const sourceEndMin = timeToMinutes(sourceVisit.endTime)

  if (mode === 'off' || projectedSourceEndMinutes <= sourceEndMin) {
    return {
      outcome: 'no_change',
      sourceVisitId: sourceVisit.id,
      dateYmd: sourceVisit.dateYmd,
      projectedSourceEndTime,
      affectedVisits: [],
      blockedVisits: [],
    }
  }

  const activeDayVisits = sameDayVisits.filter(
    (v) => v.status === 'published' && v.dateYmd === sourceVisit.dateYmd,
  )

  const workingTimes = new Map<string, { startTime: string; endTime: string }>()
  for (const v of activeDayVisits) {
    workingTimes.set(v.id, { startTime: v.startTime, endTime: v.endTime })
  }
  workingTimes.set(sourceVisit.id, {
    startTime: sourceVisit.startTime,
    endTime: projectedSourceEndTime,
  })

  const affectedMap = new Map<string, CascadeAffectedVisit>()
  const blockedMap = new Map<string, CascadeBlockedVisit>()

  const queue: QueueNode[] = [
    {
      visitId: sourceVisit.id,
      startMinutes: timeToMinutes(sourceVisit.startTime),
      endMinutes: projectedSourceEndMinutes,
      address: sourceVisit.address,
      assignedUids: sourceVisit.assignedUids,
    },
  ]

  let safetyIterations = 0
  const maxIterations = Math.max(20, activeDayVisits.length * 6)

  while (queue.length > 0 && safetyIterations < maxIterations) {
    safetyIterations += 1
    const upstream = queue.shift()!

    for (const uid of upstream.assignedUids) {
      const cleaner = staffByUid[uid]
      // Downstream published visits for this cleaner that originally started at or after upstream started
      const downstream = activeDayVisits
        .filter((v) => {
          if (v.id === upstream.visitId || v.id === sourceVisit.id) return false
          if (!v.assignedUids.includes(uid)) return false
          const curStart = timeToMinutes(workingTimes.get(v.id)?.startTime ?? v.startTime)
          return curStart >= upstream.startMinutes
        })
        .sort(
          (a, b) =>
            timeToMinutes(workingTimes.get(a.id)?.startTime ?? a.startTime) -
            timeToMinutes(workingTimes.get(b.id)?.startTime ?? b.startTime),
        )

      const nextV = downstream[0]
      if (!nextV || blockedMap.has(nextV.id)) continue

      const buffer = requiredDriveBufferMinutes(upstream.address, nextV.address, {
        transportMode: cleaner?.transportMode,
        transitBufferMinutes: cleaner?.transitBufferMinutes,
      })

      const neededStartMin = roundUpToIncrement(upstream.endMinutes + buffer, config.roundingMinutes)
      const curWorking = workingTimes.get(nextV.id) ?? {
        startTime: nextV.startTime,
        endTime: nextV.endTime,
      }
      const curStartMin = timeToMinutes(curWorking.startTime)

      // Slack absorbs delay, and we never pull a visit earlier (no-whipsaw)
      if (neededStartMin <= curStartMin) continue

      const newEndMin = neededStartMin + nextV.durationMinutes
      if (newEndMin > MAX_DAY_MINUTES) {
        blockedMap.set(nextV.id, {
          visitId: nextV.id,
          clientName: nextV.clientName,
          siteName: nextV.siteName,
          assignedUids: [...nextV.assignedUids],
          reasonCode: 'CLIENT_LATEST_END',
          message: `Shifting ${nextV.siteName} would push it past end of day.`,
        })
        continue
      }

      const newStartTime = minutesToTime(neededStartMin)
      const newEndTime = minutesToTime(newEndMin)

      // Validate ALL assigned cleaners on nextV (multi-cleaner team rule).
      // Exclude visits that start strictly after nextV's current start time from same-cleaner OVERLAP
      // because those downstream visits will be evaluated/shifted next in the BFS queue.
      const existingForValidation = allWeekVisits.map((v) => {
        const wt = workingTimes.get(v.id)
        return wt ? { ...v, startTime: wt.startTime, endTime: wt.endTime } : v
      })

      let firstHardBlock: { code: AssignmentHardBlockCode; message: string } | null = null

      for (const memberUid of nextV.assignedUids) {
        const memberProfile: SchedulerStaffProfile = staffByUid[memberUid] ?? {
          uid: memberUid,
          name: memberUid,
          role: 'staff',
          language: 'en',
        }

        // Keep same-day visits that are NOT strictly downstream of nextV for this cleaner
        const filteredExisting = existingForValidation.filter((v) => {
          if (v.id === nextV.id) return false
          if (v.dateYmd !== nextV.dateYmd) return true
          if (!v.assignedUids.includes(memberUid)) return true
          const vStart = timeToMinutes(v.startTime)
          // Visits starting after curStartMin (and not already blocked) can cascade next
          if (vStart > curStartMin && !blockedMap.has(v.id)) return false
          return true
        })

        const validation = validateAssignment({
          candidate: {
            visitId: nextV.id,
            dateYmd: nextV.dateYmd,
            startTime: newStartTime,
            endTime: newEndTime,
            address: nextV.address,
            noAutoShift: nextV.noAutoShift,
            latestEndTime: nextV.latestEndTime,
            isAutoShift: true,
          },
          staff: memberProfile,
          existingVisits: filteredExisting,
          approvedTimeOff: approvedTimeOffByUid[memberUid] ?? [],
        })

        if (validation.hardBlocks.length > 0) {
          firstHardBlock = {
            code: validation.hardBlocks[0].code as AssignmentHardBlockCode,
            message: validation.hardBlocks[0].message,
          }
          break
        }
      }

      if (firstHardBlock) {
        blockedMap.set(nextV.id, {
          visitId: nextV.id,
          clientName: nextV.clientName,
          siteName: nextV.siteName,
          assignedUids: [...nextV.assignedUids],
          reasonCode: firstHardBlock.code,
          message: firstHardBlock.message,
        })
        continue
      }

      const originalStartTime = nextV.originalStartTime ?? nextV.startTime
      const originalEndTime = nextV.originalEndTime ?? nextV.endTime
      const cumulativeShiftMinutes = neededStartMin - timeToMinutes(originalStartTime)
      const shiftDeltaMinutes = neededStartMin - timeToMinutes(nextV.startTime)

      workingTimes.set(nextV.id, { startTime: newStartTime, endTime: newEndTime })

      affectedMap.set(nextV.id, {
        visitId: nextV.id,
        clientId: nextV.clientId,
        siteId: nextV.siteId,
        clientName: nextV.clientName,
        siteName: nextV.siteName,
        dateYmd: nextV.dateYmd,
        assignedUids: [...nextV.assignedUids],
        previousStartTime: nextV.startTime,
        previousEndTime: nextV.endTime,
        newStartTime,
        newEndTime,
        originalStartTime,
        originalEndTime,
        shiftDeltaMinutes,
        cumulativeShiftMinutes,
        clientNotifyEligible:
          shiftDeltaMinutes > 0 && cumulativeShiftMinutes >= config.clientNotifyMinMinutes,
      })

      queue.push({
        visitId: nextV.id,
        startMinutes: neededStartMin,
        endMinutes: newEndMin,
        address: nextV.address,
        assignedUids: nextV.assignedUids,
      })
    }
  }

  const affectedVisits = Array.from(affectedMap.values()).sort(
    (a, b) => timeToMinutes(a.newStartTime) - timeToMinutes(b.newStartTime),
  )
  const blockedVisits = Array.from(blockedMap.values())

  if (affectedVisits.length === 0 && blockedVisits.length === 0) {
    return {
      outcome: 'no_change',
      sourceVisitId: sourceVisit.id,
      dateYmd: sourceVisit.dateYmd,
      projectedSourceEndTime,
      affectedVisits,
      blockedVisits,
    }
  }

  if (blockedVisits.length > 0) {
    return {
      outcome: 'escalated',
      sourceVisitId: sourceVisit.id,
      dateYmd: sourceVisit.dateYmd,
      projectedSourceEndTime,
      affectedVisits,
      blockedVisits,
    }
  }

  const exceedsCap = affectedVisits.some((v) => v.cumulativeShiftMinutes > config.maxMinutes)
  const outcome = mode === 'propose_only' || exceedsCap ? 'proposed' : 'auto_apply'

  return {
    outcome,
    sourceVisitId: sourceVisit.id,
    dateYmd: sourceVisit.dateYmd,
    projectedSourceEndTime,
    affectedVisits,
    blockedVisits,
  }
}
