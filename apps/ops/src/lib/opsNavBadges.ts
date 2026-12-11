// Cache-only TanStack Query store for Operations navigation badges (P3-E52):
// Populated by DashboardView when paperwork() computes — zero extra Camelo or Firestore calls.
import { useQuery } from '@tanstack/react-query'
import { queryClient } from './queries'

export interface OpsNavBadges {
  unapprovedTimesheets: number
  uninvoicedDays: number
}

export const EMPTY_OPS_NAV_BADGES: OpsNavBadges = {
  unapprovedTimesheets: 0,
  uninvoicedDays: 0,
}

export const OPS_NAV_BADGES_QUERY_KEY = ['ops', 'navBadges'] as const

/** Writes Operations action counts into the shared TanStack Query cache without fetching. */
export function publishOpsNavBadges(badges: OpsNavBadges): void {
  queryClient.setQueryData<OpsNavBadges>(OPS_NAV_BADGES_QUERY_KEY, (prev) => {
    if (
      prev &&
      prev.unapprovedTimesheets === badges.unapprovedTimesheets &&
      prev.uninvoicedDays === badges.uninvoicedDays
    ) {
      return prev
    }
    return badges
  })
}

/** Subscribes to cache-only Operations nav badges (never triggers a network request). */
export function useOpsNavBadges(): OpsNavBadges {
  const { data } = useQuery<OpsNavBadges>({
    queryKey: OPS_NAV_BADGES_QUERY_KEY,
    queryFn: () => EMPTY_OPS_NAV_BADGES,
    enabled: false,
    initialData: EMPTY_OPS_NAV_BADGES,
  })
  return data ?? EMPTY_OPS_NAV_BADGES
}
