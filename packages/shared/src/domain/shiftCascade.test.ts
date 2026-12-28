import { describe, it, expect } from 'vitest'
import { planShiftCascade, roundUpToIncrement, minutesToTime } from './shiftCascade'
import type { NativeVisitRecord, SchedulerStaffProfile } from './scheduler'
import { timeToMinutes } from './scheduling'

function makeVisit(overrides: Partial<NativeVisitRecord>): NativeVisitRecord {
  return {
    id: 'v1',
    clientId: 'c1',
    siteId: 's1',
    clientName: 'Diane Lafleur',
    siteName: 'Diane Home',
    address: '123 Pitt St, Cornwall, ON K6J 3P5',
    dateYmd: '2026-12-28',
    startTime: '09:00',
    endTime: '11:00',
    durationMinutes: 120,
    status: 'published',
    assignedUids: ['brenda'],
    seriesId: null,
    notes: null,
    overrideReason: null,
    rev: 1,
    ...overrides,
  }
}

const BRENDA: SchedulerStaffProfile = {
  uid: 'brenda',
  name: 'Brenda Côté',
  role: 'lead',
  language: 'fr',
  transportMode: 'personal_vehicle',
}

const SYLVIE: SchedulerStaffProfile = {
  uid: 'sylvie',
  name: 'Sylvie Pilon',
  role: 'staff',
  language: 'fr',
  transportMode: 'personal_vehicle',
  // P14 Sylvie 2:30 PM caregiver hard cutoff
  blockedWindows: [{ id: 'caregiver', dayOfWeek: 1, startTime: '14:30', endTime: '23:59', recurring: true, label: 'School pickup' }],
}

const MIKE: SchedulerStaffProfile = {
  uid: 'mike',
  name: 'Mike',
  role: 'staff',
  language: 'en',
  transportMode: 'personal_vehicle',
  blockedWindows: [{ id: 'recovery', dayOfWeek: 1, startTime: '13:15', endTime: '14:30', recurring: true, label: 'Private AA meeting' }],
}

const DANIEL: SchedulerStaffProfile = {
  uid: 'daniel',
  name: 'Daniel Swamp',
  role: 'staff',
  language: 'en',
  transportMode: 'personal_vehicle',
}

describe('shiftCascade domain (P3-E62)', () => {
  it('rounds up to 5-minute increments and formats HH:mm', () => {
    expect(roundUpToIncrement(677, 5)).toBe(680)
    expect(roundUpToIncrement(675, 5)).toBe(675)
    expect(minutesToTime(680)).toBe('11:20')
  })

  it('returns no_change when mode is off or no overrun occurred', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '11:00' })
    const v2 = makeVisit({ id: 'v2', startTime: '11:15', endTime: '13:15' })

    const offPlan = planShiftCascade({
      mode: 'off',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:20'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(offPlan.outcome).toBe('no_change')

    const onTimePlan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:00'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(onTimePlan.outcome).toBe('no_change')
  })

  it('absorbs extra slack first and preserves full 30-min Akwesasne bridge buffer (P15 Daniel)', () => {
    const v1 = makeVisit({
      id: 'v1',
      address: '45 Island Rd, Akwesasne, ON',
      startTime: '09:00',
      endTime: '11:00',
      assignedUids: ['daniel'],
    })
    // 40-min gap between v1 (11:00) and v2 (11:40) with 30-min bridge buffer => 10 min slack
    const v2 = makeVisit({
      id: 'v2',
      address: '200 Second St, Cornwall, ON K6J 1G7',
      startTime: '11:40',
      endTime: '13:40',
      assignedUids: ['daniel'],
    })

    // 25-min overrun => ends 11:25 + 30m bridge buffer = 11:55 => +15 min shift (absorbs 10m slack)
    const plan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:25'),
      sameDayVisits: [v1, v2],
      staffByUid: { daniel: DANIEL },
      approvedTimeOffByUid: {},
    })

    expect(plan.outcome).toBe('auto_apply')
    expect(plan.affectedVisits).toHaveLength(1)
    expect(plan.affectedVisits[0]).toMatchObject({
      visitId: 'v2',
      previousStartTime: '11:40',
      newStartTime: '11:55',
      newEndTime: '13:55',
      originalStartTime: '11:40',
      shiftDeltaMinutes: 15,
      cumulativeShiftMinutes: 15,
      clientNotifyEligible: true,
    })
  })

  it('auto-applies <= 30m in hybrid_auto, proposes > 30m or in propose_only mode', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '11:00' })
    const v2 = makeVisit({ id: 'v2', startTime: '11:15', endTime: '13:15' })

    const proposeMode = planShiftCascade({
      mode: 'propose_only',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:20'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(proposeMode.outcome).toBe('proposed')
    expect(proposeMode.affectedVisits[0].newStartTime).toBe('11:35')

    const overCap = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:35'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(overCap.outcome).toBe('proposed')
    expect(overCap.affectedVisits[0].cumulativeShiftMinutes).toBe(35)
  })

  it('tracks cumulative shift from originalStartTime and never auto-pulls earlier (no-whipsaw)', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '11:00' })
    // v2 was already shifted +20m from 11:15 -> 11:35 and client was notified
    const v2 = makeVisit({
      id: 'v2',
      startTime: '11:35',
      endTime: '13:35',
      originalStartTime: '11:15',
      originalEndTime: '13:15',
      cumulativeShiftMinutes: 20,
      clientDelayNotifiedAt: '2026-12-28T15:50:00Z',
    })

    // Cleaner finishes earlier than proactive +20m estimate (only +10m late => 11:10 + 15m = 11:25 < 11:35)
    const earlierFinish = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:10'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(earlierFinish.outcome).toBe('no_change')

    // Cleaner runs even later (+35m => 11:35 + 15m = 11:50 => cumulative +35m > 30m cap => proposed)
    const furtherDelay = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:35'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(furtherDelay.outcome).toBe('proposed')
    expect(furtherDelay.affectedVisits[0].cumulativeShiftMinutes).toBe(35)
    expect(furtherDelay.affectedVisits[0].originalStartTime).toBe('11:15')
  })

  it('halts and escalates on P6 Gallagher Airbnb latestEndTime or noAutoShift lock', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '11:00' })
    const airbnb = makeVisit({
      id: 'v2',
      siteName: 'Gallagher Cottage',
      startTime: '11:15',
      endTime: '14:45',
      durationMinutes: 210,
      latestEndTime: '15:00',
    })

    const plan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:25'),
      sameDayVisits: [v1, airbnb],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })

    expect(plan.outcome).toBe('escalated')
    expect(plan.affectedVisits).toHaveLength(0)
    expect(plan.blockedVisits[0]).toMatchObject({
      visitId: 'v2',
      reasonCode: 'CLIENT_LATEST_END',
    })

    const locked = makeVisit({
      id: 'v3',
      startTime: '11:15',
      endTime: '13:15',
      noAutoShift: true,
    })
    const lockedPlan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:20'),
      sameDayVisits: [v1, locked],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })
    expect(lockedPlan.outcome).toBe('escalated')
    expect(lockedPlan.blockedVisits[0].reasonCode).toBe('NO_AUTO_SHIFT')
  })

  it('halts and escalates on multi-cleaner teammate hard block (P9 Mike / P14 Sylvie) without leaking private label', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '11:00', assignedUids: ['brenda'] })
    // Team visit with Brenda + Mike; pushing from 11:15-13:15 to 11:30-13:30 collides with Mike's 13:15 blocked window
    const v2 = makeVisit({
      id: 'v2',
      startTime: '11:15',
      endTime: '13:15',
      assignedUids: ['brenda', 'mike'],
    })

    const plan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('11:15'),
      sameDayVisits: [v1, v2],
      staffByUid: { brenda: BRENDA, mike: MIKE },
      approvedTimeOffByUid: {},
    })

    expect(plan.outcome).toBe('escalated')
    expect(plan.blockedVisits[0].reasonCode).toBe('BLOCKED_WINDOW')
    expect(plan.blockedVisits[0].message).not.toContain('AA meeting')

    // Sylvie's 14:30 caregiver cutoff
    const v3 = makeVisit({
      id: 'v3',
      startTime: '12:20',
      endTime: '14:20',
      assignedUids: ['sylvie'],
    })
    const v0 = makeVisit({
      id: 'v0',
      startTime: '10:00',
      endTime: '12:00',
      assignedUids: ['sylvie'],
    })
    const sylviePlan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v0,
      projectedSourceEndMinutes: timeToMinutes('12:20'),
      sameDayVisits: [v0, v3],
      staffByUid: { sylvie: SYLVIE },
      approvedTimeOffByUid: {},
    })
    expect(sylviePlan.outcome).toBe('escalated')
    expect(sylviePlan.blockedVisits[0].reasonCode).toBe('BLOCKED_WINDOW')
    expect(sylviePlan.blockedVisits[0].message).not.toContain('School pickup')
  })

  it('cascades across a chain of visits (V1 -> V2 -> V3) when all pass constraints', () => {
    const v1 = makeVisit({ id: 'v1', startTime: '09:00', endTime: '10:30', durationMinutes: 90 })
    const v2 = makeVisit({ id: 'v2', startTime: '10:45', endTime: '12:15', durationMinutes: 90 })
    const v3 = makeVisit({ id: 'v3', startTime: '12:30', endTime: '14:00', durationMinutes: 90 })

    const plan = planShiftCascade({
      mode: 'hybrid_auto',
      sourceVisit: v1,
      projectedSourceEndMinutes: timeToMinutes('10:45'),
      sameDayVisits: [v1, v2, v3],
      staffByUid: { brenda: BRENDA },
      approvedTimeOffByUid: {},
    })

    expect(plan.outcome).toBe('auto_apply')
    expect(plan.affectedVisits.map((v) => `${v.visitId}:${v.newStartTime}-${v.newEndTime}`)).toEqual([
      'v2:11:00-12:30',
      'v3:12:45-14:15',
    ])
  })
})
