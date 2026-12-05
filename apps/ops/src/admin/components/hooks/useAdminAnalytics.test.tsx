// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { LEAD_COLORS, useAdminAnalytics } from './useAdminAnalytics'

const callableSpy = vi.fn()

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'en' } }),
}))

vi.mock('firebase/functions', () => ({
  httpsCallable: () => callableSpy,
}))

vi.mock('../../lib/firebase', () => ({ getOpsDb: () => ({}), getOpsAuth: () => ({ currentUser: { email: 'admin@freshnest.test' } }), getOpsFunctions: () => ({}), getOpsDatabaseId: () => '(default)', isFirebaseConfigured: true }))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('useAdminAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not invoke getAnalyticsKPIs when enabled is false (F14)', () => {
    renderHook(() => useAdminAnalytics(false), { wrapper: createWrapper() })
    expect(callableSpy).not.toHaveBeenCalled()
  })

  it('invokes getAnalyticsKPIs when enabled is true', async () => {
    callableSpy.mockResolvedValueOnce({
      data: {
        analyticsTotalBookings: 42,
        analyticsTotalRevenue: 8400,
        analyticsAvgBookingValue: 200,
        leadSourceData: [],
        monthlyTrendData: [],
        channelsPerformance: [],
        referredBookingsCount: 3,
      },
    })

    const { result } = renderHook(() => useAdminAnalytics(true), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.analyticsTotalBookings).toBe(42))
    expect(callableSpy).toHaveBeenCalledTimes(1)
  })

  it('uses exact design-system.md brand hex values for LEAD_COLORS (N5)', () => {
    expect(LEAD_COLORS.organic).toBe('#547788')
    expect(LEAD_COLORS.google).toBe('#7fa0b0')
    expect(LEAD_COLORS.referral).toBe('#c4b09a')
    expect(LEAD_COLORS.facebook).toBe('#3f5f6e')
    expect(LEAD_COLORS.direct).toBe('#5f727c')
  })
})
