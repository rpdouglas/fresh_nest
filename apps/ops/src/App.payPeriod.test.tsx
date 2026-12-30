// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './i18n'
import App from './App'
import * as api from './api'
import { fridayOf, lastCompletedPeriod } from './lib/payroll'
import { applyConfirmed, forgetLoaded, queryClient } from './lib/queries'
import { TZ, todayIn } from './lib/week'
import type { ReviewResponse, ReviewSheet } from './types'

vi.mock('./lazyReports', async () => {
  const actual = await vi.importActual<typeof import('./lazyReports')>('./lazyReports')
  return {
    ...actual,
    prefetchReports: () => {},
    PayrollView: ({ periodStart }: { periodStart: string }) => <div data-testid="payroll-period">{periodStart}</div>,
    ReviewView: ({ periodStart }: { periodStart: string }) => <div data-testid="review-period">{periodStart}</div>,
  }
})

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>
}

const makeSheet = (id: string, periodStart: string, state: string): ReviewSheet => ({
  id,
  state,
  from: `${periodStart}T09:00:00-04:00`,
  to: `${periodStart}T11:00:00-04:00`,
  totalDuration: 120,
  timezone: 'America/Toronto',
  approvedAt: state === 'APPROVED' ? `${periodStart}T12:00:00-04:00` : null,
  employee: { id: 'emp-1', name: 'Brenda' },
  group: null,
  client: null,
  jobSite: null,
  referenceObject: { __typename: 'TimeCard', shiftId: null },
})

const makeReview = (periodStart: string, timesheets: ReviewSheet[]): ReviewResponse => ({
  periodStart,
  from: `${periodStart}T00:00:00-04:00`,
  to: `${periodStart}T23:59:59-04:00`,
  timesheets,
  shifts: [],
  otherShifts: [],
})

const session = {
  editor: { token: 'dev:lauren@example.com', email: 'lauren@example.com', role: 'office' as const, claimRole: 'owner' as const },
  note: null,
  signIn: vi.fn(),
  expire: vi.fn(),
  signOut: vi.fn(),
}

describe('App smart default pay period on /pay views', () => {
  const today = todayIn(TZ)
  const thisPeriod = fridayOf(today)
  const lastPeriod = lastCompletedPeriod(today)

  beforeEach(() => {
    forgetLoaded()
    vi.spyOn(api, 'fetchSettings').mockResolvedValue({
      grace: { minutes: 15, updatedAt: null, updatedBy: null },
      autoApprove: {
        mode: 'dry_run',
        scheduleToleranceMinutes: 15,
        teamSpreadMinutes: 10,
        coolOffMinutes: 60,
        liveEnabledAt: null,
        updatedAt: null,
        updatedBy: null,
      },
      autoApproveLastRun: null,
      capacity: {
        teamsByDay: { mon: 3, tue: 3, wed: 3, thu: 3, fri: 3, sat: 1 },
        windowStartMinutes: 480,
        windowEndMinutes: 900,
        bufferMinutes: 15,
        updatedAt: null,
        updatedBy: null,
      },
    })
  })

  afterEach(() => {
    cleanup()
    forgetLoaded()
    vi.restoreAllMocks()
  })

  it('opens lastPeriod when it still has waiting timesheets, and stays put after they are approved', async () => {
    vi.spyOn(api, 'fetchReview').mockImplementation(async (start) => {
      if (start === lastPeriod) return makeReview(lastPeriod, [makeSheet('ts-1', lastPeriod, 'SUBMITTED')])
      return makeReview(start, [])
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/pay?view=payroll']}>
          <App session={session} />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('payroll-period')).toHaveTextContent(lastPeriod)
    })
    expect(screen.getByTestId('location')).toHaveTextContent('/pay?view=payroll')
    expect(screen.getByRole('button', { name: 'Last period' })).toBeDisabled()

    // Approving the final waiting timesheet keeps the user on lastPeriod so they can finish CSV/checks,
    // while the header quick-jump button flips to an enabled "This period".
    act(() => {
      applyConfirmed([{ id: 'ts-1', ok: true, state: 'APPROVED', message: null }])
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'This period' })).toBeEnabled()
    })
    expect(screen.getByTestId('payroll-period')).toHaveTextContent(lastPeriod)
  })

  it('opens thisPeriod with a clean URL when lastPeriod has no waiting timesheets', async () => {
    vi.spyOn(api, 'fetchReview').mockImplementation(async (start) => {
      if (start === lastPeriod) {
        return makeReview(lastPeriod, [
          makeSheet('ts-1', lastPeriod, 'APPROVED'),
          makeSheet('ts-2', lastPeriod, 'REJECTED'),
        ])
      }
      return makeReview(start, [makeSheet('ts-3', start, 'SUBMITTED')])
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/pay?view=payroll']}>
          <App session={session} />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('payroll-period')).toHaveTextContent(thisPeriod)
    })
    expect(screen.getByTestId('location')).toHaveTextContent('/pay?view=payroll')
    expect(screen.getByRole('button', { name: 'This period' })).toBeDisabled()
  })

  it('respects an explicit ?period= URL even when lastPeriod is all approved', async () => {
    vi.spyOn(api, 'fetchReview').mockImplementation(async (start) => makeReview(start, []))

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/pay?view=payroll&period=${lastPeriod}`]}>
          <App session={session} />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('payroll-period')).toHaveTextContent(lastPeriod)
    })
    expect(screen.getByRole('button', { name: 'This period' })).toBeEnabled()
  })
})
