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

  it('P3-E50: offers 2-click partner duplication with P3-E47 absence warning, and opens TimesForm on staggered shifts', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const sentPayloads: Record<string, unknown>[] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
      if (url.includes('/api/attendance') && body.action === 'list') {
        return new Response(
          JSON.stringify({
            entries: [
              {
                id: 'att-daniel',
                employeeId: 'e3',
                employeeName: 'Daniel',
                employeeEmail: null,
                date: '2026-12-07',
                type: 'sick',
                scope: 'partial_day',
                hoursMissed: 1.5,
                notice: 'same_morning',
                coverage: 'solo',
                coveredBy: null,
                affectedClients: ['Team Client'],
                note: null,
                createdAt: 1000,
                createdBy: 'lauren@freshnestco.ca',
                updatedAt: null,
                updatedBy: null,
                removedAt: null,
                removedBy: null,
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/api/timesheet-actions') && body.action === 'create') {
        sentPayloads.push(body)
        return new Response(
          JSON.stringify({ results: [{ id: 't-dup-daniel', ok: true, state: 'DRAFT', message: null }] }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ photos: [], entries: [], clients: [], sites: [] }), { status: 200 })
    })

    // Build data where Daniel (e3) forgot to clock in on Team Client (matching 12:00-14:00 schedule),
    // and Marcus (e4) forgot to clock in on a staggered team visit (09:00-12:00 vs 09:00-11:00).
    const base = makeData()
    const data: ReviewResponse = {
      ...base,
      shifts: [
        ...base.shifts,
        {
          id: 's-stag-1',
          state: 'PUBLISHED',
          startTime: iso('09:00'),
          endTime: iso('12:00'),
          timezone: 'America/Toronto',
          breakDuration: 0,
          client: { id: 'c3', name: 'Staggered Client' },
          assignee: { id: 'e5', name: 'Carla' },
          jobSite: { id: 'js3', name: 'Staggered Client' },
          group: { id: 'g-lead', name: 'Lead Cleaner' },
          checklistAssignments: [],
          shiftPartners: [{ id: 's-stag-2', assignee: { id: 'e4', name: 'Marcus' } }],
        },
        {
          id: 's-stag-2',
          state: 'PUBLISHED',
          startTime: iso('09:00'),
          endTime: iso('11:00'),
          timezone: 'America/Toronto',
          breakDuration: 0,
          client: { id: 'c3', name: 'Staggered Client' },
          assignee: { id: 'e4', name: 'Marcus' },
          jobSite: { id: 'js3', name: 'Staggered Client' },
          group: { id: 'g1', name: 'Cleaning' },
          checklistAssignments: [],
          shiftPartners: [{ id: 's-stag-1', assignee: { id: 'e5', name: 'Carla' } }],
        },
      ],
      // Remove Daniel's t-team-2 so Daniel is missing; add Carla's t-stag-1
      timesheets: [
        ...base.timesheets.filter((t) => t.id !== 't-team-2'),
        {
          id: 't-stag-1',
          state: 'SUBMITTED',
          from: iso('09:02'),
          to: iso('11:58'),
          totalDuration: 176,
          timezone: 'America/Toronto',
          approvedAt: null,
          comments: 0,
          employee: { id: 'e5', name: 'Carla' },
          group: { id: 'g-lead', name: 'Lead Cleaner' },
          client: { id: 'c3', name: 'Staggered Client' },
          jobSite: { id: 'js3', name: 'Staggered Client' },
          referenceObject: { __typename: 'TimeCard', shiftId: 's-stag-1', note: null },
        },
      ],
    }

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <ReviewView
          periodStart="2026-12-04"
          data={data}
          loadedAt={Date.parse('2026-12-08T12:00:00Z')}
          editor={editor}
          isOwner
          autoApproveLastRun={null}
          expire={vi.fn()}
          onChanged={vi.fn()}
          onApplied={vi.fn()}
        />
      </QueryClientProvider>,
    )

    // Both upper row button ("Duplicate for Daniel") and lower missing-shift button ("Duplicate Sylvie’s times") render
    expect(screen.getByTestId('duplicate-partner-btn-e3')).toHaveTextContent('Duplicate for Daniel')
    expect(screen.getByTestId('duplicate-missing-btn-s-team-2')).toHaveTextContent(/Duplicate Sylvie.*times/)

    // Wait for P3-E47 attendance query -> amber "Absence logged" badge appears for Daniel
    await waitFor(() => {
      expect(screen.getByTestId('partner-absence-badge-e3')).toHaveTextContent('Absence logged (Daniel)')
      expect(screen.getByTestId('missing-absence-badge-s-team-2')).toHaveTextContent('Absence logged')
    })

    // 1. Matching schedule: clicking "Duplicate for Daniel" opens Confirm directly with absence warning & copiedFrom payload
    fireEvent.click(screen.getByTestId('duplicate-partner-btn-e3'))
    const dialog = screen.getByRole('dialog', { name: 'Confirm change' })
    expect(dialog).toHaveTextContent("Duplicate Sylvie's timesheet for Daniel in Camelo?")
    expect(screen.getByTestId('confirm-absence-warning')).toHaveTextContent('partial-day absence (sick)')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, add' }))

    await waitFor(() => {
      expect(sentPayloads).toHaveLength(1)
    })
    expect(sentPayloads[0]).toMatchObject({
      action: 'create',
      employeeId: 'e3',
      from: iso('12:00'),
      to: iso('14:00'),
      groupId: 'g1',
      clientId: 'c2',
      jobSiteId: 'js2',
      copiedFrom: { timesheetId: 't-team-1', employeeName: 'Sylvie' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }))

    // 2. Staggered schedule: clicking "Duplicate for Marcus" opens pre-filled TimesForm with staggered notice instead of direct Confirm
    fireEvent.click(screen.getByTestId('duplicate-partner-btn-e4'))
    expect(screen.queryByRole('dialog', { name: 'Confirm change' })).not.toBeInTheDocument()
    expect(screen.getByTestId('times-form-notice')).toHaveTextContent('staggered')
  })
})
