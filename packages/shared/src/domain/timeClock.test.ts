import { describe, expect, it } from 'vitest'
import {
  addCalendarDays,
  deriveNativeTimesheet,
  deriveVisitClockState,
  evaluateGeofence,
  haversineMeters,
  isAccessNoteWindow,
  weekBoundsMondayToSunday,
} from './timeClock'

describe('timeClock domain (P3-E58)', () => {
  it('computes Haversine distance accurately and flags >250m or missing GPS', () => {
    // Cornwall ON ~110m apart
    const near = haversineMeters(45.0213, -74.7303, 45.0222, -74.7303)
    expect(near).toBeGreaterThan(80)
    expect(near).toBeLessThan(130)

    expect(evaluateGeofence({ lat: 45.0222, lng: -74.7303 }, { lat: 45.0213, lng: -74.7303 })).toEqual({
      distanceM: near,
      flagged: false,
      reasonRequired: false,
    })

    // ~1.1km away -> flagged (flag-only, never blocking)
    const farEval = evaluateGeofence({ lat: 45.0313, lng: -74.7303 }, { lat: 45.0213, lng: -74.7303 })
    expect(farEval.flagged).toBe(true)
    expect(farEval.reasonRequired).toBe(true)
    expect(farEval.distanceM).toBeGreaterThan(1000)

    // Missing GPS when site has coords -> flagged
    expect(evaluateGeofence(null, { lat: 45.0213, lng: -74.7303 })).toEqual({
      distanceM: null,
      flagged: true,
      reasonRequired: true,
    })

    // Site without coords -> not flagged
    expect(evaluateGeofence(null, { lat: null, lng: null })).toEqual({
      distanceM: null,
      flagged: false,
      reasonRequired: false,
    })
  })

  it('restricts access note reveal window strictly to today and tomorrow', () => {
    expect(isAccessNoteWindow('2026-12-20', '2026-12-21', '2026-12-22')).toBe(false)
    expect(isAccessNoteWindow('2026-12-21', '2026-12-21', '2026-12-22')).toBe(true)
    expect(isAccessNoteWindow('2026-12-22', '2026-12-21', '2026-12-22')).toBe(true)
    expect(isAccessNoteWindow('2026-12-23', '2026-12-21', '2026-12-22')).toBe(false)
  })

  it('computes Monday-to-Sunday week bounds cleanly', () => {
    // 2026-12-21 is Monday
    expect(weekBoundsMondayToSunday('2026-12-21')).toEqual({
      weekStartYmd: '2026-12-21',
      weekEndYmd: '2026-12-27',
    })
    // 2026-12-27 is Sunday
    expect(weekBoundsMondayToSunday('2026-12-27')).toEqual({
      weekStartYmd: '2026-12-21',
      weekEndYmd: '2026-12-27',
    })
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('derives visit clock state, break minutes, and net worked minutes', () => {
    const t0 = Date.parse('2026-12-21T13:30:00Z')
    const tArrive = Date.parse('2026-12-21T14:00:00Z')
    const tBreakStart = Date.parse('2026-12-21T15:00:00Z')
    const tBreakEnd = Date.parse('2026-12-21T15:15:00Z')
    const tDepart = Date.parse('2026-12-21T16:30:00Z')

    expect(deriveVisitClockState([]).status).toBe('not_started')
    expect(deriveVisitClockState([{ eventType: 'on_the_way', deviceAtMs: t0, serverAtMs: t0 }]).canClockIn).toBe(true)

    const inProgress = deriveVisitClockState([
      { eventType: 'arrive', deviceAtMs: tArrive, serverAtMs: tArrive },
      { eventType: 'break_start', deviceAtMs: tBreakStart, serverAtMs: tBreakStart },
    ])
    expect(inProgress.status).toBe('on_break')
    expect(inProgress.canEndBreak).toBe(true)
    expect(inProgress.canClockOut).toBe(true)

    const done = deriveVisitClockState([
      { eventType: 'on_the_way', deviceAtMs: t0, serverAtMs: t0 },
      { eventType: 'arrive', deviceAtMs: tArrive, serverAtMs: tArrive },
      { eventType: 'break_start', deviceAtMs: tBreakStart, serverAtMs: tBreakStart },
      { eventType: 'break_end', deviceAtMs: tBreakEnd, serverAtMs: tBreakEnd },
      { eventType: 'depart', deviceAtMs: tDepart, serverAtMs: tDepart },
    ])
    expect(done.status).toBe('clocked_out')
    expect(done.breakMinutes).toBe(15)
    expect(done.workedMinutes).toBe(135)
    expect(done.canClockIn).toBe(false)
    expect(done.canClockOut).toBe(false)

    // P3-E59: deriveNativeTimesheet
    const sheet = deriveNativeTimesheet('u-brenda', 'camelo:shift-1', 'camelo', [
      { eventType: 'arrive', deviceAtMs: tArrive, serverAtMs: tArrive, geofenceFlagged: true, geofenceReason: 'Basement signal' },
      { eventType: 'break_start', deviceAtMs: tBreakStart, serverAtMs: tBreakStart, geofenceFlagged: false, geofenceReason: null },
      { eventType: 'break_end', deviceAtMs: tBreakEnd, serverAtMs: tBreakEnd, geofenceFlagged: false, geofenceReason: null },
      { eventType: 'depart', deviceAtMs: tDepart, serverAtMs: tDepart, geofenceFlagged: false, geofenceReason: null },
    ])
    expect(sheet.status).toBe('submitted')
    expect(sheet.workedMinutes).toBe(135)
    expect(sheet.breakMinutes).toBe(15)
    expect(sheet.geofenceFlagged).toBe(true)
    expect(sheet.geofenceReasons).toEqual(['Basement signal'])
    expect(sheet.eventCount).toBe(4)
  })
})
