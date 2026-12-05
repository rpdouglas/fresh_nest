import { useQuery } from '@tanstack/react-query'
import { getCountFromServer, query, where } from 'firebase/firestore'
import { bookingsCollection } from '@freshnest/shared'
import { getOpsDb } from '../../lib/firebase'

export interface BookingCounts {
  totalCount: number
  pendingCount: number
  confirmedCount: number
}

export const BOOKING_COUNTS_QUERY_KEY = ['bookingCounts'] as const

/**
 * P3-E43 (Slice 0, fixes F12): Server-accurate booking aggregates via Firestore `getCountFromServer()`.
 * Never capped by the 50-row table pagination limit or skewed by active table filters.
 */
export function useBookingCounts(enabled: boolean) {
  return useQuery<BookingCounts>({
    queryKey: BOOKING_COUNTS_QUERY_KEY,
    queryFn: async () => {
      const col = bookingsCollection(getOpsDb())
      const [totalSnap, pendingSnap, confirmedSnap] = await Promise.all([
        getCountFromServer(query(col)),
        getCountFromServer(query(col, where('status', '==', 'pending'))),
        getCountFromServer(query(col, where('status', '==', 'confirmed'))),
      ])
      return {
        totalCount: totalSnap.data().count,
        pendingCount: pendingSnap.data().count,
        confirmedCount: confirmedSnap.data().count,
      }
    },
    staleTime: 60 * 1000,
    enabled,
  })
}
