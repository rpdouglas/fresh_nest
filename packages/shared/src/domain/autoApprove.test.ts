import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AUTO_APPROVE_SETTINGS,
  candidateIdsNeedingCommentCheck,
  evaluateAutoApprove,
  normalizeAutoApproveSettings,
  type AutoApproveSheetInput,
  type AutoApproveShiftInput,
} from './autoApprove'

const iso = (hhmm: string, day = '2026-12-07') => `${day}T${hhmm}:00-05:00`

function makeShift(
  id: string,
  assigneeId: string,
  assigneeName: string,
  start: string,
  end: string,
  over: Partial<AutoApproveShiftInput> = {},
): AutoApproveShiftInput {
  return {
    id,
    startTime: iso(start),
    endTime: iso(end),
    timezone: 'America/Toronto',
    breakDuration: 0,
    client: { id: 'c1', name: 'Harper Home' },
    assignee: { id: assigneeId, name: assigneeName },
    jobSite: { id: 'js1', name: 'Harper Home' },
    group: { id: 'g1', name: 'Cleaning' },
    checklistAssignments: [],
    shiftPartners: [],
    ...over,
  }
}

function makeSheet(
  id: string,
  employeeId: string,
  employeeName: string,
  from: string,
  to: string | null,
  shiftId: string | null,
  over: Partial<AutoApproveSheetInput> = {},
): AutoApproveSheetInput {
  const fromIso = iso(from)
  const toIso = to ? iso(to) : null
  const totalDuration = toIso ? Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000) : null
  return {
    id,
    state: 'SUBMITTED',
    from: fromIso,
    to: toIso,
    totalDuration,
    timezone: 'America/Toronto',
    comments: 0,
    employee: { id: employeeId, name: employeeName },
    group: { id: 'g1', name: 'Cleaning' },
    client: { id: 'c1', name: 'Harper Home' },
    jobSite: { id: 'js1', name: 'Harper Home' },
    referenceObject: shiftId ? { __typename: 'TimeCard', shiftId, note: null } : null,
    ...over,
  }
}

describe('normalizeAutoApproveSettings', () => {
  it('returns safe defaults when input is missing or invalid', () => {
    expect(normalizeAutoApproveSettings(null)).toEqual(DEFAULT_AUTO_APPROVE_SETTINGS)
    expect(
      normalizeAutoApproveSettings({
        mode: 'invalid' as unknown as 'off',
        scheduleToleranceMinutes: 999,
        teamSpreadMinutes: 0,
        coolOffMinutes: -5,
      }),
    ).toEqual(DEFAULT_AUTO_APPROVE_SETTINGS)
  })

  it('keeps valid custom bounds and liveEnabledAt timestamp', () => {
    expect(
      normalizeAutoApproveSettings({
        mode: 'live',
        scheduleToleranceMinutes: 20,
        teamSpreadMinutes: 8,
        coolOffMinutes: 90,
        liveEnabledAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_123,
        updatedBy: 'lauren@freshnestco.ca',
      }),
    ).toEqual({
      mode: 'live',
      scheduleToleranceMinutes: 20,
      teamSpreadMinutes: 8,
      coolOffMinutes: 90,
      liveEnabledAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_123,
      updatedBy: 'lauren@freshnestco.ca',
    })
  })
})

describe('evaluateAutoApprove — solo visits & ±15m rules', () => {
  it('marks a clean solo TimeCard within ±15m on start, end, and duration as eligible', () => {
    const shift = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      checklistAssignments: [{ completionPercentage: 100, checklist: { name: 'Standard' } }],
    })
    const sheet = makeSheet('t1', 'e1', 'Brenda', '09:05', '11:12', 's1')
    const res = evaluateAutoApprove({ timesheets: [sheet], shifts: [shift], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual(['t1'])
    expect(res.heldIds).toEqual([])
    expect(res.byId.get('t1')?.reasons).toEqual([])
  })

  it('allows exact boundary values (±15m start, ±15m end, ±15m duration)', () => {
    const shift = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const sheet = makeSheet('t1', 'e1', 'Brenda', '09:15', '11:15', 's1')
    const res = evaluateAutoApprove({ timesheets: [sheet], shifts: [shift], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual(['t1'])
  })

  it('holds a shifted visit even when total duration matches scheduled duration (0m duration diff)', () => {
    const shift = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const sheet = makeSheet('t1', 'e1', 'Brenda', '09:25', '11:25', 's1')
    const res = evaluateAutoApprove({ timesheets: [sheet], shifts: [shift], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['start_variance', 'end_variance'])
  })

  it('holds when start (-10m) and end (+10m) are individually within ±15m but duration exceeds +15m (+20m)', () => {
    const shift = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const sheet = makeSheet('t1', 'e1', 'Brenda', '08:50', '11:10', 's1')
    const res = evaluateAutoApprove({ timesheets: [sheet], shifts: [shift], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['duration_variance'])
  })

  it('accounts for scheduled unpaid breakDuration when comparing duration', () => {
    const shift = makeShift('s1', 'e1', 'Brenda', '09:00', '14:00', { breakDuration: 30 })
    // 4h30m scheduled work; cleaner worked 4h35m (+5m)
    const sheet = makeSheet('t1', 'e1', 'Brenda', '09:00', '14:05', 's1', { totalDuration: 275 })
    const res = evaluateAutoApprove({ timesheets: [sheet], shifts: [shift], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual(['t1'])
  })
})

describe('evaluateAutoApprove — safety guards & hard stops', () => {
  it('holds hand-entered, unlinked, open, rejected, leave, On Call, incomplete checklist, and notes', () => {
    const sHand = makeShift('s-hand', 'e1', 'Brenda', '09:00', '11:00')
    const sCheck = makeShift('s-check', 'e2', 'Sylvie', '09:00', '11:00', {
      checklistAssignments: [{ completionPercentage: 50, checklist: { name: 'Airbnb' } }],
    })
    const sNote = makeShift('s-note', 'e3', 'Daniel', '09:00', '11:00')
    const sComment = makeShift('s-comment', 'e4', 'Carla', '09:00', '11:00')
    const sSysComment = makeShift('s-sys', 'e5', 'Marcus', '09:00', '11:00')
    const sOnCall = makeShift('s-oc', 'e6', 'Jasmine', '09:00', '11:00', { group: { id: 'goc', name: 'On Call' } })

    const timesheets: AutoApproveSheetInput[] = [
      makeSheet('t-hand', 'e1', 'Brenda', '09:00', '11:00', null),
      makeSheet('t-unlinked', 'e1', 'Brenda', '12:00', '14:00', null, {
        referenceObject: { __typename: 'TimeCard', shiftId: null, note: null },
      }),
      makeSheet('t-open', 'e1', 'Brenda', '15:00', null, 's-hand'),
      makeSheet('t-rej', 'e1', 'Brenda', '16:00', '17:00', 's-hand', { state: 'REJECTED' }),
      makeSheet('t-leave', 'e1', 'Brenda', '08:00', '08:30', null, {
        referenceObject: { __typename: 'LeaveRequest', shiftId: null, note: null },
      }),
      makeSheet('t-check', 'e2', 'Sylvie', '09:00', '11:00', 's-check'),
      makeSheet('t-note', 'e3', 'Daniel', '09:00', '11:00', 's-note', {
        referenceObject: { __typename: 'TimeCard', shiftId: 's-note', note: 'Client asked to skip den' },
      }),
      makeSheet('t-comment', 'e4', 'Carla', '09:00', '11:00', 's-comment', { comments: 1 }),
      makeSheet('t-sys', 'e5', 'Marcus', '09:00', '11:00', 's-sys', { comments: 2 }),
      makeSheet('t-oc', 'e6', 'Jasmine', '09:00', '11:00', 's-oc', { group: { id: 'goc', name: 'On Call' } }),
    ]

    const res = evaluateAutoApprove({
      timesheets,
      shifts: [sHand, sCheck, sNote, sComment, sSysComment, sOnCall],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
      // Only t-comment has a human (!systemGenerated) comment; t-sys only had systemGenerated comments
      humanCommentIds: new Set(['t-comment']),
    })

    expect(res.eligibleIds).toEqual(['t-sys'])
    expect(res.byId.get('t-hand')?.reasons.map((r) => r.code)).toContain('hand_entered')
    expect(res.byId.get('t-unlinked')?.reasons.map((r) => r.code)).toContain('unlinked_shift')
    expect(res.byId.get('t-open')?.reasons.map((r) => r.code)).toContain('open')
    expect(res.byId.get('t-rej')?.reasons.map((r) => r.code)).toContain('rejected')
    expect(res.byId.get('t-leave')?.reasons.map((r) => r.code)).toContain('leave')
    expect(res.byId.get('t-check')?.reasons.map((r) => r.code)).toContain('incomplete_checklist')
    expect(res.byId.get('t-note')?.reasons.map((r) => r.code)).toContain('has_note')
    expect(res.byId.get('t-comment')?.reasons.map((r) => r.code)).toContain('has_note')
    expect(res.byId.get('t-oc')?.reasons.map((r) => r.code)).toContain('on_call')
  })

  it('holds overlapping timesheets for the same cleaner and split timesheets on one shift', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const s2 = makeShift('s2', 'e1', 'Brenda', '10:30', '12:30')
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')
    const t2 = makeSheet('t2', 'e1', 'Brenda', '10:30', '12:30', 's2')
    const res = evaluateAutoApprove({ timesheets: [t1, t2], shifts: [s1, s2], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toContain('overlap_timesheet')
    expect(res.byId.get('t2')?.reasons.map((r) => r.code)).toContain('overlap_timesheet')

    // Split timesheets on one shift
    const s3 = makeShift('s3', 'e2', 'Sylvie', '09:00', '11:00')
    const splitA = makeSheet('ts1', 'e2', 'Sylvie', '09:00', '10:00', 's3')
    const splitB = makeSheet('ts2', 'e2', 'Sylvie', '10:00', '11:00', 's3')
    const resSplit = evaluateAutoApprove({
      timesheets: [splitA, splitB],
      shifts: [s3],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(resSplit.eligibleIds).toEqual([])
    expect(resSplit.byId.get('ts1')?.reasons.map((r) => r.code)).toContain('split_shift')
    expect(resSplit.byId.get('ts2')?.reasons.map((r) => r.code)).toContain('split_shift')
  })

  it('holds conservatively while UI comments are loading', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1', { comments: 1 })
    const res = evaluateAutoApprove({
      timesheets: [t1],
      shifts: [s1],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
      commentsLoadingIds: new Set(['t1']),
    })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['notes_loading'])
  })
})

describe('evaluateAutoApprove — multi-cleaner ±5m rules & whole-visit hold', () => {
  it('approves 2+ cleaners when all are within ±15m of schedule and within ±5m of each other', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:02', '11:00', 's1')
    const t2 = makeSheet('t2', 'e2', 'Sylvie', '09:07', '11:05', 's2')

    const res = evaluateAutoApprove({ timesheets: [t1, t2], shifts: [s1, s2], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual(['t1', 't2'])
  })

  it('holds both cleaners when clock-in or clock-out spread exceeds 5 minutes (including 3-cleaner max-min)', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [
        { id: 's2', assignee: { id: 'e2', name: 'Sylvie' } },
        { id: 's3', assignee: { id: 'e3', name: 'Daniel' } },
      ],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [
        { id: 's1', assignee: { id: 'e1', name: 'Brenda' } },
        { id: 's3', assignee: { id: 'e3', name: 'Daniel' } },
      ],
    })
    const s3 = makeShift('s3', 'e3', 'Daniel', '09:00', '11:00', {
      shiftPartners: [
        { id: 's1', assignee: { id: 'e1', name: 'Brenda' } },
        { id: 's2', assignee: { id: 'e2', name: 'Sylvie' } },
      ],
    })
    // 09:00, 09:03, 09:06 -> max-min = 6m > 5m
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')
    const t2 = makeSheet('t2', 'e2', 'Sylvie', '09:03', '11:01', 's2')
    const t3 = makeSheet('t3', 'e3', 'Daniel', '09:06', '11:02', 's3')

    const res = evaluateAutoApprove({
      timesheets: [t1, t2, t3],
      shifts: [s1, s2, s3],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toContain('team_start_spread')
    expect(res.byId.get('t2')?.reasons.map((r) => r.code)).toContain('team_start_spread')
    expect(res.byId.get('t3')?.reasons.map((r) => r.code)).toContain('team_start_spread')
  })

  it('holds the visit if a scheduled partner is missing a timesheet or still clocked in', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')

    const resMissing = evaluateAutoApprove({ timesheets: [t1], shifts: [s1, s2], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(resMissing.eligibleIds).toEqual([])
    expect(resMissing.byId.get('t1')?.reasons[0]?.code).toBe('partner_missing')

    const t2Open = makeSheet('t2', 'e2', 'Sylvie', '09:00', null, 's2')
    const resOpen = evaluateAutoApprove({
      timesheets: [t1, t2Open],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(resOpen.eligibleIds).toEqual([])
    expect(resOpen.byId.get('t1')?.reasons.map((r) => r.code)).toContain('partner_missing')
    expect(resOpen.byId.get('t2')?.reasons.map((r) => r.code)).toContain('open')
  })

  it('supports staggered multi-cleaner shifts by comparing matching scheduled boundaries only', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '12:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    // Both start at 09:00 (within 3m), ends are intentionally 12:00 vs 11:00
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '12:04', 's1')
    const t2 = makeSheet('t2', 'e2', 'Sylvie', '09:03', '11:05', 's2')

    const res = evaluateAutoApprove({ timesheets: [t1, t2], shifts: [s1, s2], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual(['t1', 't2'])

    // If their shared 09:00 start diverges by 7m, both are held
    const t2LateStart = makeSheet('t2', 'e2', 'Sylvie', '09:07', '11:05', 's2')
    const resBadStart = evaluateAutoApprove({
      timesheets: [t1, t2LateStart],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(resBadStart.eligibleIds).toEqual([])
    expect(resBadStart.byId.get('t1')?.reasons.map((r) => r.code)).toContain('team_start_spread')
  })

  it('includes already-approved partners in the ±5m comparison', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1Approved = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1', { state: 'APPROVED' })
    const t2Close = makeSheet('t2', 'e2', 'Sylvie', '09:04', '11:03', 's2')
    const resOk = evaluateAutoApprove({
      timesheets: [t1Approved, t2Close],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(resOk.eligibleIds).toEqual(['t2'])

    const t2Far = makeSheet('t2', 'e2', 'Sylvie', '09:00', '11:08', 's2')
    const resHeld = evaluateAutoApprove({
      timesheets: [t1Approved, t2Far],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(resHeld.eligibleIds).toEqual([])
    expect(resHeld.byId.get('t2')?.reasons.map((r) => r.code)).toContain('team_end_spread')
  })

  it('holds the entire visit if any unapproved partner has a note or incomplete checklist', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')
    const t2 = makeSheet('t2', 'e2', 'Sylvie', '09:01', '11:01', 's2', {
      referenceObject: { __typename: 'TimeCard', shiftId: 's2', note: 'Dog was loose' },
    })

    const res = evaluateAutoApprove({ timesheets: [t1, t2], shifts: [s1, s2], settings: DEFAULT_AUTO_APPROVE_SETTINGS })
    expect(res.eligibleIds).toEqual([])
    expect(res.byId.get('t2')?.reasons.map((r) => r.code)).toEqual(['has_note'])
    expect(res.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['partner_flagged'])
    expect(res.byId.get('t1')?.reasons[0]?.label).toContain('Sylvie')
  })

  it('transitions from partner_missing to partner_flagged on an unapproved duplicated draft, and to eligible once that draft is approved (P3-E50)', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:03', '11:02', 's1')
    // Duplicated via Camelo draftTimesheet -> referenceObject is null, state is DRAFT
    const t2Draft = makeSheet('t2', 'e2', 'Sylvie', '09:03', '11:02', null, {
      state: 'DRAFT',
      referenceObject: null,
    })

    const whileDraft = evaluateAutoApprove({
      timesheets: [t1, t2Draft],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(whileDraft.eligibleIds).toEqual([])
    // Draft itself is held as hand_entered + unlinked_shift
    expect(whileDraft.byId.get('t2')?.reasons.map((r) => r.code)).toEqual(['hand_entered', 'unlinked_shift'])
    // Brenda is no longer "partner_missing" — switches to "partner_flagged" ("Partner held: Sylvie")
    expect(whileDraft.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['partner_flagged'])
    expect(whileDraft.byId.get('t1')?.reasons[0]?.label).toBe('Partner held: Sylvie')

    // Once office manually approves Sylvie's duplicated draft (within ±5m), Brenda becomes Clean
    const t2Approved = { ...t2Draft, state: 'APPROVED' }
    const afterApproved = evaluateAutoApprove({
      timesheets: [t1, t2Approved],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(afterApproved.eligibleIds).toEqual(['t1'])

    // If office edited Sylvie's approved draft >5m apart from Brenda, Brenda is held for team spread
    const t2ApprovedSpread = { ...t2Approved, to: iso('11:10'), totalDuration: 127 }
    const afterSpread = evaluateAutoApprove({
      timesheets: [t1, t2ApprovedSpread],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(afterSpread.eligibleIds).toEqual([])
    expect(afterSpread.byId.get('t1')?.reasons.map((r) => r.code)).toContain('team_end_spread')
  })
})

describe('evaluateAutoApprove — background cool-off, Live cutoff, & comment pre-filter', () => {
  it('enforces cool-off delay and liveEnabledAt cutoff when background options are set', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:05', 's1')
    const completedAt = Date.parse(iso('11:05'))

    // Only 30m after completion (< 60m cool-off)
    const resTooSoon = evaluateAutoApprove({
      timesheets: [t1],
      shifts: [s1],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
      enforceCoolOff: true,
      now: completedAt + 30 * 60_000,
    })
    expect(resTooSoon.eligibleIds).toEqual([])
    expect(resTooSoon.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['cool_off'])

    // 61m after completion, but completed BEFORE liveEnabledAt -> held
    const resBeforeCutoff = evaluateAutoApprove({
      timesheets: [t1],
      shifts: [s1],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
      enforceCoolOff: true,
      now: completedAt + 61 * 60_000,
      minCompletedAfterMs: completedAt + 60_000,
    })
    expect(resBeforeCutoff.eligibleIds).toEqual([])
    expect(resBeforeCutoff.byId.get('t1')?.reasons.map((r) => r.code)).toEqual(['before_live_cutoff'])

    // 61m after completion AND completed AFTER liveEnabledAt -> eligible
    const resReady = evaluateAutoApprove({
      timesheets: [t1],
      shifts: [s1],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
      enforceCoolOff: true,
      now: completedAt + 61 * 60_000,
      minCompletedAfterMs: completedAt - 60_000,
    })
    expect(resReady.eligibleIds).toEqual(['t1'])
  })

  it('pre-filters comment checks only to otherwise-eligible sheets with comments > 0', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00')
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00')
    const tCleanWithComment = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1', { comments: 2 })
    const tLateWithComment = makeSheet('t2', 'e2', 'Sylvie', '09:30', '11:30', 's2', { comments: 3 })
    const firstPass = evaluateAutoApprove({
      timesheets: [tCleanWithComment, tLateWithComment],
      shifts: [s1, s2],
      settings: DEFAULT_AUTO_APPROVE_SETTINGS,
    })
    expect(candidateIdsNeedingCommentCheck([tCleanWithComment, tLateWithComment], firstPass)).toEqual(['t1'])
  })
})
