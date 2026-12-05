import { getDocs, query, where } from 'firebase/firestore'
import {
  earningsOverageCents,
  extractPostalPrefix,
  formatCents,
  hasTravelConflict,
  jobsCollection,
  overlapsBlockedWindow,
  resolveBufferMinutes,
  shiftsOverlap,
  timeToMinutes,
  type Booking,
  type BufferPolicyConfig,
  type Job,
  type Staff,
} from '@freshnest/shared'
import { getOpsDb, isFirebaseConfigured } from './firebase'

export {
  earningsOverageCents,
  extractPostalPrefix,
  hasTravelConflict,
  overlapsBlockedWindow,
  resolveBufferMinutes,
  shiftsOverlap,
  timeToMinutes,
}

export interface ConflictCheckResult {
  isOverlap: boolean
  overlappingShift: Job | null
  blockingErrors: string[]
  isOverEarnings: boolean
  isOverTravel: boolean
  isOverBlockedWindow: boolean
  overageCents: number
  conflictingShift: Job | null
  warnings: string[]
  overrideTypes: string[]
}

export async function checkCleanerSchedulingConflicts({
  selectedStaff,
  booking,
  job,
  estimatedPayCents,
  policy,
  language = 'en',
  t = (key: string, options?: Record<string, unknown>) => {
    const name = typeof options?.name === 'string' ? options.name : 'Cleaner'
    const overage =
      typeof options?.overage === 'number' || typeof options?.overage === 'string' ? String(options.overage) : '0'
    const buffer =
      typeof options?.buffer === 'number' || typeof options?.buffer === 'string' ? String(options.buffer) : '60'
    const start = typeof options?.start === 'string' ? options.start : ''
    const end = typeof options?.end === 'string' ? options.end : ''

    if (key.includes('earningsWarning')) return `${name} exceeds monthly earnings limit by ${overage}`
    if (key.includes('travelWarning')) return `${name} needs ${buffer}m travel buffer with shift ${start}-${end}`
    if (key.includes('overlapBlocked')) return `${name} is already booked ${start}-${end}`
    if (key.includes('blockedWindowWarning')) return `${name} has a blocked window that overlaps with this shift`
    return 'Scheduling conflict detected'
  },
}: {
  selectedStaff: Staff
  booking: Booking
  job: Job | null
  estimatedPayCents: number
  policy?: BufferPolicyConfig
  language?: string
  t?: (key: string, options?: Record<string, unknown>) => string
}): Promise<ConflictCheckResult> {
  const newCleanerName = `${selectedStaff.firstName} ${selectedStaff.lastName}`

  const limit = selectedStaff.financials?.monthlyEarningsLimitCents ?? null
  const current = selectedStaff.financials?.currentMonthEarningsCents ?? 0
  const overageCents = earningsOverageCents(estimatedPayCents, limit, current)
  const isOverEarnings = overageCents > 0

  let isOverlap = false
  let overlappingShift: Job | null = null
  let isOverTravel = false
  let conflictingShift: Job | null = null
  const bufferMinutes = resolveBufferMinutes(selectedStaff.constraints || {}, policy)

  const cand = {
    startTime: job?.scheduledStartTime || '09:00',
    endTime: job?.scheduledEndTime || '11:00',
    address: booking.address,
  }

  if (isFirebaseConfigured) {
    try {
      const q = query(
        jobsCollection(getOpsDb()),
        where('assignedTo', '==', selectedStaff.id),
        where('scheduledDate', '==', booking.preferredDate),
      )
      const snap = await getDocs(q)
      const activeJobs = snap.docs
        .map((docSnap) => docSnap.data())
        .filter((j) => j.status !== 'cancelled' && j.id !== booking.jobId)

      for (const exJob of activeJobs) {
        const ex = {
          startTime: exJob.scheduledStartTime,
          endTime: exJob.scheduledEndTime,
          address: exJob.clientAddress,
        }
        if (shiftsOverlap(cand, ex)) {
          isOverlap = true
          overlappingShift = exJob
          break
        }
        if (!isOverTravel && hasTravelConflict(cand, ex, bufferMinutes)) {
          isOverTravel = true
          conflictingShift = exJob
        }
      }
    } catch (err) {
      console.error('Error checking cleaner travel conflicts:', err)
    }
  }

  const blockedWindows = selectedStaff.constraints?.blockedWindows || []
  const isOverBlockedWindow = overlapsBlockedWindow(booking.preferredDate, cand.startTime, cand.endTime, blockedWindows)

  const warnings: string[] = []
  const overrideTypes: string[] = []
  const blockingErrors: string[] = []

  if (isOverlap && overlappingShift) {
    blockingErrors.push(
      t('admin.override.overlapBlocked', {
        name: newCleanerName,
        start: overlappingShift.scheduledStartTime,
        end: overlappingShift.scheduledEndTime,
      }),
    )
  }

  if (isOverEarnings) {
    warnings.push(
      t('admin.override.earningsWarning', {
        name: newCleanerName,
        overage: formatCents(overageCents, language),
      }),
    )
    overrideTypes.push('earnings_cap_exceeded')
  }

  if (isOverTravel && conflictingShift) {
    warnings.push(
      t('admin.override.travelWarning', {
        name: newCleanerName,
        buffer: bufferMinutes,
        start: conflictingShift.scheduledStartTime,
        end: conflictingShift.scheduledEndTime,
      }),
    )
    overrideTypes.push('travel_conflict_exceeded')
  }

  if (isOverBlockedWindow) {
    warnings.push(
      t('admin.override.blockedWindowWarning', {
        name: newCleanerName,
      }),
    )
    overrideTypes.push('blocked_window_overlap')
  }

  return {
    isOverlap,
    overlappingShift,
    blockingErrors,
    isOverEarnings,
    isOverTravel,
    isOverBlockedWindow,
    overageCents,
    conflictingShift,
    warnings,
    overrideTypes,
  }
}
