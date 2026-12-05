// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useBookingCounts } from './useBookingCounts'

const getCountFromServerMock = vi.fn<(...args: unknown[]) => Promise<{ data: () => { count: number } }>>()
const queryMock = vi.fn((...args: unknown[]) => ({ _q: args }))
const whereMock = vi.fn((...args: unknown[]) => ({ _w: args }))

vi.mock('firebase/firestore', () => ({
  getCountFromServer: (...args: unknown[]): Promise<{ data: () => { count: number } }> =>
    getCountFromServerMock(...args),
  query: (...args: unknown[]) => queryMock(...args),
  where: (...args: unknown[]) => whereMock(...args),
}))

vi.mock('@freshnest/shared', () => ({
  bookingsCollection: () => ({ _col: 'bookings' }),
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

describe('useBookingCounts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not query Firestore when disabled', () => {
    renderHook(() => useBookingCounts(false), { wrapper: createWrapper() })
    expect(getCountFromServerMock).not.toHaveBeenCalled()
  })

  it('returns exact server aggregate counts above the 50-row page size', async () => {
    getCountFromServerMock
      .mockResolvedValueOnce({ data: () => ({ count: 120 }) })
      .mockResolvedValueOnce({ data: () => ({ count: 64 }) })
      .mockResolvedValueOnce({ data: () => ({ count: 41 }) })

    const { result } = renderHook(() => useBookingCounts(true), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({
      totalCount: 120,
      pendingCount: 64,
      confirmedCount: 41,
    })
    expect(getCountFromServerMock).toHaveBeenCalledTimes(3)
    expect(whereMock).toHaveBeenCalledWith('status', '==', 'pending')
    expect(whereMock).toHaveBeenCalledWith('status', '==', 'confirmed')
  })
})
