import { describe, expect, it } from 'vitest'
import type { AttendanceRecord, ReviewResponse, ReviewSheet, ReviewShift } from '../types'
import {
  buildPartnerDuplicateContext,
  findMissingPartnersForRow,
  findPartnerDuplicateForMissingShift,
} from './partnerDuplicate'
import { buildReview } from './review'

const iso = (hhmm: string) => `2026-12-07T${hhmm}:00-05:00`

function makeShift(
  id: string,
  empId: string,
  empName: string,
  start: string,
  end: string,
  over: Partial<ReviewShift> = {},
): ReviewShift {
  return {
    id,
    state: 'PUBLISHED',
    startTime: iso(start),
    endTime: iso(end),
    timezone: 'America/Toronto',
    breakDuration: 0,
    client: { id: 'c1', name: 'Maple Client' },
    assignee: { id: empId, name: empName },
    jobSite: { id: 'js1', name: 'Maple Site' },
    group: { id: 'g-clean', name: 'Cleaner' },
    checklistAssignments: [],
    shiftPartners: [],
    ...over,
  }
}

function makeSheet(
  id: string,
  empId: string,
  empName: string,
  from: string,
  to: string | null,
  shiftId: string | null,
  over: Partial<ReviewSheet> = {},
): ReviewSheet {
  const fromIso = iso(from)
  const toIso = to ? iso(to) : null
  const mins = toIso ? Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000) : null
  return {
    id,
    state: 'SUBMITTED',
    from: fromIso,
    to: toIso,
    totalDuration: mins,
    timezone: 'America/Toronto',
    approvedAt: null,
    comments: 0,
    employee: { id: empId, name: empName },
    group: { id: 'g-lead', name: 'Lead Cleaner' },
    client: { id: 'c1', name: 'Maple Client' },
    jobSite: { id: 'js1', name: 'Maple Site' },
    referenceObject: shiftId ? { __typename: 'TimeCard', shiftId, note: null } : null,
    ...over,
  }
}

function makeAttendance(empId: string, empName: string, over: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: 'att-1',
    employeeId: empId,
    employeeName: empName,
    employeeEmail: null,
    date: '2026-12-07',
    type: 'sick',
    scope: 'partial_day',
    hoursMissed: 2,
    notice: 'same_morning',
    coverage: 'solo',
    coveredBy: null,
    affectedClients: ['Maple Client'],
    note: null,
    createdAt: 1000,
    createdBy: 'lauren@freshnestco.ca',
    updatedAt: null,
    updatedBy: null,
    removedAt: null,
    removedBy: null,
    ...over,
  }
}

const nowAfter = Date.parse('2026-12-08T12:00:00Z')

describe('partnerDuplicate — P3-E50 partner timesheet duplication selector', () => {
  it('returns 2-click confirm targets on both upper and lower tables, preserving the missing partner position', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      group: { id: 'g-lead', name: 'Lead Cleaner' },
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Jasmine' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Jasmine', '09:00', '11:00', {
      group: { id: 'g-clean', name: 'Cleaner' },
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:04', '11:02', 's1')
    const data: ReviewResponse = { periodStart: '2026-12-04', from: '', to: '', shifts: [s1, s2], otherShifts: [], timesheets: [t1] }

    const review = buildReview(data, nowAfter)
    const ctx = buildPartnerDuplicateContext(data)

    const upperTargets = findMissingPartnersForRow(review.rows[0], ctx)
    expect(upperTargets).toHaveLength(1)
    expect(upperTargets[0]).toMatchObject({
      employeeId: 'e2',
      employeeName: 'Jasmine',
      sourceEmployeeName: 'Brenda',
      from: iso('09:04'),
      to: iso('11:02'),
      position: { id: 'g-clean', name: 'Cleaner' },
      client: { id: 'c1', name: 'Maple Client' },
      site: { id: 'js1', name: 'Maple Site' },
      mode: 'confirm',
      formNotice: null,
      absenceWarning: null,
    })

    expect(review.missing.map((m) => m.id)).toEqual(['s2'])
    const lowerTarget = findPartnerDuplicateForMissingShift(review.missing[0], ctx)
    expect(lowerTarget).toMatchObject({
      employeeId: 'e2',
      employeeName: 'Jasmine',
      sourceEmployeeName: 'Brenda',
      from: iso('09:04'),
      to: iso('11:02'),
      mode: 'confirm',
    })
  })

  it('still finds an already-approved partner timesheet from Scheduled but no timesheet', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Jasmine' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Jasmine', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1Approved = makeSheet('t1', 'e1', 'Brenda', '09:03', '11:01', 's1', { state: 'APPROVED' })
    const data: ReviewResponse = {
      periodStart: '2026-12-04',
      from: '',
      to: '',
      shifts: [s1, s2],
      otherShifts: [],
      timesheets: [t1Approved],
    }

    const review = buildReview(data, nowAfter)
    expect(review.rows).toHaveLength(0) // Brenda is already approved
    expect(review.missing.map((m) => m.id)).toEqual(['s2'])

    const ctx = buildPartnerDuplicateContext(data)
    const lowerTarget = findPartnerDuplicateForMissingShift(review.missing[0], ctx)
    expect(lowerTarget).not.toBeNull()
    expect(lowerTarget?.from).toBe(iso('09:03'))
    expect(lowerTarget?.to).toBe(iso('11:01'))
    expect(lowerTarget?.mode).toBe('confirm')
  })

  it('hides duplication when partner has an open punch or unlinked draft, but allows it if only REJECTED or LeaveRequest exists', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Jasmine' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Jasmine', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')

    // 1. Partner has open punch -> suppressed
    const t2Open = makeSheet('t2-open', 'e2', 'Jasmine', '09:02', null, 's2')
    const dataOpen: ReviewResponse = { periodStart: '2026-12-04', from: '', to: '', shifts: [s1, s2], otherShifts: [], timesheets: [t1, t2Open] }
    const revOpen = buildReview(dataOpen, nowAfter)
    expect(findMissingPartnersForRow(revOpen.rows.find((r) => r.sheet.id === 't1')!, buildPartnerDuplicateContext(dataOpen))).toEqual([])

    // 2. Partner already has unlinked duplicated DRAFT (referenceObject: null) -> suppressed
    const t2Draft = makeSheet('t2-draft', 'e2', 'Jasmine', '09:00', '11:00', null, { state: 'DRAFT', referenceObject: null })
    const dataDraft: ReviewResponse = { periodStart: '2026-12-04', from: '', to: '', shifts: [s1, s2], otherShifts: [], timesheets: [t1, t2Draft] }
    const revDraft = buildReview(dataDraft, nowAfter)
    expect(findMissingPartnersForRow(revDraft.rows.find((r) => r.sheet.id === 't1')!, buildPartnerDuplicateContext(dataDraft))).toEqual([])

    // 3. Partner only has REJECTED + LeaveRequest -> allowed
    const t2Rej = makeSheet('t2-rej', 'e2', 'Jasmine', '09:00', '11:00', 's2', { state: 'REJECTED' })
    const t2Leave = makeSheet('t2-leave', 'e2', 'Jasmine', '08:00', '16:00', null, {
      state: 'APPROVED',
      referenceObject: { __typename: 'LeaveRequest', shiftId: null, note: null },
    })
    const dataRej: ReviewResponse = {
      periodStart: '2026-12-04',
      from: '',
      to: '',
      shifts: [s1, s2],
      otherShifts: [],
      timesheets: [t1, t2Rej, t2Leave],
    }
    const revRej = buildReview(dataRej, nowAfter)
    const targets = findMissingPartnersForRow(revRej.rows.find((r) => r.sheet.id === 't1')!, buildPartnerDuplicateContext(dataRej))
    expect(targets).toHaveLength(1)
    expect(targets[0].employeeId).toBe('e2')
  })

  it('switches to mode=form with a clear notice on staggered shifts and on 3+ cleaner visits with >5m spread', () => {
    // Staggered 2-cleaner visit: 09:00-12:00 vs 09:00-11:00
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '12:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Sylvie' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:02', '12:01', 's1')
    const stagData: ReviewResponse = { periodStart: '2026-12-04', from: '', to: '', shifts: [s1, s2], otherShifts: [], timesheets: [t1] }
    const stagRev = buildReview(stagData, nowAfter)
    const stagCtx = buildPartnerDuplicateContext(stagData)

    const stagUpper = findMissingPartnersForRow(stagRev.rows[0], stagCtx)
    expect(stagUpper[0].mode).toBe('form')
    expect(stagUpper[0].formNotice).toContain('staggered')

    // 3-cleaner visit: 1 clocked in, 2 missing -> 2 separate buttons sorted by name
    const p1 = makeShift('p1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [
        { id: 'p2', assignee: { id: 'e2', name: 'Sylvie' } },
        { id: 'p3', assignee: { id: 'e3', name: 'Daniel' } },
      ],
    })
    const p2 = makeShift('p2', 'e2', 'Sylvie', '09:00', '11:00', {
      shiftPartners: [
        { id: 'p1', assignee: { id: 'e1', name: 'Brenda' } },
        { id: 'p3', assignee: { id: 'e3', name: 'Daniel' } },
      ],
    })
    const p3 = makeShift('p3', 'e3', 'Daniel', '09:00', '11:00', {
      shiftPartners: [
        { id: 'p1', assignee: { id: 'e1', name: 'Brenda' } },
        { id: 'p2', assignee: { id: 'e2', name: 'Sylvie' } },
      ],
    })
    const tp1 = makeSheet('tp1', 'e1', 'Brenda', '09:00', '11:00', 'p1')
    const threeMissingTwo: ReviewResponse = {
      periodStart: '2026-12-04',
      from: '',
      to: '',
      shifts: [p1, p2, p3],
      otherShifts: [],
      timesheets: [tp1],
    }
    const revThree = buildReview(threeMissingTwo, nowAfter)
    const twoButtons = findMissingPartnersForRow(revThree.rows[0], buildPartnerDuplicateContext(threeMissingTwo))
    expect(twoButtons.map((b) => b.employeeName)).toEqual(['Daniel', 'Sylvie'])

    // 3-cleaner visit where 2 completed partners differ by 9m (> 5m) and Daniel is missing -> lower table uses mode=form
    const tp2Far = makeSheet('tp2', 'e2', 'Sylvie', '09:09', '11:02', 'p2')
    const threeSpread: ReviewResponse = {
      periodStart: '2026-12-04',
      from: '',
      to: '',
      shifts: [p1, p2, p3],
      otherShifts: [],
      timesheets: [tp1, tp2Far],
    }
    const lowerSpread = findPartnerDuplicateForMissingShift(p3, buildPartnerDuplicateContext(threeSpread, [], 5))
    expect(lowerSpread?.mode).toBe('form')
    expect(lowerSpread?.formNotice).toContain('9 min apart')
  })

  it('attaches P3-E47 absence warning for active records and ignores soft-deleted records', () => {
    const s1 = makeShift('s1', 'e1', 'Brenda', '09:00', '11:00', {
      shiftPartners: [{ id: 's2', assignee: { id: 'e2', name: 'Daniel' } }],
    })
    const s2 = makeShift('s2', 'e2', 'Daniel', '09:00', '11:00', {
      shiftPartners: [{ id: 's1', assignee: { id: 'e1', name: 'Brenda' } }],
    })
    const t1 = makeSheet('t1', 'e1', 'Brenda', '09:00', '11:00', 's1')
    const data: ReviewResponse = { periodStart: '2026-12-04', from: '', to: '', shifts: [s1, s2], otherShifts: [], timesheets: [t1] }
    const rev = buildReview(data, nowAfter)

    const activeAtt = makeAttendance('e2', 'Daniel')
    const withAtt = findMissingPartnersForRow(rev.rows[0], buildPartnerDuplicateContext(data, [activeAtt]))
    expect(withAtt[0].absence?.id).toBe('att-1')
    expect(withAtt[0].absenceWarning).toContain('partial-day absence (sick)')

    const removedAtt = makeAttendance('e2', 'Daniel', { removedAt: 2000, removedBy: 'lauren@freshnestco.ca' })
    const withoutAtt = findMissingPartnersForRow(rev.rows[0], buildPartnerDuplicateContext(data, [removedAtt]))
    expect(withoutAtt[0].absence).toBeNull()
    expect(withoutAtt[0].absenceWarning).toBeNull()
  })
})
