/**
 * P3-E49: Upcoming Week Capacity Report — Pure Domain Engine.
 *
 * Single source of truth shared between `apps/ops` (via `@freshnest/shared`) and
 * `functions-ops` (synced into `functions-ops/src/shared/capacity.ts` and guarded
 * by a byte-for-byte parity test in `functions-ops/src/core.test.ts`).
 *
 * Rules (Owner-approved 2026-12-09):
 *  - Capacity is measured by cleaning team lanes (pairs of 2) against configurable
 *    Mon–Sat daily team targets (`scheduleSettings/capacity`, default Mon–Fri 3, Sat 1).
 *  - Start-time window (default 08:00–15:00 America/Toronto): a new visit may START
 *    anytime within [windowStartMinutes, windowEndMinutes] inclusive (finishing after
 *    windowEndMinutes if needed).
 *  - Travel/turnaround buffer between visits (default 15 min) + selectable visit
 *    duration filter (default 120 min; quick pills 60 / 90 / 120 / 180 / 240 min).
 *  - Published shifts, Unpublished shifts (DRAFT / READY), and Unassigned visits
 *    (OPENING or assignee == null) all consume capacity by default, with a live
 *    filter toggle (all / published / unpublished).
 *  - Cleaning positions only (Cleaning, AirBnB, Deep Clean, or blank position);
 *    REJECTED shifts and non-cleaning roles (Office, Confirm, etc.) are excluded;
 *    On Call shifts are excluded from team load and listed as backup staff.
 *  - Solo cleaning visits occupy a team lane with a `Solo` flag so cleaners are
 *    never double-booked.
 *  - Open slots that would push a cleaner past 10h/day or 44h/week remain visible
 *    as open capacity with advisory warning flags (`overDailyLimit`, `overWeeklyLimit`).
 */

export const CAPACITY_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type CapacityWeekday = (typeof CAPACITY_WEEKDAYS)[number]

export type CapacityTeamsByDay = Record<CapacityWeekday, number>

export interface CapacitySettings {
  teamsByDay: CapacityTeamsByDay
  /** Minutes from local midnight (America/Toronto), e.g. 480 = 08:00. */
  windowStartMinutes: number
  /** Minutes from local midnight (America/Toronto), e.g. 900 = 15:00. */
  windowEndMinutes: number
  /** Travel / turnaround buffer between visits in minutes (default 15). */
  bufferMinutes: number
  updatedAt: number | null
  updatedBy: string | null
}

export type CapacityPatch = Pick<
  CapacitySettings,
  'teamsByDay' | 'windowStartMinutes' | 'windowEndMinutes' | 'bufferMinutes'
>

export const CAPACITY_DURATION_OPTIONS = [60, 90, 120, 180, 240] as const

export const CAPACITY_BOUNDS = {
  teams: { min: 0, max: 12 },
  windowMinutes: { min: 300, max: 1260 },
  bufferMinutes: { min: 0, max: 60 },
} as const

export const DEFAULT_CAPACITY_TEAMS: Readonly<CapacityTeamsByDay> = {
  mon: 3,
  tue: 3,
  wed: 3,
  thu: 3,
  fri: 3,
  sat: 1,
}

export const DEFAULT_CAPACITY_SETTINGS: Readonly<CapacitySettings> = {
  teamsByDay: { ...DEFAULT_CAPACITY_TEAMS },
  windowStartMinutes: 8 * 60,
  windowEndMinutes: 15 * 60,
  bufferMinutes: 15,
  updatedAt: null,
  updatedBy: null,
}

export const DEFAULT_LONG_DAY_MINUTES = 10 * 60
export const DEFAULT_OVERTIME_MINUTES = 44 * 60
export const CAPACITY_TZ = 'America/Toronto'

function intInRange(val: unknown, fallback: number, min: number, max: number): number {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max ? val : fallback
}

export function normalizeCapacitySettings(
  raw?: Partial<Record<keyof CapacitySettings, unknown>> | null,
): CapacitySettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_CAPACITY_SETTINGS,
      teamsByDay: { ...DEFAULT_CAPACITY_TEAMS },
    }
  }

  const rawTeams =
    raw.teamsByDay && typeof raw.teamsByDay === 'object'
      ? (raw.teamsByDay as Partial<Record<CapacityWeekday, unknown>>)
      : {}

  const teamsByDay: CapacityTeamsByDay = {
    mon: intInRange(rawTeams.mon, DEFAULT_CAPACITY_TEAMS.mon, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
    tue: intInRange(rawTeams.tue, DEFAULT_CAPACITY_TEAMS.tue, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
    wed: intInRange(rawTeams.wed, DEFAULT_CAPACITY_TEAMS.wed, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
    thu: intInRange(rawTeams.thu, DEFAULT_CAPACITY_TEAMS.thu, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
    fri: intInRange(rawTeams.fri, DEFAULT_CAPACITY_TEAMS.fri, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
    sat: intInRange(rawTeams.sat, DEFAULT_CAPACITY_TEAMS.sat, CAPACITY_BOUNDS.teams.min, CAPACITY_BOUNDS.teams.max),
  }

  let windowStartMinutes = intInRange(
    raw.windowStartMinutes,
    DEFAULT_CAPACITY_SETTINGS.windowStartMinutes,
    CAPACITY_BOUNDS.windowMinutes.min,
    CAPACITY_BOUNDS.windowMinutes.max,
  )
  let windowEndMinutes = intInRange(
    raw.windowEndMinutes,
    DEFAULT_CAPACITY_SETTINGS.windowEndMinutes,
    CAPACITY_BOUNDS.windowMinutes.min,
    CAPACITY_BOUNDS.windowMinutes.max,
  )
  if (windowStartMinutes >= windowEndMinutes) {
    windowStartMinutes = DEFAULT_CAPACITY_SETTINGS.windowStartMinutes
    windowEndMinutes = DEFAULT_CAPACITY_SETTINGS.windowEndMinutes
  }

  return {
    teamsByDay,
    windowStartMinutes,
    windowEndMinutes,
    bufferMinutes: intInRange(
      raw.bufferMinutes,
      DEFAULT_CAPACITY_SETTINGS.bufferMinutes,
      CAPACITY_BOUNDS.bufferMinutes.min,
      CAPACITY_BOUNDS.bufferMinutes.max,
    ),
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : null,
    updatedBy: typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? raw.updatedBy.trim() : null,
  }
}

export type CapacityStateFilter = 'all' | 'published' | 'unpublished'
export type VisitPublishStatus = 'published' | 'unpublished' | 'mixed'
export type CapacityDayStatus = 'open' | 'tight' | 'full'

export interface CapacityPerson {
  id: string
  name: string | null
}

export interface CapacityShiftInput {
  id: string
  state: string | null
  startTime: string
  endTime: string
  timezone?: string | null
  breakDuration?: number | null
  client?: { id: string; name: string | null } | null
  assignee?: CapacityPerson | null
  jobSite?: { name: string | null; address?: string | null } | null
  group?: { name: string | null } | null
  shiftPartners?: { id: string; assignee: CapacityPerson | null }[] | null
}

export interface CapacityVisit {
  key: string
  date: string
  startIso: string
  endIso: string
  tz: string
  startMin: number
  endMin: number
  durationMinutes: number
  clientName: string | null
  siteName: string | null
  address: string | null
  positions: string[]
  cleaners: CapacityPerson[]
  unassignedSlots: number
  totalSlots: number
  isUnassigned: boolean
  isSolo: boolean
  publishStatus: VisitPublishStatus
  states: string[]
}

export interface CapacityOnCallPerson {
  shiftId: string
  person: CapacityPerson | null
  startMin: number
  endMin: number
  publishStatus: 'published' | 'unpublished'
}

export interface CapacityOpenSlot {
  key: string
  earliestStartMin: number
  latestStartMin: number
  gapStartMin: number
  gapEndMin: number
  isAllDay: boolean
  overDailyLimit: boolean
  overWeeklyLimit: boolean
  projectedDailyMinutes: number
  projectedWeeklyMinutes: number
}

export interface CapacityTeamLane {
  key: string
  kind: 'team' | 'unassigned' | 'open_team'
  cleaners: CapacityPerson[]
  visits: CapacityVisit[]
  openSlots: CapacityOpenSlot[]
  bookedMinutes: number
  hasSoloVisit: boolean
  maxCleanerDailyMinutes: number
  maxCleanerWeeklyMinutes: number
}

export interface CapacityDay {
  date: string
  weekday: CapacityWeekday
  defaultTeams: number
  effectiveTeams: number
  isOverridden: boolean
  activeLanes: number
  lanes: CapacityTeamLane[]
  visits: CapacityVisit[]
  publishedVisits: number
  unpublishedVisits: number
  unassignedVisits: number
  openSlotCount: number
  openTeamCount: number
  bookedMinutes: number
  availableMinutes: number
  utilizationPct: number
  status: CapacityDayStatus
  onCall: CapacityOnCallPerson[]
}

export interface CapacitySundaySummary {
  date: string
  visits: CapacityVisit[]
  onCall: CapacityOnCallPerson[]
}

export interface CapacityWeekTotals {
  visits: number
  publishedVisits: number
  unpublishedVisits: number
  unassignedVisits: number
  openSlots: number
  openTeams: number
  bookedMinutes: number
  availableMinutes: number
  utilizationPct: number
  daysWithOpenings: number
}

export interface CapacityWeekReport {
  weekStart: string
  settings: CapacitySettings
  stateFilter: CapacityStateFilter
  visitDurationMinutes: number
  days: CapacityDay[]
  sunday: CapacitySundaySummary | null
  totals: CapacityWeekTotals
}

export interface BuildCapacityWeekInput {
  /** Monday YYYY-MM-DD in America/Toronto. */
  weekStart: string
  shifts: readonly CapacityShiftInput[]
  settings: CapacitySettings
  stateFilter?: CapacityStateFilter
  visitDurationMinutes?: number
  /** Temporary per-day team overrides keyed by YYYY-MM-DD (not persisted). */
  dayTeamOverrides?: Readonly<Record<string, number>>
  longDayMinutes?: number
  overtimeMinutes?: number
}

const EXCLUDED_STATES = new Set(['REJECTED'])
const UNPUBLISHED_STATES = new Set(['DRAFT', 'READY'])

export function isExcludedShiftState(state: string | null | undefined): boolean {
  return EXCLUDED_STATES.has((state ?? '').trim().toUpperCase())
}

export function isUnpublishedShiftState(state: string | null | undefined): boolean {
  return UNPUBLISHED_STATES.has((state ?? '').trim().toUpperCase())
}

export function isOnCallPosition(position: string | null | undefined): boolean {
  return (position ?? '').replace(/[\s_-]+/g, '').toLowerCase() === 'oncall'
}

/**
 * Matches cleaning work that consumes a cleaning team slot (Cleaning, AirBnB,
 * Deep Clean, or blank/missing position), matching `teamPosition()` in scheduleCheck.ts.
 */
export function isCleaningPosition(position: string | null | undefined): boolean {
  const p = (position ?? '').replace(/[\s_-]+/g, '').toLowerCase()
  if (p === 'oncall') return false
  if (p.includes('airbnb')) return true
  if (p.startsWith('deepclean')) return true
  return p === 'cleaning' || p === ''
}

function addDaysCalendar(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const yyyy = String(dt.getUTCFullYear()).padStart(4, '0')
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function localDateAndMinutes(iso: string, tz: string): { date: string; minutes: number } {
  const d = new Date(iso)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  const hourRaw = Number(get('hour'))
  const hour = hourRaw === 24 ? 0 : hourRaw
  const minute = Number(get('minute'))
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: hour * 60 + minute,
  }
}

function shiftSpanMinutes(s: CapacityShiftInput): { date: string; startMin: number; endMin: number; tz: string } {
  const tz = s.timezone || CAPACITY_TZ
  const start = localDateAndMinutes(s.startTime, tz)
  const startMs = Date.parse(s.startTime)
  const endMs = Date.parse(s.endTime)
  const durMin = Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, Math.round((endMs - startMs) / 60_000)) : 0
  return {
    date: start.date,
    startMin: start.minutes,
    endMin: start.minutes + durMin,
    tz,
  }
}

function shiftWorkMinutes(s: CapacityShiftInput): number {
  const startMs = Date.parse(s.startTime)
  const endMs = Date.parse(s.endTime)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 0
  return Math.max(0, Math.round((endMs - startMs) / 60_000) - (s.breakDuration ?? 0))
}

const byPersonName = (a: CapacityPerson, b: CapacityPerson) =>
  (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id)

function matchesStateFilter(state: string | null | undefined, filter: CapacityStateFilter): boolean {
  if (filter === 'all') return true
  const unpub = isUnpublishedShiftState(state)
  return filter === 'unpublished' ? unpub : !unpub
}

function mergeVisitsForCapacity(shifts: readonly CapacityShiftInput[]): CapacityVisit[] {
  const byId = new Map(shifts.map((s) => [s.id, s]))
  const parent = new Map(shifts.map((s) => [s.id, s.id]))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    parent.set(id, root)
    return root
  }
  for (const s of shifts) {
    for (const p of s.shiftPartners ?? []) {
      if (byId.has(p.id)) parent.set(find(p.id), find(s.id))
    }
  }

  const groups = new Map<string, CapacityShiftInput[]>()
  for (const s of shifts) {
    const root = find(s.id)
    if (!groups.has(root)) groups.set(root, [])
    groups.get(root)!.push(s)
  }

  const visits: CapacityVisit[] = []
  for (const group of groups.values()) {
    group.sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id))
    const first = group[0]
    const firstSpan = shiftSpanMinutes(first)

    let latestEndIso = first.endTime
    let latestEndMin = firstSpan.endMin
    for (const s of group) {
      const sp = shiftSpanMinutes(s)
      if (Date.parse(s.endTime) > Date.parse(latestEndIso)) latestEndIso = s.endTime
      if (sp.date === firstSpan.date && sp.endMin > latestEndMin) {
        latestEndMin = sp.endMin
      } else if (sp.date !== firstSpan.date) {
        const diffMin = Math.max(0, Math.round((Date.parse(s.endTime) - Date.parse(first.startTime)) / 60_000))
        if (firstSpan.startMin + diffMin > latestEndMin) latestEndMin = firstSpan.startMin + diffMin
      }
    }

    const cleanersMap = new Map<string, CapacityPerson>()
    let unassignedSlots = 0
    for (const s of group) {
      const upper = (s.state ?? '').trim().toUpperCase()
      if (!s.assignee || upper === 'OPENING') {
        unassignedSlots++
      } else {
        cleanersMap.set(s.assignee.id, s.assignee)
      }
    }
    const cleaners = [...cleanersMap.values()].sort(byPersonName)
    const positions = [...new Set(group.map((s) => s.group?.name?.trim()).filter((x): x is string => !!x))]
    const states = [...new Set(group.map((s) => (s.state ?? '').trim().toUpperCase()).filter(Boolean))]
    const unpubCount = group.filter((s) => isUnpublishedShiftState(s.state)).length
    const publishStatus: VisitPublishStatus =
      unpubCount === 0 ? 'published' : unpubCount === group.length ? 'unpublished' : 'mixed'

    const client = group.find((s) => s.client?.name)?.client ?? group.find((s) => s.client)?.client ?? null
    const jobSite = group.find((s) => s.jobSite?.name || s.jobSite?.address)?.jobSite ?? group.find((s) => s.jobSite)?.jobSite ?? null

    visits.push({
      key: group.map((s) => s.id).sort().join('+'),
      date: firstSpan.date,
      startIso: first.startTime,
      endIso: latestEndIso,
      tz: firstSpan.tz,
      startMin: firstSpan.startMin,
      endMin: Math.max(firstSpan.startMin, latestEndMin),
      durationMinutes: Math.max(0, latestEndMin - firstSpan.startMin),
      clientName: client?.name?.trim() || null,
      siteName: jobSite?.name?.trim() || null,
      address: jobSite?.address?.trim() || null,
      positions,
      cleaners,
      unassignedSlots,
      totalSlots: group.length,
      isUnassigned: cleaners.length === 0 || unassignedSlots > 0,
      isSolo: cleaners.length === 1 && unassignedSlots === 0,
      publishStatus,
      states,
    })
  }

  return visits.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin || a.key.localeCompare(b.key))
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

function mergeBusyIntervals(visits: readonly CapacityVisit[]): { start: number; end: number }[] {
  if (visits.length === 0) return []
  const sorted = [...visits].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
  const merged: { start: number; end: number }[] = [{ start: sorted[0].startMin, end: sorted[0].endMin }]
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]
    const last = merged[merged.length - 1]
    if (cur.startMin <= last.end) {
      if (cur.endMin > last.end) last.end = cur.endMin
    } else {
      merged.push({ start: cur.startMin, end: cur.endMin })
    }
  }
  return merged
}

function computeOpenSlotsForLane(
  laneKey: string,
  visits: readonly CapacityVisit[],
  cleaners: readonly CapacityPerson[],
  date: string,
  settings: CapacitySettings,
  visitDurationMinutes: number,
  cleanerDailyMinutes: ReadonlyMap<string, number>,
  cleanerWeeklyMinutes: ReadonlyMap<string, number>,
  longDayMinutes: number,
  overtimeMinutes: number,
): { slots: CapacityOpenSlot[]; maxDaily: number; maxWeekly: number } {
  const { windowStartMinutes: wStart, windowEndMinutes: wEnd, bufferMinutes: buf } = settings
  const dur = visitDurationMinutes

  const maxDaily = cleaners.reduce((m, p) => Math.max(m, cleanerDailyMinutes.get(`${date}|${p.id}`) ?? 0), 0)
  const maxWeekly = cleaners.reduce((m, p) => Math.max(m, cleanerWeeklyMinutes.get(p.id) ?? 0), 0)
  const projectedDailyMinutes = cleaners.length > 0 ? maxDaily + dur : dur
  const projectedWeeklyMinutes = cleaners.length > 0 ? maxWeekly + dur : dur
  const overDailyLimit = cleaners.length > 0 && projectedDailyMinutes > longDayMinutes
  const overWeeklyLimit = cleaners.length > 0 && projectedWeeklyMinutes > overtimeMinutes

  const makeSlot = (
    idx: number,
    earliestStartMin: number,
    latestStartMin: number,
    gapStartMin: number,
    gapEndMin: number,
    isAllDay: boolean,
  ): CapacityOpenSlot => ({
    key: `${laneKey}:slot:${idx}:${earliestStartMin}-${latestStartMin}`,
    earliestStartMin,
    latestStartMin,
    gapStartMin,
    gapEndMin,
    isAllDay,
    overDailyLimit,
    overWeeklyLimit,
    projectedDailyMinutes,
    projectedWeeklyMinutes,
  })

  const busy = mergeBusyIntervals(visits)
  if (busy.length === 0) {
    return {
      slots: [makeSlot(0, wStart, wEnd, wStart, wEnd + dur, true)],
      maxDaily,
      maxWeekly,
    }
  }

  const slots: CapacityOpenSlot[] = []

  // Before the first visit
  const firstStart = busy[0].start
  const beforeLatest = Math.min(wEnd, firstStart - buf - dur)
  if (wStart <= beforeLatest) {
    slots.push(makeSlot(slots.length, wStart, beforeLatest, wStart, firstStart - buf, false))
  }

  // Between consecutive visits
  for (let i = 0; i < busy.length - 1; i++) {
    const gapStart = busy[i].end + buf
    const gapEnd = busy[i + 1].start - buf
    const earliest = Math.max(wStart, gapStart)
    const latest = Math.min(wEnd, gapEnd - dur)
    if (earliest <= latest) {
      slots.push(makeSlot(slots.length, earliest, latest, earliest, gapEnd, false))
    }
  }

  // After the last visit (start-time window: can start up to wEnd and finish after)
  const lastEnd = busy[busy.length - 1].end
  const afterEarliest = Math.max(wStart, lastEnd + buf)
  if (afterEarliest <= wEnd) {
    slots.push(makeSlot(slots.length, afterEarliest, wEnd, afterEarliest, wEnd + dur, false))
  }

  return { slots, maxDaily, maxWeekly }
}

interface MutableLane {
  kind: 'team' | 'unassigned'
  primaryPairKey: string
  cleanersMap: Map<string, CapacityPerson>
  visits: CapacityVisit[]
}

function packDayLanes(
  date: string,
  visits: readonly CapacityVisit[],
  effectiveTeams: number,
  settings: CapacitySettings,
  visitDurationMinutes: number,
  cleanerDailyMinutes: ReadonlyMap<string, number>,
  cleanerWeeklyMinutes: ReadonlyMap<string, number>,
  longDayMinutes: number,
  overtimeMinutes: number,
): { lanes: CapacityTeamLane[]; activeLanes: number } {
  const assignedVisits = visits.filter((v) => v.cleaners.length > 0)
  const unassignedVisits = visits.filter((v) => v.cleaners.length === 0)

  const teamLanes: MutableLane[] = []

  for (const v of assignedVisits) {
    const pairKey = v.cleaners.map((p) => p.id).join('+')
    const vIds = new Set(v.cleaners.map((p) => p.id))

    const overlapsLane = (lane: MutableLane) =>
      lane.visits.some((existing) => intervalsOverlap(existing.startMin, existing.endMin, v.startMin, v.endMin))

    // 1. Prefer exact cleaner-pair continuity (non-overlapping first, else same-pair double-book stays together)
    let target =
      teamLanes.find((l) => l.primaryPairKey === pairKey && !overlapsLane(l)) ??
      teamLanes.find((l) => l.primaryPairKey === pairKey)

    // 2. Otherwise reuse a non-overlapping lane sharing at least one cleaner (prevents mid-day partner switch inflating teams)
    if (!target) {
      target = teamLanes.find(
        (l) => !overlapsLane(l) && [...l.cleanersMap.keys()].some((id) => vIds.has(id)),
      )
    }

    if (target) {
      target.visits.push(v)
      for (const p of v.cleaners) target.cleanersMap.set(p.id, p)
    } else {
      const cleanersMap = new Map<string, CapacityPerson>()
      for (const p of v.cleaners) cleanersMap.set(p.id, p)
      teamLanes.push({ kind: 'team', primaryPairKey: pairKey, cleanersMap, visits: [v] })
    }
  }

  // Pack fully unassigned visits into dedicated non-overlapping unassigned lanes so they clearly consume capacity
  const unassignedLanes: MutableLane[] = []
  for (const v of unassignedVisits) {
    const fitsWithBuffer = unassignedLanes.find((l) =>
      l.visits.every(
        (e) =>
          v.startMin >= e.endMin + settings.bufferMinutes || e.startMin >= v.endMin + settings.bufferMinutes,
      ),
    )
    const fitsNoOverlap =
      fitsWithBuffer ??
      unassignedLanes.find((l) =>
        l.visits.every((e) => !intervalsOverlap(e.startMin, e.endMin, v.startMin, v.endMin)),
      )
    if (fitsNoOverlap) {
      fitsNoOverlap.visits.push(v)
    } else {
      unassignedLanes.push({ kind: 'unassigned', primaryPairKey: '', cleanersMap: new Map(), visits: [v] })
    }
  }

  const sortVisits = (list: CapacityVisit[]) =>
    list.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin || a.key.localeCompare(b.key))

  teamLanes.sort((a, b) => {
    sortVisits(a.visits)
    sortVisits(b.visits)
    const startDiff = a.visits[0].startMin - b.visits[0].startMin
    if (startDiff !== 0) return startDiff
    const aName = [...a.cleanersMap.values()].sort(byPersonName).map((p) => p.name ?? '').join(', ')
    const bName = [...b.cleanersMap.values()].sort(byPersonName).map((p) => p.name ?? '').join(', ')
    return aName.localeCompare(bName, undefined, { sensitivity: 'base' })
  })
  unassignedLanes.forEach((l) => sortVisits(l.visits))

  const allActive = [...teamLanes, ...unassignedLanes]
  const lanes: CapacityTeamLane[] = allActive.map((lane, idx) => {
    const cleaners = [...lane.cleanersMap.values()].sort(byPersonName)
    const key =
      lane.kind === 'team'
        ? `${date}:team:${idx}:${cleaners.map((p) => p.id).join('+')}`
        : `${date}:unassigned:${idx}`
    const { slots, maxDaily, maxWeekly } = computeOpenSlotsForLane(
      key,
      lane.visits,
      cleaners,
      date,
      settings,
      visitDurationMinutes,
      cleanerDailyMinutes,
      cleanerWeeklyMinutes,
      longDayMinutes,
      overtimeMinutes,
    )
    return {
      key,
      kind: lane.kind,
      cleaners,
      visits: lane.visits,
      openSlots: slots,
      bookedMinutes: lane.visits.reduce((sum, v) => sum + v.durationMinutes, 0),
      hasSoloVisit: lane.visits.some((v) => v.isSolo),
      maxCleanerDailyMinutes: maxDaily,
      maxCleanerWeeklyMinutes: maxWeekly,
    }
  })

  const activeLanes = lanes.length
  const openTeamCount = Math.max(0, effectiveTeams - activeLanes)
  for (let i = 0; i < openTeamCount; i++) {
    const key = `${date}:open:${i}`
    const { slots } = computeOpenSlotsForLane(
      key,
      [],
      [],
      date,
      settings,
      visitDurationMinutes,
      cleanerDailyMinutes,
      cleanerWeeklyMinutes,
      longDayMinutes,
      overtimeMinutes,
    )
    lanes.push({
      key,
      kind: 'open_team',
      cleaners: [],
      visits: [],
      openSlots: slots,
      bookedMinutes: 0,
      hasSoloVisit: false,
      maxCleanerDailyMinutes: 0,
      maxCleanerWeeklyMinutes: 0,
    })
  }

  return { lanes, activeLanes }
}

/**
 * Builds the full Mon–Sat capacity model (plus optional Sunday summary) from a week of shifts.
 */
export function buildCapacityWeek(input: BuildCapacityWeekInput): CapacityWeekReport {
  const settings = normalizeCapacitySettings(input.settings)
  const stateFilter: CapacityStateFilter = input.stateFilter ?? 'all'
  const visitDurationMinutes =
    typeof input.visitDurationMinutes === 'number' && input.visitDurationMinutes > 0
      ? Math.round(input.visitDurationMinutes)
      : 120
  const longDayMinutes = input.longDayMinutes ?? DEFAULT_LONG_DAY_MINUTES
  const overtimeMinutes = input.overtimeMinutes ?? DEFAULT_OVERTIME_MINUTES
  const overrides = input.dayTeamOverrides ?? {}

  // Deduplicate shifts by id and drop REJECTED shifts and shifts excluded by stateFilter
  const uniqueShifts = [...new Map(input.shifts.map((s) => [s.id, s])).values()].filter(
    (s) => !isExcludedShiftState(s.state) && matchesStateFilter(s.state, stateFilter),
  )

  // Per-cleaner daily & weekly working minutes across ALL non-On-Call shifts (matches scheduleCheck.ts)
  const cleanerDailyMinutes = new Map<string, number>()
  const cleanerWeeklyMinutes = new Map<string, number>()
  for (const s of uniqueShifts) {
    if (!s.assignee || isOnCallPosition(s.group?.name)) continue
    const mins = shiftWorkMinutes(s)
    const { date } = shiftSpanMinutes(s)
    const dayKey = `${date}|${s.assignee.id}`
    cleanerDailyMinutes.set(dayKey, (cleanerDailyMinutes.get(dayKey) ?? 0) + mins)
    cleanerWeeklyMinutes.set(s.assignee.id, (cleanerWeeklyMinutes.get(s.assignee.id) ?? 0) + mins)
  }

  // Separate On Call backup shifts and cleaning shifts
  const onCallByDate = new Map<string, CapacityOnCallPerson[]>()
  const cleaningShifts: CapacityShiftInput[] = []
  for (const s of uniqueShifts) {
    const pos = s.group?.name
    if (isOnCallPosition(pos)) {
      const sp = shiftSpanMinutes(s)
      const list = onCallByDate.get(sp.date) ?? []
      list.push({
        shiftId: s.id,
        person: s.assignee ?? null,
        startMin: sp.startMin,
        endMin: sp.endMin,
        publishStatus: isUnpublishedShiftState(s.state) ? 'unpublished' : 'published',
      })
      onCallByDate.set(sp.date, list)
      continue
    }
    // Any working shift takes a team's time: a cleaning-type position (incl. blank), or any other
    // position (Confirm, "Regular Cleaning", ...) that is booked at a client or job site.
    // Office-style blocks with no client or site are not visits and stay out.
    if (isCleaningPosition(pos) || s.client || s.jobSite) {
      cleaningShifts.push(s)
    }
  }

  for (const list of onCallByDate.values()) {
    list.sort(
      (a, b) =>
        a.startMin - b.startMin ||
        (a.person?.name ?? '').localeCompare(b.person?.name ?? '', undefined, { sensitivity: 'base' }),
    )
  }

  const allVisits = mergeVisitsForCapacity(cleaningShifts)
  const visitsByDate = new Map<string, CapacityVisit[]>()
  for (const v of allVisits) {
    const list = visitsByDate.get(v.date) ?? []
    list.push(v)
    visitsByDate.set(v.date, list)
  }

  const windowSpan = Math.max(60, settings.windowEndMinutes - settings.windowStartMinutes)

  const days: CapacityDay[] = CAPACITY_WEEKDAYS.map((weekday, idx) => {
    const date = addDaysCalendar(input.weekStart, idx)
    const defaultTeams = settings.teamsByDay[weekday]
    const rawOverride = overrides[date]
    const effectiveTeams =
      typeof rawOverride === 'number' && Number.isInteger(rawOverride)
        ? Math.max(CAPACITY_BOUNDS.teams.min, Math.min(CAPACITY_BOUNDS.teams.max, rawOverride))
        : defaultTeams
    const isOverridden = effectiveTeams !== defaultTeams

    const dayVisits = visitsByDate.get(date) ?? []
    const { lanes, activeLanes } = packDayLanes(
      date,
      dayVisits,
      effectiveTeams,
      settings,
      visitDurationMinutes,
      cleanerDailyMinutes,
      cleanerWeeklyMinutes,
      longDayMinutes,
      overtimeMinutes,
    )

    const allSlots = lanes.flatMap((l) => l.openSlots)
    const openSlotCount = allSlots.length
    const cleanSlotCount = allSlots.filter((s) => !s.overDailyLimit && !s.overWeeklyLimit).length
    const openTeamCount = lanes.filter((l) => l.kind === 'open_team').length
    const bookedMinutes = dayVisits.reduce((sum, v) => sum + v.durationMinutes, 0)
    const availableMinutes = effectiveTeams * windowSpan
    const utilizationPct =
      availableMinutes > 0
        ? Math.min(100, Math.round((bookedMinutes / availableMinutes) * 100))
        : bookedMinutes > 0
          ? 100
          : 0

    const status: CapacityDayStatus =
      openSlotCount === 0
        ? 'full'
        : openTeamCount > 0 || cleanSlotCount >= 2
          ? 'open'
          : 'tight'

    const publishedVisits = dayVisits.filter((v) => v.publishStatus === 'published').length
    const unpublishedVisits = dayVisits.filter((v) => v.publishStatus !== 'published').length
    const unassignedVisits = dayVisits.filter((v) => v.isUnassigned).length

    return {
      date,
      weekday,
      defaultTeams,
      effectiveTeams,
      isOverridden,
      activeLanes,
      lanes,
      visits: dayVisits,
      publishedVisits,
      unpublishedVisits,
      unassignedVisits,
      openSlotCount,
      openTeamCount,
      bookedMinutes,
      availableMinutes,
      utilizationPct,
      status,
      onCall: onCallByDate.get(date) ?? [],
    }
  })

  // Sunday: hidden unless any cleaning shifts (or On Call) exist on Sunday
  const sundayDate = addDaysCalendar(input.weekStart, 6)
  const sundayVisits = visitsByDate.get(sundayDate) ?? []
  const sundayOnCall = onCallByDate.get(sundayDate) ?? []
  const sunday: CapacitySundaySummary | null =
    sundayVisits.length > 0 ? { date: sundayDate, visits: sundayVisits, onCall: sundayOnCall } : null

  const totalsBooked = days.reduce((s, d) => s + d.bookedMinutes, 0)
  const totalsAvailable = days.reduce((s, d) => s + d.availableMinutes, 0)

  const totals: CapacityWeekTotals = {
    visits: days.reduce((s, d) => s + d.visits.length, 0),
    publishedVisits: days.reduce((s, d) => s + d.publishedVisits, 0),
    unpublishedVisits: days.reduce((s, d) => s + d.unpublishedVisits, 0),
    unassignedVisits: days.reduce((s, d) => s + d.unassignedVisits, 0),
    openSlots: days.reduce((s, d) => s + d.openSlotCount, 0),
    openTeams: days.reduce((s, d) => s + d.openTeamCount, 0),
    bookedMinutes: totalsBooked,
    availableMinutes: totalsAvailable,
    utilizationPct:
      totalsAvailable > 0
        ? Math.min(100, Math.round((totalsBooked / totalsAvailable) * 100))
        : totalsBooked > 0
          ? 100
          : 0,
    daysWithOpenings: days.filter((d) => d.openSlotCount > 0).length,
  }

  return {
    weekStart: input.weekStart,
    settings,
    stateFilter,
    visitDurationMinutes,
    days,
    sunday,
    totals,
  }
}

/** Formats minutes-from-midnight in EN (`8:00 AM`) or FR (`8 h 00`). */
export function formatMinutesClock(minutes: number, locale: 'en' | 'fr' = 'en'): string {
  const clamped = Math.max(0, Math.round(minutes))
  const h24 = Math.floor(clamped / 60) % 24
  const m = clamped % 60
  const mm = String(m).padStart(2, '0')
  if (locale === 'fr') {
    return `${h24} h ${mm}`
  }
  const suffix = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${mm} ${suffix}`
}

/** Formats a start-time range: single time if earliest === latest, else `start – end`. */
export function formatStartWindow(
  earliestStartMin: number,
  latestStartMin: number,
  locale: 'en' | 'fr' = 'en',
): string {
  if (earliestStartMin === latestStartMin) return formatMinutesClock(earliestStartMin, locale)
  return `${formatMinutesClock(earliestStartMin, locale)} – ${formatMinutesClock(latestStartMin, locale)}`
}

export function formatDurationLabel(minutes: number, locale: 'en' | 'fr' = 'en'): string {
  const hrs = minutes / 60
  const formatted = Number.isInteger(hrs) ? String(hrs) : String(hrs).replace('.', locale === 'fr' ? ',' : '.')
  return locale === 'fr' ? `${formatted} h` : `${formatted}h`
}

function formatDayShort(date: string, locale: 'en' | 'fr'): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toLocaleDateString(locale === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

/**
 * Produces a concise, client-ready availability summary for copying into SMS/email.
 */
export function formatOpenSlotsClipboard(report: CapacityWeekReport, locale: 'en' | 'fr' = 'en'): string {
  const dur = formatDurationLabel(report.visitDurationMinutes, locale)
  const firstDay = formatDayShort(report.days[0].date, locale)
  const lastDay = formatDayShort(report.days[report.days.length - 1].date, locale)
  const header =
    locale === 'fr'
      ? `Disponibilités (${dur}) — du ${firstDay} au ${lastDay} :`
      : `Availability (${dur} clean) — ${firstDay} to ${lastDay}:`

  const lines: string[] = [header]
  let anyOpen = false

  for (const day of report.days) {
    if (day.openSlotCount === 0) continue
    anyOpen = true
    const dayLabel = formatDayShort(day.date, locale)
    // Deduplicate identical start windows across lanes while noting team count when > 1
    const windowCounts = new Map<string, { earliest: number; latest: number; count: number; allDay: boolean }>()
    for (const lane of day.lanes) {
      for (const slot of lane.openSlots) {
        const k = `${slot.earliestStartMin}-${slot.latestStartMin}`
        const existing = windowCounts.get(k)
        if (existing) {
          existing.count++
          existing.allDay = existing.allDay || slot.isAllDay
        } else {
          windowCounts.set(k, {
            earliest: slot.earliestStartMin,
            latest: slot.latestStartMin,
            count: 1,
            allDay: slot.isAllDay,
          })
        }
      }
    }
    const sorted = [...windowCounts.values()].sort((a, b) => a.earliest - b.earliest || a.latest - b.latest)
    const parts = sorted.map((w) => {
      const range = formatStartWindow(w.earliest, w.latest, locale)
      if (w.count > 1) {
        return locale === 'fr' ? `${range} (${w.count} équipes)` : `${range} (${w.count} teams)`
      }
      return range
    })
    const sep = locale === 'fr' ? ' : ' : ': '
    lines.push(`• ${dayLabel}${sep}${parts.join(', ')}`)
  }

  if (!anyOpen) {
    lines.push(
      locale === 'fr'
        ? 'Aucune plage disponible pour cette durée cette semaine.'
        : 'No open start windows for this visit length this week.',
    )
  }

  return lines.join('\n')
}
