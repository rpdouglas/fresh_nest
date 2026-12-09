// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AutoApproveSettings, ReviewResponse } from '../types'
import ReviewView from './ReviewView'

const editor = {
  email: 'lauren@freshnestco.ca',
  token: 'dev:lauren@freshnestco.ca',
  role: 'office' as const,
  claimRole: 'owner' as const,
}

const iso = (hhmm: string) => `2026-12-07T${hhmm}:00-05:00`

function makeData(): ReviewResponse {
  return {
    periodStart: '2026-12-04',
    from: '2026-12-04T05:00:00.000Z',
    to: '2026-12-11T05:00:00.000Z',
    shifts: [
      {
        id: 's-clean',
        state: 'PUBLISHED',
        startTime: iso('09:00'),
        endTime: iso('11:00'),
        timezone: 'America/Toronto',
        breakDuration: 0,
        client: { id: 'c1', name: 'Clean Client' },
        assignee: { id: 'e1', name: 'Brenda' },
        jobSite: { id: 'js1', name: 'Clean Client' },
        group: { id: 'g1', name: 'Cleaning' },
        checklistAssignments: [{ completionPercentage: 100, checklist: { name: 'Standard' } }],
        shiftPartners: [],
      },
      {
        id: 's-team-1',
        state: 'PUBLISHED',
        startTime: iso('12:00'),
        endTime: iso('14:00'),
        timezone: 'America/Toronto',
        breakDuration: 0,
        client: { id: 'c2', name: 'Team Client' },
        assignee: { id: 'e2', name: 'Sylvie' },
        jobSite: { id: 'js2', name: 'Team Client' },
        group: { id: 'g1', name: 'Cleaning' },
        checklistAssignments: [],
        shiftPartners: [{ id: 's-team-2', assignee: { id: 'e3', name: 'Daniel' } }],
      },
      {
        id: 's-team-2',
        state: 'PUBLISHED',
        startTime: iso('12:00'),
        endTime: iso('14:00'),
        timezone: 'America/Toronto',
        breakDuration: 0,
        client: { id: 'c2', name: 'Team Client' },
        assignee: { id: 'e3', name: 'Daniel' },
        jobSite: { id: 'js2', name: 'Team Client' },
        group: { id: 'g1', name: 'Cleaning' },
        checklistAssignments: [],
        shiftPartners: [{ id: 's-team-1', assignee: { id: 'e2', name: 'Sylvie' } }],
      },
    ],
    otherShifts: [],
    timesheets: [
      {
        id: 't-clean',
        state: 'SUBMITTED',
        from: iso('09:05'),
        to: iso('11:05'),
        totalDuration: 120,
        timezone: 'America/Toronto',
        approvedAt: null,
        comments: 0,
        employee: { id: 'e1', name: 'Brenda' },
        group: { id: 'g1', name: 'Cleaning' },
        client: { id: 'c1', name: 'Clean Client' },
        jobSite: { id: 'js1', name: 'Clean Client' },
        referenceObject: { __typename: 'TimeCard', shiftId: 's-clean', note: null },
      },
      {
        id: 't-team-1',
        state: 'SUBMITTED',
        from: iso('12:00'),
        to: iso('14:00'),
        totalDuration: 120,
        timezone: 'America/Toronto',
        approvedAt: null,
        comments: 0,
        employee: { id: 'e2', name: 'Sylvie' },
        group: { id: 'g1', name: 'Cleaning' },
        client: { id: 'c2', name: 'Team Client' },
        jobSite: { id: 'js2', name: 'Team Client' },
        referenceObject: { __typename: 'TimeCard', shiftId: 's-team-1', note: null },
      },
      {
        id: 't-team-2',
        state: 'SUBMITTED',
        from: iso('12:00'),
        to: iso('14:08'),
        totalDuration: 128,
        timezone: 'America/Toronto',
        approvedAt: null,
        comments: 0,
        employee: { id: 'e3', name: 'Daniel' },
        group: { id: 'g1', name: 'Cleaning' },
        client: { id: 'c2', name: 'Team Client' },
        jobSite: { id: 'js2', name: 'Team Client' },
        referenceObject: { __typename: 'TimeCard', shiftId: 's-team-2', note: null },
      },
    ],
  }
}

function renderView(opts: { isOwner: boolean; autoApprove?: AutoApproveSettings }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ReviewView
        periodStart="2026-12-04"
        data={makeData()}
        loadedAt={Date.parse('2026-12-08T12:00:00Z')}
        editor={editor}
        isOwner={opts.isOwner}
        autoApprove={opts.autoApprove}
        autoApproveLastRun={null}
        expire={vi.fn()}
        onChanged={vi.fn()}
        onApplied={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

describe('ReviewView — P3-E48 auto-approval badges, 1-click approve clean, and Owner vs Manager panel', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('badges clean vs team-spread held rows, opens Confirm with only clean rows, and shows auto-approved summary', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const body = init?.body ? (JSON.parse(String(init.body)) as { action?: string }) : {}
      if (url.includes('/api/visit-photos')) {
        return new Response(JSON.stringify({ photos: [] }), { status: 200 })
      }
      if (url.includes('/api/timesheet-actions') && body.action === 'log') {
        return new Response(
          JSON.stringify({
            entries: [
              {
                at: Date.parse('2026-12-07T18:00:00Z'),
                email: 'auto-approve@system',
                action: 'auto-approve',
                timesheetId: 't-prev',
                employee: 'Marcus',
                sheetFrom: '2026-12-06T09:00:00-05:00',
                before: { state: 'SUBMITTED' },
                after: { state: 'APPROVED' },
                ok: true,
                message: null,
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({}), { status: 200 })
    })

    renderView({ isOwner: true })

    expect(screen.getByTestId('auto-approve-clean-badge')).toHaveTextContent('Clean')
    expect(screen.getAllByTestId('hold-reason-team_end_spread')).toHaveLength(2)

    const approveCleanBtn = screen.getByTestId('approve-clean-btn')
    expect(approveCleanBtn).toHaveTextContent('Approve 1 clean')
    fireEvent.click(approveCleanBtn)

    // Confirm preview lists ONLY the 1 clean entry (Brenda), never the 2 held team entries
    const dialog = screen.getByRole('dialog', { name: 'Confirm change' })
    expect(dialog).toHaveTextContent('Brenda')
    expect(dialog).not.toHaveTextContent('Sylvie')
    expect(dialog).not.toHaveTextContent('Daniel')

    // Collapsible auto-approved summary loads from scheduleChangeLog
    await waitFor(() => {
      expect(screen.getByTestId('auto-approved-summary-panel')).toHaveTextContent('Auto-approved this period (1)')
    })
  })

  it('shows editable controls for Owner and read-only rules for Manager (P16 Ryan)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ photos: [], entries: [] }), { status: 200 }))

    // Owner sees Configure button and Save settings form
    const { unmount } = renderView({ isOwner: true })
    fireEvent.click(screen.getByRole('button', { name: 'Configure auto-approve' }))
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run dry-run preview now' })).toBeInTheDocument()
    unmount()

    // Manager sees View rules and read-only note (no Save settings button), but can still click Approve clean
    renderView({ isOwner: false })
    fireEvent.click(screen.getByRole('button', { name: 'View rules' }))
    expect(screen.getByTestId('auto-approve-readonly-note')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument()
    expect(screen.getByTestId('approve-clean-btn')).toBeEnabled()
  })
})
