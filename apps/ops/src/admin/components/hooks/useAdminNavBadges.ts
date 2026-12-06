import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getCountFromServer, query, where } from 'firebase/firestore'
import { reviewsCollection } from '@freshnest/shared'
import { getOpsDb } from '../../lib/firebase'
import { BOOKING_COUNTS_QUERY_KEY, useBookingCounts, type BookingCounts } from './useBookingCounts'
import { AGREEMENTS_QUERY_KEY, useAgreements, type AgreementListItem } from './useAgreements'

export const PENDING_REVIEWS_COUNT_QUERY_KEY = ['pendingReviewsCount'] as const
export const LEADS_BADGE_QUERY_KEY = ['leadsAttentionCount'] as const

export interface AdminNavBadges {
  leads: number
  agreements: number
  bookings: number
  reviews: number
}

/**
 * Exact server-side count of reviews awaiting moderation (`approved == false && rejected == false`).
 * Uses Firestore automatic equality index merging — zero new composite indexes required.
 */
export function usePendingReviewsCount(enabled: boolean) {
  return useQuery<number>({
    queryKey: PENDING_REVIEWS_COUNT_QUERY_KEY,
    queryFn: async () => {
      const snap = await getCountFromServer(
        query(
          reviewsCollection(getOpsDb()),
          where('approved', '==', false),
          where('rejected', '==', false),
        ),
      )
      return snap.data().count
    },
    staleTime: 60 * 1000,
    enabled,
  })
}

/**
 * P3-E43: Shared sidebar & bottom-nav badge counts.
 * Proactively fetches only on Home and triage routes so opening `/settings`
 * triggers ZERO `bookings` queries (P3-E43 Acceptance Criterion #6).
 * Reads TanStack Query cache reactively on all other routes.
 */
export function useAdminNavBadges(
  isAuthorized: boolean,
  pathname: string,
  leadsAttentionCount?: number,
): AdminNavBadges {
  const queryClient = useQueryClient()
  const normalized = pathname.replace(/\/+$/, '') || '/today'
  const isHome = normalized === '/today' || normalized === '/admin' || normalized === '/'

  const isBookingsOrHome = isAuthorized && (isHome || normalized.startsWith('/bookings'))
  const isAgreementsOrHome = isAuthorized && (isHome || normalized.startsWith('/agreements'))
  const isReviewsOrHome = isAuthorized && (isHome || normalized.startsWith('/reviews'))

  const bookingCountsQuery = useBookingCounts(isBookingsOrHome)
  const agreementsQuery = useAgreements(isAgreementsOrHome)
  const reviewsCountQuery = usePendingReviewsCount(isReviewsOrHome)
  const leadsCacheQuery = useQuery<number>({
    queryKey: LEADS_BADGE_QUERY_KEY,
    queryFn: () => 0,
    enabled: false,
  })

  const cachedBookingCounts = queryClient.getQueryData<BookingCounts>(BOOKING_COUNTS_QUERY_KEY)
  const cachedAgreements = queryClient.getQueryData<AgreementListItem[]>(AGREEMENTS_QUERY_KEY)
  const cachedReviewsCount = queryClient.getQueryData<number>(PENDING_REVIEWS_COUNT_QUERY_KEY)

  const bookings = bookingCountsQuery.data?.pendingCount ?? cachedBookingCounts?.pendingCount ?? 0
  const agreements = isAgreementsOrHome
    ? agreementsQuery.awaitingSignatureCount
    : (cachedAgreements?.filter((a) => a.status === 'sent').length ?? 0)
  const reviews = reviewsCountQuery.data ?? cachedReviewsCount ?? 0
  const leads = leadsAttentionCount ?? leadsCacheQuery.data ?? 0

  return { leads, agreements, bookings, reviews }
}
