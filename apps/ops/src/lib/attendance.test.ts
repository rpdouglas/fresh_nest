import { describe, expect, it } from 'vitest'
import type { AttendanceRecord, Timesheet } from '../types'
import {
  NO_ATTENDANCE_FILTERS,
  attendanceCsv,
  attendanceDateRange,
  attendanceOverview,
  cleanerAttendanceTotals,
  countWorkedDays,
  dayOfWeekOf,
  filterAttendance,
  formatPercent,
} from './attendance'

const makeEntry = (over: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: 'a1',
  employeeId: 'u1',
  employeeName: 'Carla Example',
  employeeEmail: 'carla@example.com',
  date: '2026-12-07', // Monday
  type: 'sick',
  scope: 'full_day',
  hoursMissed: 5,
  notice: 'same_morning',
  coverage: 'covered',
  coveredBy: { id: 'u2', name: 'Brenda Helper' },
  affectedClients: ['Diane L.'],
  note: null,
  createdAt: 1000,
  createdBy: 'lauren@freshnestco.ca',
  updatedAt: null,
  updatedBy: null,
  removedAt: null,
  removedBy: null,
  ...over,
})

describe('attendance business logic (P3-E47)', () => {
  it('computes 30/90/365 and YTD date ranges with 90-day absence-rate cap', () => {
    expect(attendanceDateRange('2026-12-09', '30')).toEqual({
      from: '2026-11-10',
      to: '2026-12-09',
      days: 30,
      canComputeRate: true,
    })
    expect(attendanceDateRange('2026-12-09', '90')).toEqual({
      from: '2026-09-11',
      to: '2026-12-09',
      days: 90,
      canComputeRate: true,
    })
    expect(attendanceDateRange('2026-12-09', '365').canComputeRate).toBe(false)
    expect(attendanceDateRange('2026-02-15', 'ytd')).toEqual({
      from: '2026-01-01',
      to: '2026-02-15',
      days: 46,
      canComputeRate: true,
    })
    expect(attendanceDateRange('2026-12-09', 'ytd').canComputeRate).toBe(false)
  })

  it('counts distinct worked local days per employee excluding rejected, leave, and On Call', () => {
    const sheets: (Timesheet & { referenceObject?: { __typename?: string } | null })[] = [
      {
        id: 't1',
        state: 'APPROVED',
        from: '2026-12-01T14:00:00Z',
        to: '2026-12-01T17:00:00Z',
        totalDuration: 180,
        timezone: 'America/Toronto',
        approvedAt: null,
        employee: { id: 'u1', name: 'Carla Example' },
        group: { name: 'Cleaner' },
        client: { id: 'c1', name: 'Client A' },
        jobSite: null,
      },
      // Second shift same day -> still 1 worked day
      {
        id: 't2',
        state: 'SUBMITTED',
        from: '2026-12-01T18:00:00Z',
        to: '2026-12-01T20:00:00Z',
        totalDuration: 120,
        timezone: 'America/Toronto',
        approvedAt: null,
        employee: { id: 'u1', name: 'Carla Example' },
        group: { name: 'Cleaner' },
        client: { id: 'c2', name: 'Client B' },
        jobSite: null,
      },
      // Excluded: REJECTED
      {
        id: 't3',
        state: 'REJECTED',
        from: '2026-12-02T14:00:00Z',
        to: '2026-12-02T17:00:00Z',
        totalDuration: 180,
        timezone: 'America/Toronto',
        approvedAt: null,
        employee: { id: 'u1', name: 'Carla Example' },
        group: { name: 'Cleaner' },
        client: null,
        jobSite: null,
      },
      // Excluded: LeaveRequest
      {
        id: 't4',
        state: 'APPROVED',
        from: '2026-12-03T14:00:00Z',
        to: '2026-12-03T17:00:00Z',
        totalDuration: 180,
        timezone: 'America/Toronto',
        approvedAt: null,
        employee: { id: 'u1', name: 'Carla Example' },
        group: { name: 'Cleaner' },
        client: null,
        jobSite: null,
        referenceObject: { __typename: 'LeaveRequest' },
      },
      // Excluded: On Call
      {
        id: 't5',
        state: 'APPROVED',
        from: '2026-12-04T14:00:00Z',
        to: '2026-12-04T17:00:00Z',
        totalDuration: 180,
        timezone: 'America/Toronto',
        approvedAt: null,
        employee: { id: 'u1', name: 'Carla Example' },
        group: { name: 'On Call' },
        client: null,
        jobSite: null,
      },
    ]
    const counts = countWorkedDays(sheets)
    expect(counts.get('u1')).toBe(1)
  })

  it('aggregates per-cleaner totals, absence rates, day-of-week patterns, covered-for-others, and thresholds', () => {
    const entries: AttendanceRecord[] = [
      makeEntry({ id: 'a1', employeeId: 'u1', employeeName: 'Carla Example', date: '2026-11-30', type: 'sick', notice: 'under_2h' }), // Mon
      makeEntry({ id: 'a2', employeeId: 'u1', employeeName: 'Carla Example', date: '2026-12-07', type: 'sick', notice: 'same_morning' }), // Mon
      makeEntry({ id: 'a3', employeeId: 'u1', employeeName: 'Carla Example', date: '2026-12-04', type: 'family_caregiver', notice: 'night_before', coverage: 'solo', coveredBy: null }), // Fri
      makeEntry({ id: 'a4', employeeId: 'u3', employeeName: 'Marcus Student', date: '2026-12-08', type: 'no_show', notice: 'none', coverage: 'cancelled', coveredBy: null }), // Tue
    ]
    const worked = new Map([
      ['u1', 12],
      ['u2', 15],
      ['u3', 3],
    ])
    const rows = cleanerAttendanceTotals(entries, '2026-12-09', worked)

    const carla = rows.find((r) => r.id === 'u1')!
    expect(carla.total).toBe(3)
    expect(carla.sick).toBe(2)
    expect(carla.familyCaregiver).toBe(1)
    expect(carla.shortNotice).toBe(1)
    expect(carla.topDays).toEqual([
      { dow: 1, count: 2 },
      { dow: 5, count: 1 },
    ])
    // 3 / (12 + 3) = 20%
    expect(carla.absenceRate).toBeCloseTo(0.2)
    expect(formatPercent(carla.absenceRate)).toBe('20%')
    expect(carla.threshold).toBe('flag') // 3+ in 30 days

    const marcus = rows.find((r) => r.id === 'u3')!
    expect(marcus.noShows).toBe(1)
    expect(marcus.threshold).toBe('flag') // any no_show -> flag
    expect(marcus.absenceRate).toBeCloseTo(0.25)

    const brenda = rows.find((r) => r.id === 'u2')!
    expect(brenda.total).toBe(0)
    expect(brenda.coveredForOthers).toBe(2)
    expect(brenda.threshold).toBe('none')
  })

  it('computes overview KPIs, filters, and formula-safe CSV', () => {
    expect(dayOfWeekOf('2026-12-07')).toBe(1) // Monday
    const entries = [
      makeEntry({ id: 'a1', note: '=SUM(A1:A2)', affectedClients: ['Diane L.'] }),
      makeEntry({ id: 'a2', employeeId: 'u3', employeeName: 'Sylvie Pilon', type: 'no_show', notice: 'none', coverage: 'rescheduled', coveredBy: null, affectedClients: [] }),
    ]
    const ov = attendanceOverview(entries)
    expect(ov).toEqual({ total: 2, sick: 1, noShows: 1, shortNotice: 1, coveredCount: 1, coverageRate: 0.5 })

    expect(filterAttendance(entries, { ...NO_ATTENDANCE_FILTERS, type: 'no_show' }).map((e) => e.id)).toEqual(['a2'])
    expect(filterAttendance(entries, { ...NO_ATTENDANCE_FILTERS, query: 'diane' }).map((e) => e.id)).toEqual(['a1'])

    const csv = attendanceCsv(entries, {
      headers: ['Date', 'Employee', 'Type', 'Scope', 'Hours', 'Notice', 'Coverage', 'Covered by', 'Clients', 'Note', 'Logged by'],
      typeLabel: (t) => t,
      scopeLabel: (s) => s,
      noticeLabel: (n) => n,
      coverageLabel: (c) => c,
    })
    expect(csv).toContain(`"'=SUM(A1:A2)"`)
    expect(csv).toContain(`"Brenda Helper"`)
  })
})
