// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useAgreements, useRecentBookingsForPrefill } from './useAgreements'

const listAgreementsMock = vi.fn<(...args: unknown[]) => Promise<Array<{ id: string; status: string }>>>()
const getDocsMock = vi.fn<(...args: unknown[]) => Promise<{ docs: Array<{ data: () => Record<string, unknown> }> }>>()

vi.mock('../../lib/agreements', () => ({
  listAgreements: (...args: unknown[]): Promise<Array<{ id: string; status: string }>> =>
    listAgreementsMock(...args),
}))

vi.mock('firebase/firestore', () => ({
  getDocs: (...args: unknown[]): Promise<{ docs: Array<{ data: () => Record<string, unknown> }> }> =>
    getDocsMock(...args),
  limit: (n: number) => ({ _limit: n }),
  orderBy: (f: string, d: string) => ({ _orderBy: [f, d] }),
  query: (...args: unknown[]) => ({ _q: args }),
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

describe('useAgreements & useRecentBookingsForPrefill', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not fetch agreements when disabled', () => {
    renderHook(() => useAgreements(false), { wrapper: createWrapper() })
    expect(listAgreementsMock).not.toHaveBeenCalled()
  })

  it('returns cached agreements and awaitingSignatureCount when enabled (N4)', async () => {
    listAgreementsMock.mockResolvedValueOnce([
      { id: 'a1', status: 'sent' },
      { id: 'a2', status: 'signed' },
      { id: 'a3', status: 'sent' },
    ])

    const { result } = renderHook(() => useAgreements(true), { wrapper: createWrapper() })
    await waitFor(() => expect(result.current.agreements).toHaveLength(3))
    expect(result.current.awaitingSignatureCount).toBe(2)
  })

  it('loads up to 200 recent bookings only when prefill modal opens (N2)', async () => {
    renderHook(() => useRecentBookingsForPrefill(false), { wrapper: createWrapper() })
    expect(getDocsMock).not.toHaveBeenCalled()

    getDocsMock.mockResolvedValueOnce({
      docs: [{ data: () => ({ id: 'bk-99', firstName: 'Diane' }) }],
    })
    const { result } = renderHook(() => useRecentBookingsForPrefill(true), { wrapper: createWrapper() })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(getDocsMock).toHaveBeenCalledTimes(1)
  })
})
