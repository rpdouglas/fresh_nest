import { useQuery } from '@tanstack/react-query'
import { doc, getDoc } from 'firebase/firestore'
import { bookingsCollection, type AgreementRecord, type Booking } from '@freshnest/shared'
import { getOpsDb } from '../../lib/firebase'
import type { AgreementListItem } from './useAgreements'

/**
 * P3-E43 (Slice 3): Direct `getDoc` fallback for deep-linked `/leads/:leadId` and
 * `/bookings/:bookingId` when the target record is outside the active list/page.
 */
export function useBookingById(bookingId: string | undefined, enabled: boolean) {
  const validId = Boolean(bookingId && !bookingId.includes('/'))
  return useQuery<Booking | null>({
    queryKey: ['booking', bookingId],
    queryFn: async () => {
      if (!bookingId || bookingId.includes('/')) return null
      const snap = await getDoc(doc(bookingsCollection(getOpsDb()), bookingId))
      return snap.exists() ? snap.data() : null
    },
    staleTime: 30 * 1000,
    enabled: validId && enabled,
  })
}

/**
 * P3-E43 (Slice 3): Direct `getDoc` fallback for deep-linked `/agreements/:id`
 * when the target agreement is not yet in the cached list.
 */
export function useAgreementById(agreementId: string | undefined, enabled: boolean) {
  const validId = Boolean(agreementId && !agreementId.includes('/'))
  return useQuery<AgreementListItem | null>({
    queryKey: ['agreement', agreementId],
    queryFn: async () => {
      if (!agreementId || agreementId.includes('/')) return null
      const snap = await getDoc(doc(getOpsDb(), 'agreements', agreementId))
      if (!snap.exists()) return null
      return { id: snap.id, ...(snap.data() as AgreementRecord) }
    },
    staleTime: 30 * 1000,
    enabled: validId && enabled,
  })
}
