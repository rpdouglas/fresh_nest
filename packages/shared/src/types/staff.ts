import type { LastChange } from '../domain/audit'
import type { WeeklyAvailabilityDay } from '../domain/availability'
export type StaffLanguage = 'en' | 'fr'
export type TransportMode = 'personal_vehicle' | 'transit' | 'rideshare' | 'walk'
export type StaffRole = 'cleaner' | 'lead' | 'supervisor' | 'contractor'
export type StaffStatus = 'onboarding' | 'active' | 'inactive'

export interface BlockedWindow {
  id: string
  dayOfWeek: 0 | 1 | 2 | 3 | 4 | 5 | 6
  startTime: string
  endTime: string
  recurring: boolean
  date?: string
  label: string
}

export interface TermsAcceptance {
  version: string
  acceptedAt: Date
  ipAddress?: string
}

/** P3-E56 (W1-3, ADR-020): effective-dated per-person hourly pay rate in integer cents. */
export interface StaffPayRateEntry {
  /** Toronto calendar date `YYYY-MM-DD` when this rate takes effect. */
  effectiveFrom: string
  /** Integer cents per hour (e.g. `2350` = `$23.50/hr`). */
  hourlyRateCents: number
  setAt: Date | unknown
  setBy: string
  reason: string | null
}

export interface Staff {
  /** P3-E37: who made the latest save (see domain/audit.ts). */
  lastChange?: LastChange
  id: string
  uid?: string
  firstName: string
  lastName: string
  email: string
  phone: string
  role: StaffRole
  status: StaffStatus
  preferences: {
    language: StaffLanguage
  }
  constraints: {
    transportMode: TransportMode
    transitBufferMinutes: number
    blockedWindows: BlockedWindow[]
  }
  /** P3-E38: integer cents (ADR-020); `null` limit = no cap. Months are Toronto `YYYY-MM`. */
  financials: {
    monthlyEarningsLimitCents: number | null
    currentMonthEarningsCents: number
    earningsHistory: Array<{ month: string; totalCents: number }>
  }
  compliance: {
    acceptedTermsVersion: string | null
    termsHistory: TermsAcceptance[]
  }
  welcomeEmailSentAt?: Date | null
  onboardingChecklist: Record<string, boolean>
  /** P3-E56: Camelo user ID linking this staff profile to Camelo mirror/write-through. */
  cameloEmployeeId?: string | null
  /** P3-E56: versioned per-person hourly pay rates in integer cents (Owner-only writes). */
  payRateHistory?: StaffPayRateEntry[]
  /** P3-E56: denormalized latest active hourly rate in integer cents. */
  currentHourlyRateCents?: number | null
  /** P3-E59: cleaner-editable Mon–Sun weekly availability (distinct from private blockedWindows). */
  availability?: WeeklyAvailabilityDay[]
  /** P3-E59: explicit CASL/SMS opt-in flag for unified notify(). */
  smsConsent?: boolean
  createdAt: Date
}
