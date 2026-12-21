import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export * from './firebase'
export * from './firebase/converters'
export * from './firebase/changeStamp'
export * from './types/booking'
export * from './types/staff'
export * from './types/job'
export * from './types/common'
export * from './roles'
export * from './auth/waitForRoleClaim'
export * from './domain/scheduling'
export * from './domain/policy'
export * from './domain/audit'
export * from './domain/time'
export * from './domain/money'
export * from './domain/agreements'
export * from './domain/pipeline'
export * from './domain/cameloBridge'
export * from './domain/autoApprove'
export * from './domain/capacity'
export * from './domain/parity'
export * from './domain/masterRecords'
export * from './domain/announcements'
export * from './web/quotePricing'
export * from './web/checklistTasks'
export * from './web/gallery'
export * from './schemas/bookingSchema'

/**
 * Utility to merge Tailwind classes using clsx and tailwind-merge.
 */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))
