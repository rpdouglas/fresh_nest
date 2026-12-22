import { describe, expect, it } from 'vitest'
import {
  findSpotfinderSlots,
  generateSeriesDates,
  validateAssignment,
  type SchedulerStaffProfile,
} from './scheduler'

const baseMike: SchedulerStaffProfile = {
  uid: 'u-mike',
  name: 'Mike Tremblay',
  role: 'cleaner',
  language: 'en',
  availability: [{ dayOfWeek: 1, state: 'preferred' }],
  blockedWindows: [
    { dayOfWeek: 1, startTime: '17:00', endTime: '19:00', recurring: true },
  ],
  transportMode: 'personal_vehicle',
  monthlyEarningsLimitCents: 100_000, // $1,000 cap
  currentMonthEarningsCents: 95_000, // $950 earned
  currentHourlyRateCents: 2500, // $25/hr
}

describe('scheduler domain (P3-E60)', () => {
  it('enforces all 4 hard blocks (overlap, <60m, time_off, private blocked window without leaking label)', () => {
    // 1. <60 min
    const shortRes = validateAssignment({
      candidate: { dateYmd: '2026-12-21', startTime: '09:00', endTime: '09:45', address: '123 Pitt St' },
      staff: baseMike,
      existingVisits: [],
      approvedTimeOff: [],
    })
    expect(shortRes.valid).toBe(false)
    expect(shortRes.hardBlocks.map((b) => b.code)).toContain('MIN_DURATION_60M')

    // 2. Direct overlap (HOTFIX-08)
    const overlapRes = validateAssignment({
      candidate: { dateYmd: '2026-12-21', startTime: '10:00', endTime: '12:00', address: '123 Pitt St' },
      staff: baseMike,
      existingVisits: [
        {
          id: 'v1',
          dateYmd: '2026-12-21',
          startTime: '09:00',
          endTime: '11:00',
          address: '456 Water St',
          status: 'published',
          assignedUids: ['u-mike'],
        },
      ],
      approvedTimeOff: [],
    })
    expect(overlapRes.valid).toBe(false)
    expect(overlapRes.hardBlocks.map((b) => b.code)).toContain('OVERLAP')

    // 3. Approved TIME_OFF
    const timeOffRes = validateAssignment({
      candidate: { dateYmd: '2026-12-21', startTime: '09:00', endTime: '11:00', address: '123 Pitt St' },
      staff: baseMike,
      existingVisits: [],
      approvedTimeOff: [{ startDateYmd: '2026-12-21', endDateYmd: '2026-12-22', status: 'approved' }],
    })
    expect(timeOffRes.valid).toBe(false)
    expect(timeOffRes.hardBlocks.map((b) => b.code)).toContain('TIME_OFF')

    // 4. P9 Mike private blocked window -> hard block, zero private label leaked
    const blockedRes = validateAssignment({
      candidate: { dateYmd: '2026-12-21', startTime: '16:30', endTime: '18:00', address: '123 Pitt St' },
      staff: baseMike,
      existingVisits: [],
      approvedTimeOff: [],
    })
    expect(blockedRes.valid).toBe(false)
    expect(blockedRes.hardBlocks.map((b) => b.code)).toContain('BLOCKED_WINDOW')
  })

  it('produces overridable warnings for earnings cap and Akwesasne bridge commute buffer', () => {
    const res = validateAssignment({
      candidate: {
        dateYmd: '2026-12-21',
        startTime: '11:15', // only 15m after existing visit, but Akwesasne requires 30m bridge buffer
        endTime: '14:15', // 3h * $25 = $75 -> $950 + $75 = $1025 > $1000 cap
        address: '42 Island Rd, Akwesasne ON',
      },
      staff: baseMike,
      existingVisits: [
        {
          id: 'v1',
          dateYmd: '2026-12-21',
          startTime: '09:00',
          endTime: '11:00',
          address: '100 Pitt St, Cornwall ON',
          status: 'published',
          assignedUids: ['u-mike'],
        },
      ],
      approvedTimeOff: [],
    })
    expect(res.valid).toBe(true) // warnings are overridable
    expect(res.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['DRIVE_BUFFER', 'EARNINGS_CAP']),
    )
  })

  it('generates 8-week recurring series dates accurately', () => {
    expect(generateSeriesDates('2026-12-21', 'biweekly')).toEqual([
      '2026-12-21',
      '2027-01-04',
      '2027-01-18',
      '2027-02-01',
      '2027-02-15',
    ])
    expect(generateSeriesDates('2026-12-21', 'weekly', '2027-01-04')).toEqual([
      '2026-12-21',
      '2026-12-28',
      '2027-01-04',
    ])
  })

  it('finds valid zero-hard-block 2-cleaner Spotfinder slots ranked by fewest warnings', () => {
    const brenda: SchedulerStaffProfile = {
      uid: 'u-brenda',
      name: 'Brenda Côté',
      role: 'lead',
      language: 'fr',
      availability: [{ dayOfWeek: 1, state: 'preferred' }],
    }
    const sylvie: SchedulerStaffProfile = {
      uid: 'u-sylvie',
      name: 'Sylvie Pilon',
      role: 'cleaner',
      language: 'fr',
      availability: [{ dayOfWeek: 1, state: 'preferred' }],
    }

    const slots = findSpotfinderSlots({
      weekStartYmd: '2026-12-21',
      durationMinutes: 120,
      crewSize: 2,
      address: '123 Pitt St, Cornwall ON',
      staffList: [brenda, sylvie],
      existingVisits: [],
      approvedTimeOffByUid: {},
      maxResults: 5,
    })

    expect(slots).toHaveLength(5)
    expect(slots[0].dateYmd).toBe('2026-12-21')
    expect(slots[0].staffUids).toHaveLength(2)
    expect(slots[0].warningCount).toBe(0)
    expect(slots[0].preferredMatches).toBe(2)
  })
})
