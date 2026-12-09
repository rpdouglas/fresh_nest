import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CAPACITY_SETTINGS,
  buildCapacityWeek,
  formatMinutesClock,
  formatOpenSlotsClipboard,
  formatStartWindow,
  isCleaningPosition,
  isExcludedShiftState,
  isOnCallPosition,
  isUnpublishedShiftState,
  normalizeCapacitySettings,
  type CapacityShiftInput,
} from './capacity'

const WEEK = '2026-12-14' // Monday

const iso = (date: string, hhmm: string) => `${date}T${hhmm}:00-05:00`

function makeShift(
  id: string,
  date: string,
  start: string,
  end: string,
  overrides: Partial<CapacityShiftInput> = {},
): CapacityShiftInput {
  return {
    id,
    state: 'PUBLISHED',
    startTime: iso(date, start),
    endTime: iso(date, end),
    timezone: 'America/Toronto',
    breakDuration: 0,
    client: { id: `c-${id}`, name: `Client ${id}` },
    assignee: { id: 'p-1', name: 'Brenda Côté' },
    jobSite: { name: 'Home', address: '123 Main St, Cornwall ON' },
    group: { name: 'Cleaning' },
    shiftPartners: [],
    ...overrides,
  }
}

function makePair(
  prefix: string,
  date: string,
  start: string,
  end: string,
  p1 = { id: 'p-1', name: 'Brenda Côté' },
  p2 = { id: 'p-2', name: 'Maya Okafor' },
  overrides: Partial<CapacityShiftInput> = {},
): [CapacityShiftInput, CapacityShiftInput] {
  const id1 = `${prefix}-a`
  const id2 = `${prefix}-b`
  return [
    makeShift(id1, date, start, end, {
      client: { id: `c-${prefix}`, name: `Client ${prefix}` },
      assignee: p1,
      shiftPartners: [{ id: id2, assignee: p2 }],
      ...overrides,
    }),
    makeShift(id2, date, start, end, {
      client: { id: `c-${prefix}`, name: `Client ${prefix}` },
      assignee: p2,
      shiftPartners: [{ id: id1, assignee: p1 }],
      ...overrides,
    }),
  ]
}

describe('normalizeCapacitySettings', () => {
  it('returns defaults for null/undefined/invalid payloads', () => {
    expect(normalizeCapacitySettings(null)).toEqual(DEFAULT_CAPACITY_SETTINGS)
    expect(normalizeCapacitySettings(undefined)).toEqual(DEFAULT_CAPACITY_SETTINGS)
    expect(
      normalizeCapacitySettings({
        teamsByDay: { mon: -1, tue: 99, wed: 2.5, thu: 4, fri: 0, sat: 2 } as never,
        windowStartMinutes: 1000,
        windowEndMinutes: 800,
        bufferMinutes: 90,
      }),
    ).toEqual({
      teamsByDay: { mon: 3, tue: 3, wed: 3, thu: 4, fri: 0, sat: 2 },
      windowStartMinutes: 480,
      windowEndMinutes: 900,
      bufferMinutes: 15,
      updatedAt: null,
      updatedBy: null,
    })
  })

  it('preserves valid custom settings', () => {
    const res = normalizeCapacitySettings({
      teamsByDay: { mon: 4, tue: 4, wed: 3, thu: 3, fri: 2, sat: 2 },
      windowStartMinutes: 450,
      windowEndMinutes: 960,
      bufferMinutes: 20,
      updatedAt: 1733760000000,
      updatedBy: 'lauren@freshnestco.ca',
    })
    expect(res.teamsByDay.mon).toBe(4)
    expect(res.windowStartMinutes).toBe(450)
    expect(res.windowEndMinutes).toBe(960)
    expect(res.bufferMinutes).toBe(20)
    expect(res.updatedBy).toBe('lauren@freshnestco.ca')
  })
})

describe('shift classification helpers', () => {
  it('classifies states and cleaning positions accurately', () => {
    expect(isExcludedShiftState('REJECTED')).toBe(true)
    expect(isExcludedShiftState('PUBLISHED')).toBe(false)
    expect(isUnpublishedShiftState('DRAFT')).toBe(true)
    expect(isUnpublishedShiftState('READY')).toBe(true)
    expect(isUnpublishedShiftState('PUBLISHED')).toBe(false)
    expect(isUnpublishedShiftState('OPENING')).toBe(false)

    expect(isOnCallPosition('On Call')).toBe(true)
    expect(isOnCallPosition('on_call')).toBe(true)
    expect(isCleaningPosition('Cleaning')).toBe(true)
    expect(isCleaningPosition('ISLAND 17 AIRBNB')).toBe(true)
    expect(isCleaningPosition('Deep Clean')).toBe(true)
    expect(isCleaningPosition('')).toBe(true)
    expect(isCleaningPosition(null)).toBe(true)
    expect(isCleaningPosition('Office')).toBe(false)
    expect(isCleaningPosition('Confirm')).toBe(false)
    expect(isCleaningPosition('On Call')).toBe(false)
  })
})

describe('buildCapacityWeek', () => {
  it('counts any position booked at a client (Regular Cleaning, Confirm) but not client-less office blocks', () => {
    const thu = '2026-12-17'
    const shifts = [
      makeShift('reg', thu, '08:00', '10:00', { group: { name: 'Regular Cleaning' }, state: 'DRAFT' }),
      makeShift('conf', thu, '11:00', '12:00', {
        group: { name: 'Confirm' },
        assignee: { id: 'p-2', name: 'Maya' },
      }),
      makeShift('office', thu, '08:00', '16:00', {
        group: { name: 'Office' },
        client: null,
        jobSite: null,
        assignee: { id: 'p-3', name: 'Admin' },
      }),
    ]
    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: DEFAULT_CAPACITY_SETTINGS,
    })
    const day = report.days[3]
    expect(day.visits.map((v) => v.key).sort()).toEqual(['conf', 'reg'])
    expect(day.unpublishedVisits).toBe(1)
  })

  it('computes exact 8:00 AM – 3:00 PM start windows with 15-min buffer and 2h visit length', () => {
    const mon = '2026-12-14'
    const shifts = [
      // Visit 1: 8:00–10:00, Visit 2: 11:30–13:30 (gap is 90m; minus 30m buffers = 60m < 120m => NO gap slot)
      ...makePair('v1', mon, '08:00', '10:00'),
      ...makePair('v2', mon, '11:30', '13:30'),
    ]
    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 2, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0 } },
      visitDurationMinutes: 120,
    })

    const monday = report.days[0]
    expect(monday.date).toBe(mon)
    expect(monday.lanes).toHaveLength(2)

    // Lane 1 (Brenda & Maya): no before slot, no middle slot, after slot 13:45–15:00
    const lane1 = monday.lanes[0]
    expect(lane1.kind).toBe('team')
    expect(lane1.visits).toHaveLength(2)
    expect(lane1.openSlots).toHaveLength(1)
    expect(lane1.openSlots[0].earliestStartMin).toBe(13 * 60 + 45)
    expect(lane1.openSlots[0].latestStartMin).toBe(15 * 60)

    // Lane 2 (Open team): open all day 08:00–15:00
    const lane2 = monday.lanes[1]
    expect(lane2.kind).toBe('open_team')
    expect(lane2.openSlots).toHaveLength(1)
    expect(lane2.openSlots[0].isAllDay).toBe(true)
    expect(lane2.openSlots[0].earliestStartMin).toBe(8 * 60)
    expect(lane2.openSlots[0].latestStartMin).toBe(15 * 60)
  })

  it('opens a middle gap when duration shrinks to fit buffer + duration + buffer', () => {
    const mon = '2026-12-14'
    // 08:00–10:00 and 12:00–14:00 -> gap 10:15 to 11:45 = 90m -> fits 90m (1.5h) at exact 10:15, does NOT fit 120m
    const shifts = [...makePair('v1', mon, '08:00', '10:00'), ...makePair('v2', mon, '12:00', '14:00')]

    const r120 = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 1, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0 } },
      visitDurationMinutes: 120,
    })
    expect(r120.days[0].lanes[0].openSlots.map((s) => [s.earliestStartMin, s.latestStartMin])).toEqual([[14 * 60 + 15, 15 * 60]])

    const r90 = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 1, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0 } },
      visitDurationMinutes: 90,
    })
    expect(r90.days[0].lanes[0].openSlots.map((s) => [s.earliestStartMin, s.latestStartMin])).toEqual([
      [10 * 60 + 15, 10 * 60 + 15],
      [14 * 60 + 15, 15 * 60],
    ])
  })

  it('closes after-visit slot when end + buffer exceeds 3:00 PM (e.g. 2:50 PM + 15m = 3:05 PM)', () => {
    const mon = '2026-12-14'
    const shifts = [
      ...makePair('v1', mon, '12:00', '14:50'),
    ]
    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 1, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0 } },
      visitDurationMinutes: 120,
    })
    // Before slot: 08:00 to 12:00 - 15m - 120m = 09:45; After slot: none
    expect(report.days[0].lanes[0].openSlots.map((s) => [s.earliestStartMin, s.latestStartMin])).toEqual([[8 * 60, 9 * 60 + 45]])
  })

  it('includes published, unpublished (DRAFT/READY), and unassigned shifts by default and respects stateFilter', () => {
    const tue = '2026-12-15'
    const shifts = [
      ...makePair('pub', tue, '08:00', '11:00', { id: 'p-1', name: 'Brenda' }, { id: 'p-2', name: 'Maya' }, { state: 'PUBLISHED' }),
      ...makePair('draft', tue, '08:00', '11:00', { id: 'p-3', name: 'Alex' }, { id: 'p-4', name: 'Sam' }, { state: 'DRAFT' }),
      makeShift('open1', tue, '08:00', '11:00', { state: 'OPENING', assignee: null }),
      makeShift('rej', tue, '08:00', '11:00', { state: 'REJECTED', assignee: { id: 'p-5', name: 'NoShow' } }),
      makeShift('off', tue, '08:00', '16:00', {
        group: { name: 'Office' },
        client: null,
        jobSite: null,
        assignee: { id: 'p-6', name: 'Admin' },
      }),
      makeShift('oc', tue, '08:00', '16:00', { group: { name: 'On Call' }, client: null, jobSite: null, assignee: { id: 'p-7', name: 'Carla' } }),
    ]

    const all = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 0, tue: 3, wed: 0, thu: 0, fri: 0, sat: 0 } },
    })
    const dayAll = all.days[1]
    expect(dayAll.visits).toHaveLength(3)
    expect(dayAll.publishedVisits).toBe(2) // pub + open1 (OPENING is published unassigned)
    expect(dayAll.unpublishedVisits).toBe(1) // draft
    expect(dayAll.unassignedVisits).toBe(1)
    expect(dayAll.activeLanes).toBe(3) // 2 assigned teams + 1 unassigned lane
    expect(dayAll.openTeamCount).toBe(0)
    expect(dayAll.onCall).toHaveLength(1)
    expect(dayAll.onCall[0].person?.name).toBe('Carla')

    const pubOnly = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 0, tue: 3, wed: 0, thu: 0, fri: 0, sat: 0 } },
      stateFilter: 'published',
    })
    expect(pubOnly.days[1].visits).toHaveLength(2)
    expect(pubOnly.days[1].openTeamCount).toBe(1)

    const unpubOnly = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 0, tue: 3, wed: 0, thu: 0, fri: 0, sat: 0 } },
      stateFilter: 'unpublished',
    })
    expect(unpubOnly.days[1].visits).toHaveLength(1)
    expect(unpubOnly.days[1].visits[0].publishStatus).toBe('unpublished')
  })

  it('packs a cleaner switching partners mid-day onto the same lane without inflating simultaneous teams', () => {
    const wed = '2026-12-16'
    const brenda = { id: 'p-1', name: 'Brenda' }
    const maya = { id: 'p-2', name: 'Maya' }
    const carla = { id: 'p-3', name: 'Carla' }

    const shifts = [
      ...makePair('am', wed, '08:00', '11:00', brenda, maya),
      ...makePair('pm', wed, '12:00', '14:00', brenda, carla),
    ]
    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 0, tue: 0, wed: 2, thu: 0, fri: 0, sat: 0 } },
    })
    const day = report.days[2]
    expect(day.activeLanes).toBe(1)
    expect(day.openTeamCount).toBe(1)
    expect(day.lanes[0].visits).toHaveLength(2)
  })

  it('marks solo cleaning visits and flags >10h/day and >44h/week overtime warnings on open slots', () => {
    const mon = '2026-12-14'
    const soloCleaner = { id: 'p-1', name: 'Brenda' }
    const shifts: CapacityShiftInput[] = [
      // Mon: 8.5h already booked (06:00–14:30), so adding a 2h visit at 14:45 pushes daily > 10h
      makeShift('m1', mon, '06:00', '14:30', { assignee: soloCleaner }),
      // Tue–Fri: 9h/day each = 36h -> total weekly = 44.5h already!
      makeShift('t1', '2026-12-15', '08:00', '17:00', { assignee: soloCleaner }),
      makeShift('w1', '2026-12-16', '08:00', '17:00', { assignee: soloCleaner }),
      makeShift('th1', '2026-12-17', '08:00', '17:00', { assignee: soloCleaner }),
      makeShift('f1', '2026-12-18', '08:00', '17:00', { assignee: soloCleaner }),
    ]

    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts,
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 1, tue: 1, wed: 1, thu: 1, fri: 1, sat: 0 } },
      visitDurationMinutes: 120,
    })

    const lane = report.days[0].lanes[0]
    expect(lane.hasSoloVisit).toBe(true)
    expect(lane.visits[0].isSolo).toBe(true)
    expect(lane.openSlots).toHaveLength(1)
    expect(lane.openSlots[0].earliestStartMin).toBe(14 * 60 + 45)
    expect(lane.openSlots[0].overDailyLimit).toBe(true)
    expect(lane.openSlots[0].overWeeklyLimit).toBe(true)
    // All open slots have warnings => day status is 'tight', not 'open'
    expect(report.days[0].status).toBe('tight')
  })

  it('supports temporary per-day team overrides and hides Sunday unless Sunday shifts exist', () => {
    const sat = '2026-12-19'
    const sun = '2026-12-20'

    const withoutSun = buildCapacityWeek({
      weekStart: WEEK,
      shifts: [],
      settings: DEFAULT_CAPACITY_SETTINGS,
      dayTeamOverrides: { [sat]: 3 },
    })
    expect(withoutSun.days[5].defaultTeams).toBe(1)
    expect(withoutSun.days[5].effectiveTeams).toBe(3)
    expect(withoutSun.days[5].isOverridden).toBe(true)
    expect(withoutSun.days[5].openTeamCount).toBe(3)
    expect(withoutSun.sunday).toBeNull()

    const withSun = buildCapacityWeek({
      weekStart: WEEK,
      shifts: [...makePair('sun1', sun, '11:00', '13:00', undefined, undefined, { group: { name: 'AirBnB' } })],
      settings: DEFAULT_CAPACITY_SETTINGS,
    })
    expect(withSun.sunday).not.toBeNull()
    expect(withSun.sunday?.date).toBe(sun)
    expect(withSun.sunday?.visits).toHaveLength(1)
  })
})

describe('formatting & clipboard output', () => {
  it('formats EN and FR clocks and clipboard availability cleanly', () => {
    expect(formatMinutesClock(480, 'en')).toBe('8:00 AM')
    expect(formatMinutesClock(900, 'en')).toBe('3:00 PM')
    expect(formatMinutesClock(480, 'fr')).toBe('8 h 00')
    expect(formatMinutesClock(900, 'fr')).toBe('15 h 00')
    expect(formatStartWindow(615, 615, 'en')).toBe('10:15 AM')
    expect(formatStartWindow(615, 900, 'en')).toBe('10:15 AM – 3:00 PM')

    const report = buildCapacityWeek({
      weekStart: WEEK,
      shifts: [],
      settings: { ...DEFAULT_CAPACITY_SETTINGS, teamsByDay: { mon: 2, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0 } },
      visitDurationMinutes: 120,
    })

    const enText = formatOpenSlotsClipboard(report, 'en')
    expect(enText).toContain('Availability (2h clean)')
    expect(enText).toContain('8:00 AM – 3:00 PM (2 teams)')

    const frText = formatOpenSlotsClipboard(report, 'fr')
    expect(frText).toContain('Disponibilités (2 h)')
    expect(frText).toContain('8 h 00 – 15 h 00 (2 équipes)')
  })
})
