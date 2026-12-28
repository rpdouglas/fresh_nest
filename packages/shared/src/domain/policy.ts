/**
 * P3-E36 (W0-2): Operational Settings & Policy Record with Versioned History.
 *
 * Pure domain module shared across `apps/customer`, `apps/fsm`, and `functions/`
 * (synced into `functions/src/shared/policy.ts` via `functions/scripts/sync-shared.cjs`).
 */

export type AutoShiftMode = 'off' | 'propose_only' | 'hybrid_auto'

export interface PolicySettingsValues {
  // 1. Scheduling & Travel Buffers
  defaultVehicleBufferMinutes: number
  defaultTransitBufferMinutes: number
  baseDriveBufferMinutes: number
  maxHoursPerDay: number
  rollingScheduleWeeks: number
  scheduleFreezeDays: number
  undoWindowMinutes: number
  swapNoticeHours: number

  // 2. Staff Earnings, Time & Attendance
  defaultOdspMonthlyLimitCents: number
  earningsCautionThresholdCents: number
  vacationNoticeDays: number
  maxConcurrentOff: number
  checkInGeofenceMeters: number
  timesheetVarianceMinutes: number

  // 3. Client Policies & Fees
  standardCancelWindowHours: number
  deepCancelWindowHours: number
  complaintWindowHours: number
  lateCancellationFeeCents: number
  lockoutFeeCents: number

  // 4. Compliance, Retention & Emergency Contacts
  photoRetentionDays: number
  agreementRetentionYears: number
  emergencyPrimaryPhone: string
  emergencyBackupName: string
  emergencyBackupPhone: string

  // 5. Sales Pipeline (P3-E40)
  defaultLeadOwnerEmail: string
  leadFirstContactTargetMinutes: number
  leadSiteVisitFirstContactTargetMinutes: number

  // 6. Late-Clean Auto-Shift Cascading (P3-E62)
  autoShiftMode: AutoShiftMode
  autoShiftMaxMinutes: number
  autoShiftClientNotifyMinMinutes: number
  autoShiftUndoWindowMinutes: number
  autoShiftRoundingMinutes: number
}

export interface PolicySettings extends PolicySettingsValues {
  id?: string
  version: number
  updatedAt: Date
  updatedBy: string
  lastChangeReason: string | null
}

export interface PolicyFieldDiff {
  field: keyof PolicySettingsValues
  oldValue: number | string
  newValue: number | string
}

export interface PolicyHistoryEntry {
  id?: string
  version: number
  changedAt: Date
  changedBy: string
  reason: string | null
  changes: PolicyFieldDiff[]
  snapshot: PolicySettingsValues
}

export const DEFAULT_POLICY_SETTINGS: Readonly<PolicySettingsValues> = {
  // 1. Scheduling & Travel Buffers (MP-S3.17, P8 Jasmine, P15 Daniel, Owner 12b)
  defaultVehicleBufferMinutes: 30,
  defaultTransitBufferMinutes: 60,
  baseDriveBufferMinutes: 10,
  maxHoursPerDay: 10,
  rollingScheduleWeeks: 8,
  scheduleFreezeDays: 7,
  undoWindowMinutes: 15,
  swapNoticeHours: 12,

  // 2. Staff Earnings, Time & Attendance (P7 Carla, P13 Marcus, Owner 9 & 16)
  defaultOdspMonthlyLimitCents: 100000, // $1,000
  earningsCautionThresholdCents: 10000, // $100
  vacationNoticeDays: 14,
  maxConcurrentOff: 2,
  checkInGeofenceMeters: 250,
  timesheetVarianceMinutes: 15,

  // 3. Client Policies & Fees (PR #44, Owner 15)
  standardCancelWindowHours: 24,
  deepCancelWindowHours: 48,
  complaintWindowHours: 24,
  lateCancellationFeeCents: 0,
  lockoutFeeCents: 0,

  // 4. Compliance, Retention & Emergency Contacts (Owner 9 & 18)
  photoRetentionDays: 90,
  agreementRetentionYears: 7,
  emergencyPrimaryPhone: '(613) 861-8812',
  emergencyBackupName: '',
  emergencyBackupPhone: '',

  // 5. Sales Pipeline (P3-E40, approved 2026-11-23)
  defaultLeadOwnerEmail: '',
  leadFirstContactTargetMinutes: 120,
  leadSiteVisitFirstContactTargetMinutes: 60,

  // 6. Late-Clean Auto-Shift Cascading (P3-E62, approved 2026-12-28)
  autoShiftMode: 'off',
  autoShiftMaxMinutes: 30,
  autoShiftClientNotifyMinMinutes: 15,
  autoShiftUndoWindowMinutes: 3,
  autoShiftRoundingMinutes: 5,
}

export type NumericPolicyKey = Exclude<
  keyof PolicySettingsValues,
  | 'emergencyPrimaryPhone'
  | 'emergencyBackupName'
  | 'emergencyBackupPhone'
  | 'defaultLeadOwnerEmail'
  | 'autoShiftMode'
>

export const POLICY_NUMERIC_BOUNDS: Readonly<
  Record<NumericPolicyKey, { min: number; max: number }>
> = {
  defaultVehicleBufferMinutes: { min: 0, max: 240 },
  defaultTransitBufferMinutes: { min: 0, max: 240 },
  baseDriveBufferMinutes: { min: 0, max: 120 },
  maxHoursPerDay: { min: 1, max: 24 },
  rollingScheduleWeeks: { min: 1, max: 52 },
  scheduleFreezeDays: { min: 0, max: 60 },
  undoWindowMinutes: { min: 1, max: 120 },
  swapNoticeHours: { min: 0, max: 168 },
  defaultOdspMonthlyLimitCents: { min: 0, max: 1000000 },
  earningsCautionThresholdCents: { min: 0, max: 200000 },
  vacationNoticeDays: { min: 0, max: 90 },
  maxConcurrentOff: { min: 1, max: 50 },
  checkInGeofenceMeters: { min: 25, max: 5000 },
  timesheetVarianceMinutes: { min: 0, max: 240 },
  standardCancelWindowHours: { min: 0, max: 168 },
  deepCancelWindowHours: { min: 0, max: 168 },
  complaintWindowHours: { min: 1, max: 168 },
  lateCancellationFeeCents: { min: 0, max: 100000 },
  lockoutFeeCents: { min: 0, max: 100000 },
  photoRetentionDays: { min: 7, max: 3650 },
  agreementRetentionYears: { min: 1, max: 25 },
  leadFirstContactTargetMinutes: { min: 5, max: 1440 },
  leadSiteVisitFirstContactTargetMinutes: { min: 5, max: 1440 },
  autoShiftMaxMinutes: { min: 5, max: 120 },
  autoShiftClientNotifyMinMinutes: { min: 5, max: 120 },
  autoShiftUndoWindowMinutes: { min: 1, max: 15 },
  autoShiftRoundingMinutes: { min: 1, max: 30 },
}

/** P3-E38 (ADR-020): money settings, stored in integer cents and entered in dollars. */
export const POLICY_MONEY_KEYS: readonly NumericPolicyKey[] = [
  'defaultOdspMonthlyLimitCents',
  'earningsCautionThresholdCents',
  'lateCancellationFeeCents',
  'lockoutFeeCents',
]

export const POLICY_SETTING_KEYS: readonly (keyof PolicySettingsValues)[] = [
  'defaultVehicleBufferMinutes',
  'defaultTransitBufferMinutes',
  'baseDriveBufferMinutes',
  'maxHoursPerDay',
  'rollingScheduleWeeks',
  'scheduleFreezeDays',
  'undoWindowMinutes',
  'swapNoticeHours',
  'defaultOdspMonthlyLimitCents',
  'earningsCautionThresholdCents',
  'vacationNoticeDays',
  'maxConcurrentOff',
  'checkInGeofenceMeters',
  'timesheetVarianceMinutes',
  'standardCancelWindowHours',
  'deepCancelWindowHours',
  'complaintWindowHours',
  'lateCancellationFeeCents',
  'lockoutFeeCents',
  'photoRetentionDays',
  'agreementRetentionYears',
  'emergencyPrimaryPhone',
  'emergencyBackupName',
  'emergencyBackupPhone',
  'defaultLeadOwnerEmail',
  'leadFirstContactTargetMinutes',
  'leadSiteVisitFirstContactTargetMinutes',
  'autoShiftMode',
  'autoShiftMaxMinutes',
  'autoShiftClientNotifyMinMinutes',
  'autoShiftUndoWindowMinutes',
  'autoShiftRoundingMinutes',
]

/** Merges partial or missing Firestore data with `DEFAULT_POLICY_SETTINGS`. */
export function normalizePolicySettings(
  raw?: Partial<Record<keyof PolicySettingsValues, unknown>> | null,
): PolicySettingsValues {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_POLICY_SETTINGS }
  }
  const result: PolicySettingsValues = { ...DEFAULT_POLICY_SETTINGS }
  for (const key of Object.keys(POLICY_NUMERIC_BOUNDS) as Array<keyof typeof POLICY_NUMERIC_BOUNDS>) {
    const val = raw[key]
    if (typeof val === 'number' && Number.isFinite(val)) {
      result[key] = val
    }
  }
  if (typeof raw.emergencyPrimaryPhone === 'string') {
    result.emergencyPrimaryPhone = raw.emergencyPrimaryPhone
  }
  if (typeof raw.emergencyBackupName === 'string') {
    result.emergencyBackupName = raw.emergencyBackupName
  }
  if (typeof raw.emergencyBackupPhone === 'string') {
    result.emergencyBackupPhone = raw.emergencyBackupPhone
  }
  if (typeof raw.defaultLeadOwnerEmail === 'string') {
    result.defaultLeadOwnerEmail = raw.defaultLeadOwnerEmail.trim().toLowerCase()
  }
  if (
    raw.autoShiftMode === 'off' ||
    raw.autoShiftMode === 'propose_only' ||
    raw.autoShiftMode === 'hybrid_auto'
  ) {
    result.autoShiftMode = raw.autoShiftMode
  }
  return result
}

const OPTIONAL_DEFAULTED_NUMERIC_KEYS: readonly NumericPolicyKey[] = [
  'leadFirstContactTargetMinutes',
  'leadSiteVisitFirstContactTargetMinutes',
  'autoShiftMaxMinutes',
  'autoShiftClientNotifyMinMinutes',
  'autoShiftUndoWindowMinutes',
  'autoShiftRoundingMinutes',
]

export function validatePolicySettingsInput(
  raw: unknown,
): { ok: true; values: PolicySettingsValues; reason: string | null } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Settings payload must be an object.' }
  }
  const input = raw as Record<string, unknown>
  const values: PolicySettingsValues = { ...DEFAULT_POLICY_SETTINGS }

  for (const [key, bounds] of Object.entries(POLICY_NUMERIC_BOUNDS) as Array<
    [keyof typeof POLICY_NUMERIC_BOUNDS, { min: number; max: number }]
  >) {
    const rawVal = input[key]
    if (rawVal === undefined && OPTIONAL_DEFAULTED_NUMERIC_KEYS.includes(key)) {
      values[key] = DEFAULT_POLICY_SETTINGS[key]
      continue
    }
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal)
    const wholeCents = !POLICY_MONEY_KEYS.includes(key) || Number.isInteger(num)
    if (!Number.isFinite(num) || num < bounds.min || num > bounds.max || !wholeCents) {
      return {
        ok: false,
        error: `Invalid value for ${key}: must be a number between ${bounds.min} and ${bounds.max}.`,
      }
    }
    values[key] = num
  }

  const primaryPhone = typeof input.emergencyPrimaryPhone === 'string' ? input.emergencyPrimaryPhone.trim() : ''
  if (!primaryPhone || primaryPhone.length > 40) {
    return {
      ok: false,
      error: 'Invalid value for emergencyPrimaryPhone: required (up to 40 characters).',
    }
  }
  values.emergencyPrimaryPhone = primaryPhone

  const backupName = typeof input.emergencyBackupName === 'string' ? input.emergencyBackupName.trim() : ''
  if (backupName.length > 80) {
    return {
      ok: false,
      error: 'Invalid value for emergencyBackupName: maximum 80 characters.',
    }
  }
  values.emergencyBackupName = backupName

  const backupPhone = typeof input.emergencyBackupPhone === 'string' ? input.emergencyBackupPhone.trim() : ''
  if (backupPhone.length > 40) {
    return {
      ok: false,
      error: 'Invalid value for emergencyBackupPhone: maximum 40 characters.',
    }
  }
  values.emergencyBackupPhone = backupPhone

  const rawDefaultOwner =
    typeof input.defaultLeadOwnerEmail === 'string' ? input.defaultLeadOwnerEmail.trim().toLowerCase() : ''
  if (rawDefaultOwner && (rawDefaultOwner.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawDefaultOwner))) {
    return {
      ok: false,
      error: 'Invalid value for defaultLeadOwnerEmail: must be a valid email address or blank.',
    }
  }
  values.defaultLeadOwnerEmail = rawDefaultOwner

  if (input.autoShiftMode === undefined) {
    values.autoShiftMode = DEFAULT_POLICY_SETTINGS.autoShiftMode
  } else if (
    input.autoShiftMode === 'off' ||
    input.autoShiftMode === 'propose_only' ||
    input.autoShiftMode === 'hybrid_auto'
  ) {
    values.autoShiftMode = input.autoShiftMode
  } else {
    return {
      ok: false,
      error: 'Invalid value for autoShiftMode: must be off, propose_only, or hybrid_auto.',
    }
  }

  const rawReason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (rawReason.length > 300) {
    return {
      ok: false,
      error: 'Invalid value for reason: maximum 300 characters.',
    }
  }

  return { ok: true, values, reason: rawReason || null }
}

/** Computes field-by-field differences between two policy snapshots in deterministic key order. */
export function computePolicyDiff(
  previous: PolicySettingsValues,
  next: PolicySettingsValues,
): PolicyFieldDiff[] {
  const diffs: PolicyFieldDiff[] = []
  for (const key of POLICY_SETTING_KEYS) {
    if (previous[key] !== next[key]) {
      diffs.push({
        field: key,
        oldValue: previous[key],
        newValue: next[key],
      })
    }
  }
  return diffs
}
