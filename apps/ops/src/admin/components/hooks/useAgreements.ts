import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getDocs, limit, orderBy, query } from 'firebase/firestore'
import { bookingsCollection, type AgreementRecord, type Booking } from '@freshnest/shared'
import { getOpsDb } from '../../lib/firebase'
import { listAgreements } from '../../lib/agreements'

export type AgreementListItem = AgreementRecord & { id: string }

export const AGREEMENTS_QUERY_KEY = ['agreements'] as const
export const PREFILL_BOOKINGS_QUERY_KEY = ['recentBookingsForPrefill'] as const

/**
 * P3-E43 (Slice 0, N4): TanStack Query wrapper around `listAgreements()` so AgreementsTab,
 * AdminHomePage, and sidebar badges share one cached query.
 */
export function useAgreements(enabled: boolean) {
  const queryClient = useQueryClient()

  const queryResult = useQuery<AgreementListItem[]>({
    queryKey: AGREEMENTS_QUERY_KEY,
    queryFn: listAgreements,
    staleTime: 60 * 1000,
    enabled,
  })

  const agreements = queryResult.data ?? []
  const awaitingSignatureCount = agreements.filter((a) => a.status === 'sent').length

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: AGREEMENTS_QUERY_KEY })
  }

  return {
    agreements,
    awaitingSignatureCount,
    isLoading: queryResult.isLoading,
    error: queryResult.error,
    reload,
  }
}

/**
 * P3-E43 (Slice 0, N2): Loads up to 200 recent bookings on demand when opening `NewAgreementModal`
 * from the Agreements tab — decoupled from BookingsTab's 50-row page limit and active filters.
 */
export function useRecentBookingsForPrefill(enabled: boolean) {
  return useQuery<Booking[]>({
    queryKey: PREFILL_BOOKINGS_QUERY_KEY,
    queryFn: async () => {
      const snap = await getDocs(
        query(bookingsCollection(getOpsDb()), orderBy('createdAt', 'desc'), limit(200)),
      )
      return snap.docs.map((d) => d.data())
    },
    staleTime: 2 * 60 * 1000,
    enabled,
  })
}
