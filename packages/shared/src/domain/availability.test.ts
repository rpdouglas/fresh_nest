import { describe, expect, it } from 'vitest'
import {
  dateRangesOverlap,
  defaultWeeklyAvailability,
  isValidDateRangeYmd,
  resolveDayAvailability,
} from './availability'

describe('availability domain (P3-E59)', () => {
  it('validates YYYY-MM-DD ranges and detects overlaps cleanly', () => {
    expect(isValidDateRangeYmd('2026-12-21', '2026-12-23')).toBe(true)
    expect(isValidDateRangeYmd('2026-12-21', '2026-12-21')).toBe(true)
    expect(isValidDateRangeYmd('2026-12-24', '2026-12-21')).toBe(false)
    expect(isValidDateRangeYmd('bad', '2026-12-21')).toBe(false)

    expect(dateRangesOverlap('2026-12-21', '2026-12-23', '2026-12-23', '2026-12-25')).toBe(true)
    expect(dateRangesOverlap('2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25')).toBe(false)
  })

  it('resolves 4-state availability with approved time-off taking precedence', () => {
    const weekly = defaultWeeklyAvailability()
    // 2026-12-21 is Monday (available), 2026-12-26 is Saturday (unavailable)
    expect(resolveDayAvailability('2026-12-21', weekly, [])).toBe('available')
    expect(resolveDayAvailability('2026-12-26', weekly, [])).toBe('unavailable')

    // Pending time-off does NOT override; approved time-off DOES override
    expect(
      resolveDayAvailability('2026-12-21', weekly, [
        { startDateYmd: '2026-12-21', endDateYmd: '2026-12-22', status: 'pending' },
      ]),
    ).toBe('available')
    expect(
      resolveDayAvailability('2026-12-21', weekly, [
        { startDateYmd: '2026-12-21', endDateYmd: '2026-12-22', status: 'approved' },
      ]),
    ).toBe('time_off')
  })
})
