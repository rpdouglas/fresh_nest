import { describe, expect, it } from 'vitest'
import { comparePeriodParity, roundQuarterHourMinutes, type ParityTimesheetEntry } from './parity'

const entry = (overrides: Partial<ParityTimesheetEntry> = {}): ParityTimesheetEntry => ({
  id: 't1',
  date: '2026-12-14',
  employeeKey: 'emp-1',
  employeeName: 'Brenda Côté',
  clientKey: 'cli-1',
  clientName: 'Diane Lafleur',
  minutes: 120,
  ...overrides,
})

describe('parity domain engine (P3-E54)', () => {
  it('rounds minutes to nearest 15-minute increment', () => {
    expect(roundQuarterHourMinutes(0)).toBe(0)
    expect(roundQuarterHourMinutes(60)).toBe(60)
    expect(roundQuarterHourMinutes(67)).toBe(60)
    expect(roundQuarterHourMinutes(68)).toBe(75)
    expect(roundQuarterHourMinutes(120)).toBe(120)
  })

  it('passes parity gate when Camelo and Native match after 15-min rounding', () => {
    const res = comparePeriodParity({
      periodStart: '2026-12-11',
      camelo: [entry({ minutes: 122 })],
      native: [entry({ minutes: 118 })],
      now: 1_700_000_000_000,
    })
    expect(res.passesGate).toBe(true)
    expect(res.unexplainedCount).toBe(0)
    expect(res.explainedCount).toBe(0)
    expect(res.matchCount).toBe(3)
  })

  it('classifies annotated Camelo ghost-duplicate differences as explained', () => {
    const res = comparePeriodParity({
      periodStart: '2026-12-11',
      camelo: [entry({ minutes: 120 }), entry({ id: 't2', minutes: 120, explainedReason: 'camelo_ghost_duplicate' })],
      native: [entry({ minutes: 120 })],
    })
    expect(res.passesGate).toBe(true)
    expect(res.explainedCount).toBe(1)
    expect(res.unexplainedCount).toBe(0)
    const empDiff = res.items.find((i) => i.dimension === 'employee_day_minutes')
    expect(empDiff?.bucket).toBe('explained')
    expect(empDiff?.reason).toBe('camelo_ghost_duplicate')
  })

  it('fails parity gate on unexplained hour or crew mismatches', () => {
    const res = comparePeriodParity({
      periodStart: '2026-12-11',
      camelo: [entry({ minutes: 120 })],
      native: [entry({ minutes: 150, employeeKey: 'emp-2', employeeName: 'Jasmine' })],
    })
    expect(res.passesGate).toBe(false)
    expect(res.unexplainedCount).toBeGreaterThan(0)
  })
})
