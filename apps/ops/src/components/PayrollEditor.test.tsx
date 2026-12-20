// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Entry } from '../lib/payroll'
import { ChangeLog, Confirm, TimesForm } from './PayrollEditor'
import type { Editor } from './useEditor'

const editor: Editor = { email: 'lauren@freshnestco.ca', token: 'tok-test', role: 'office' }

function makeEntry(over: Partial<Entry['sheet']> = {}, approved = false): Entry {
  return {
    sheet: {
      id: 'ts-1',
      state: approved ? 'APPROVED' : 'SUBMITTED',
      from: '2026-10-06T09:00:00-04:00',
      to: '2026-10-06T12:00:00-04:00',
      totalDuration: 180,
      timezone: 'America/Toronto',
      approvedAt: approved ? '2026-10-06T13:00:00-04:00' : null,
      employee: { id: 'e1', name: 'Carla' },
      group: { id: 'g1', name: 'Cleaning' },
      client: { id: 'c1', name: 'Cedar Lodge' },
      jobSite: { id: 's1', name: 'Cedar Lodge' },
      referenceObject: { __typename: 'TimeCard', shiftId: 'shift-1' },
      ...over,
    },
    minutes: 180,
    approved,
    flags: [],
  }
}

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('P3-E55 TimesForm date editing', () => {
  it('renders a Date input when allowDateChange is true and submits the updated date with overnight rollover', () => {
    const onReview = vi.fn()
    wrap(
      <TimesForm
        title="Edit entry: Tue Oct 6, Carla"
        date="2026-10-06"
        allowDateChange
        start="09:00"
        end="12:00"
        onReview={onReview}
        onCancel={vi.fn()}
      />,
    )

    const dateInput = screen.getByLabelText('Date') as HTMLInputElement
    expect(dateInput.type).toBe('date')
    expect(dateInput.value).toBe('2026-10-06')

    // Change date to Oct 9 and set overnight times (22:00 -> 01:30)
    fireEvent.change(dateInput, { target: { value: '2026-10-09' } })
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '22:00' } })
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '01:30' } })
    expect(screen.getByText(/3h 30m/)).toBeInTheDocument()
    expect(screen.getByText(/ends the next day/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(onReview).toHaveBeenCalledTimes(1)
    expect(onReview.mock.calls[0][0]).toMatchObject({
      from: '2026-10-09T22:00:00-04:00',
      to: '2026-10-10T01:30:00-04:00',
    })
  })

  it('disables Review cleanly if the Date input is cleared', () => {
    wrap(
      <TimesForm
        title="Edit entry: Tue Oct 6, Carla"
        date="2026-10-06"
        allowDateChange
        start="09:00"
        end="12:00"
        onReview={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
  })
})

describe('P3-E55 Confirm date-change diff and warnings', () => {
  it('shows date diff, cross-period warning, shift-linked note, and approved note when moving an approved shift-linked entry across pay periods', () => {
    wrap(
      <Confirm
        pending={{
          action: 'update',
          entry: makeEntry({}, true),
          from: '2026-10-09T09:00:00-04:00',
          to: '2026-10-09T12:00:00-04:00',
        }}
        editor={editor}
        onDone={vi.fn()}
        onExpired={vi.fn()}
      />,
    )

    expect(screen.getByText('Change the date and times on this entry in Camelo?')).toBeInTheDocument()
    expect(screen.getByText(/Tue Oct 6 → Fri Oct 9 · Carla · approved/)).toBeInTheDocument()
    expect(screen.getByText(/Now: Tue Oct 6 · 9:00 AM – 12:00 PM/)).toBeInTheDocument()
    expect(screen.getByText(/New: Fri Oct 9 · 9:00 AM – 12:00 PM/)).toBeInTheDocument()
    expect(screen.getByTestId('confirm-period-warning')).toHaveTextContent(
      'This moves the entry into the Fri Oct 9 pay period. It will leave this view after you confirm.',
    )
    expect(
      screen.getByText(/This entry is linked to a scheduled shift on Tue Oct 6\. Moving the timesheet does not move the shift in Camelo\./),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/This entry is approved, so the new times count toward pay as soon as you confirm\./),
    ).toBeInTheDocument()
  })

  it('omits cross-period warning and shift-linked note for an unlinked same-period date change', () => {
    wrap(
      <Confirm
        pending={{
          action: 'update',
          entry: makeEntry({ referenceObject: null }, false),
          from: '2026-10-07T09:00:00-04:00',
          to: '2026-10-07T12:00:00-04:00',
        }}
        editor={editor}
        onDone={vi.fn()}
        onExpired={vi.fn()}
      />,
    )

    expect(screen.getByText('Change the date and times on this entry in Camelo?')).toBeInTheDocument()
    expect(screen.queryByTestId('confirm-period-warning')).not.toBeInTheDocument()
    expect(screen.queryByText(/scheduled shift/)).not.toBeInTheDocument()
  })
})

describe('P3-E55 ChangeLog date-change formatting', () => {
  it('shows before and after dates when an update moved the timesheet to a different day', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          entries: [
            {
              at: Date.parse('2026-10-07T14:00:00Z'),
              email: 'lauren@freshnestco.ca',
              action: 'update',
              timesheetId: 'ts-1',
              employee: 'Carla',
              sheetFrom: '2026-10-06T09:00:00-04:00',
              before: { state: 'SUBMITTED', from: '2026-10-06T09:00:00-04:00', to: '2026-10-06T12:00:00-04:00' },
              after: { state: 'SUBMITTED', from: '2026-10-09T09:00:00-04:00', to: '2026-10-09T12:00:00-04:00' },
              ok: true,
              message: null,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    wrap(<ChangeLog periodStart="2026-10-02" editor={editor} version={0} onExpired={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Changes made from this site in this pay period/ }))

    expect(await screen.findByText(/Tue Oct 6 9:00 AM – 12:00 PM → Fri Oct 9 9:00 AM – 12:00 PM/)).toBeInTheDocument()
  })
})
