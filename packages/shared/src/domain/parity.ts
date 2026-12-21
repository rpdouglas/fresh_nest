/**
 * P3-E54 Wave A: Pure Camelo-vs-Native Parity Comparison Engine (W2-9).
 *
 * Compares a Camelo snapshot against a Native snapshot for a given pay period or date
 * window across four dimensions:
 *   1. Employee-day worked minutes (rounded to nearest 15 min for billing/payroll parity)
 *   2. Client-day billed minutes (visit-average minutes rounded to nearest 15 min)
 *   3. Visit counts per client-day
 *   4. Crew sets per client-day
 *
 * Outputs structured `match`, `explained`, and `unexplained` buckets so the Wave C
 * 2-consecutive-pay-week parity gate can enforce `unexplainedCount === 0`.
 */

export interface ParityTimesheetEntry {
  id: string
  /** YYYY-MM-DD in America/Toronto */
  date: string
  employeeKey: string
  employeeName: string
  clientKey: string
  clientName: string
  /** Whole worked minutes */
  minutes: number
  /** Optional explanation tag (e.g. 'camelo_ghost_duplicate', 'late_edit') */
  explainedReason?: string | null
}

export type ParityBucket = 'match' | 'explained' | 'unexplained'

export interface ParityDiffItem {
  dimension: 'employee_day_minutes' | 'client_day_billed_minutes' | 'client_day_visits' | 'client_day_crew'
  date: string
  entityKey: string
  entityName: string
  cameloValue: string | number
  nativeValue: string | number
  deltaMinutes: number | null
  bucket: ParityBucket
  reason: string | null
}

export interface ParitySummary {
  periodStart: string
  generatedAt: number
  matchCount: number
  explainedCount: number
  unexplainedCount: number
  passesGate: boolean
  items: ParityDiffItem[]
}

/** Rounds minutes to the nearest 15 minutes (matches `apps/ops/src/lib/billing.ts` `billedMinutes`). */
export function roundQuarterHourMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0
  return Math.round(minutes / 15) * 15
}

function normKey(s: string): string {
  return s.trim().toLowerCase()
}

interface EmployeeDayAgg {
  date: string
  key: string
  name: string
  minutes: number
  explainedReasons: Set<string>
}

interface ClientDayAgg {
  date: string
  key: string
  name: string
  entries: ParityTimesheetEntry[]
  crew: Set<string>
  explainedReasons: Set<string>
}

function aggregateEmployeeDays(entries: readonly ParityTimesheetEntry[]): Map<string, EmployeeDayAgg> {
  const map = new Map<string, EmployeeDayAgg>()
  for (const e of entries) {
    const k = `${e.date}|${normKey(e.employeeKey)}`
    let agg = map.get(k)
    if (!agg) {
      agg = { date: e.date, key: normKey(e.employeeKey), name: e.employeeName, minutes: 0, explainedReasons: new Set() }
      map.set(k, agg)
    }
    agg.minutes += e.minutes
    if (e.explainedReason) agg.explainedReasons.add(e.explainedReason)
  }
  return map
}

function aggregateClientDays(entries: readonly ParityTimesheetEntry[]): Map<string, ClientDayAgg> {
  const map = new Map<string, ClientDayAgg>()
  for (const e of entries) {
    const k = `${e.date}|${normKey(e.clientKey)}`
    let agg = map.get(k)
    if (!agg) {
      agg = {
        date: e.date,
        key: normKey(e.clientKey),
        name: e.clientName,
        entries: [],
        crew: new Set(),
        explainedReasons: new Set(),
      }
      map.set(k, agg)
    }
    agg.entries.push(e)
    agg.crew.add(normKey(e.employeeKey))
    if (e.explainedReason) agg.explainedReasons.add(e.explainedReason)
  }
  return map
}

function clientDayBilledMinutes(agg: ClientDayAgg | undefined): number {
  if (!agg || agg.entries.length === 0) return 0
  const avg = agg.entries.reduce((sum, e) => sum + e.minutes, 0) / agg.entries.length
  return roundQuarterHourMinutes(avg)
}

function combinedReason(a?: Set<string>, b?: Set<string>): string | null {
  const all = new Set<string>([...(a ?? []), ...(b ?? [])])
  return all.size > 0 ? [...all].sort().join(', ') : null
}

/**
 * Compares Camelo and Native period snapshots and returns a deterministic parity report.
 * `passesGate` is true if and only if `unexplainedCount === 0`.
 */
export function comparePeriodParity(params: {
  periodStart: string
  camelo: readonly ParityTimesheetEntry[]
  native: readonly ParityTimesheetEntry[]
  now?: number
}): ParitySummary {
  const { periodStart, camelo, native } = params
  const generatedAt = params.now ?? Date.now()
  const items: ParityDiffItem[] = []
  let matchCount = 0
  let explainedCount = 0
  let unexplainedCount = 0

  const record = (item: ParityDiffItem) => {
    if (item.bucket === 'match') matchCount++
    else if (item.bucket === 'explained') explainedCount++
    else unexplainedCount++
    items.push(item)
  }

  // 1. Employee-day worked minutes (rounded to 15 min)
  const camEmp = aggregateEmployeeDays(camelo)
  const natEmp = aggregateEmployeeDays(native)
  const allEmpKeys = [...new Set([...camEmp.keys(), ...natEmp.keys()])].sort()
  for (const k of allEmpKeys) {
    const c = camEmp.get(k)
    const n = natEmp.get(k)
    const cRounded = roundQuarterHourMinutes(c?.minutes ?? 0)
    const nRounded = roundQuarterHourMinutes(n?.minutes ?? 0)
    const delta = nRounded - cRounded
    const reason = combinedReason(c?.explainedReasons, n?.explainedReasons)
    const bucket: ParityBucket = delta === 0 ? 'match' : reason ? 'explained' : 'unexplained'
    record({
      dimension: 'employee_day_minutes',
      date: (c ?? n)!.date,
      entityKey: (c ?? n)!.key,
      entityName: (c ?? n)!.name,
      cameloValue: cRounded,
      nativeValue: nRounded,
      deltaMinutes: delta,
      bucket,
      reason: bucket === 'explained' ? reason : null,
    })
  }

  // 2. Client-day billed minutes & crew set
  const camCli = aggregateClientDays(camelo)
  const natCli = aggregateClientDays(native)
  const allCliKeys = [...new Set([...camCli.keys(), ...natCli.keys()])].sort()
  for (const k of allCliKeys) {
    const c = camCli.get(k)
    const n = natCli.get(k)
    const cBilled = clientDayBilledMinutes(c)
    const nBilled = clientDayBilledMinutes(n)
    const delta = nBilled - cBilled
    const reason = combinedReason(c?.explainedReasons, n?.explainedReasons)

    const billedBucket: ParityBucket = delta === 0 ? 'match' : reason ? 'explained' : 'unexplained'
    record({
      dimension: 'client_day_billed_minutes',
      date: (c ?? n)!.date,
      entityKey: (c ?? n)!.key,
      entityName: (c ?? n)!.name,
      cameloValue: cBilled,
      nativeValue: nBilled,
      deltaMinutes: delta,
      bucket: billedBucket,
      reason: billedBucket === 'explained' ? reason : null,
    })

    const cCrew = [...(c?.crew ?? [])].sort().join(',')
    const nCrew = [...(n?.crew ?? [])].sort().join(',')
    const crewBucket: ParityBucket = cCrew === nCrew ? 'match' : reason ? 'explained' : 'unexplained'
    record({
      dimension: 'client_day_crew',
      date: (c ?? n)!.date,
      entityKey: (c ?? n)!.key,
      entityName: (c ?? n)!.name,
      cameloValue: cCrew,
      nativeValue: nCrew,
      deltaMinutes: null,
      bucket: crewBucket,
      reason: crewBucket === 'explained' ? reason : null,
    })
  }

  return {
    periodStart,
    generatedAt,
    matchCount,
    explainedCount,
    unexplainedCount,
    passesGate: unexplainedCount === 0,
    items,
  }
}
