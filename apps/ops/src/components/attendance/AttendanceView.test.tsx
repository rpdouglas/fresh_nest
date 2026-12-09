// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import type { AttendanceRecord } from '../../types'
import AttendanceView from './AttendanceView'
import { LogAbsenceModal } from './LogAbsenceModal'

const mockEntries: AttendanceRecord[] = [
  {
    id: 'a1',
    employeeId: 'u1',
    employeeName: 'Carla Example',
    employeeEmail: 'carla@example.com',
    date: '2026-12-07',
    type: 'sick',
    scope: 'full_day',
    hoursMissed: 5,
    notice: 'under_2h',
    coverage: 'covered',
    coveredBy: { id: 'u2', name: 'Brenda Helper' },
    affectedClients: ['Diane L.'],
    note: 'Called before morning shift',
    createdAt: 1000,
    createdBy: 'lauren@freshnestco.ca',
    updatedAt: null,
    updatedBy: null,
    removedAt: null,
    removedBy: null,
  },
  {
    id: 'a2',
    employeeId: 'u3',
    employeeName: 'Marcus Student',
    employeeEmail: 'marcus@example.com',
    date: '2026-12-08',
    type: 'no_show',
    scope: 'full_day',
    hoursMissed: null,
    notice: 'none',
    coverage: 'cancelled',
    coveredBy: null,
    affectedClients: [],
    note: null,
    createdAt: 2000,
    createdBy: 'ryan@freshnestco.ca',
    updatedAt: null,
    updatedBy: null,
    removedAt: null,
    removedBy: null,
  },
]

const editor = { email: 'lauren@freshnestco.ca', token: 'dev:lauren@freshnestco.ca', role: 'office' as const }

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

describe('AttendanceView & LogAbsenceModal (P3-E47)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
        if (url === '/api/attendance' && body.action === 'list') {
          return new Response(JSON.stringify({ entries: mockEntries }), { status: 200 })
        }
        if (url === '/api/timesheet-actions' && body.action === 'employees') {
          return new Response(
            JSON.stringify({
              employees: [
                { id: 'u1', name: 'Carla Example' },
                { id: 'u2', name: 'Brenda Helper' },
                { id: 'u3', name: 'Marcus Student' },
              ],
            }),
            { status: 200 },
          )
        }
        if (url === '/api/timesheets') {
          return new Response(JSON.stringify({ periodStart: body.periodStart, from: '', to: '', timesheets: [] }), { status: 200 })
        }
        if (url === '/api/attendance' && body.action === 'create') {
          return new Response(
            JSON.stringify({
              error: 'An absence is already logged for Carla Example on 2026-12-07',
              code: 'duplicate',
              existing: mockEntries[0],
            }),
            { status: 409 },
          )
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders KPI strip, per-cleaner summary with Flag & Covered for others, and filters when clicking a cleaner', async () => {
    const onLog = vi.fn()
    const onEdit = vi.fn()
    render(
      <QueryClientProvider client={makeClient()}>
        <I18nextProvider i18n={i18n}>
          <AttendanceView
            editor={editor}
            today="2026-12-09"
            onExpired={vi.fn()}
            onLogAbsence={onLog}
            onEditAbsence={onEdit}
          />
        </I18nextProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Called before morning shift')).toBeInTheDocument()
    // Per-cleaner summary includes Carla, Marcus (Flag for no-show), and Brenda (Covered for others)
    expect(screen.getByRole('button', { name: 'Carla Example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Brenda Helper' })).toBeInTheDocument()
    expect(screen.getByText('Flag')).toBeInTheDocument()
    expect(screen.getByText('Covered by Brenda Helper')).toBeInTheDocument()

    // Clicking Carla filters the log down to 1 record
    fireEvent.click(screen.getByRole('button', { name: 'Carla Example' }))
    expect(screen.getByText('1 record(s)')).toBeInTheDocument()
    expect(screen.getByText('Filtering by Carla Example')).toBeInTheDocument()

    // Primary Log absence button delegates to modal handler
    fireEvent.click(screen.getByRole('button', { name: 'Log absence' }))
    expect(onLog).toHaveBeenCalledTimes(1)
  })

  it('renders LogAbsenceModal with Ontario ESA privacy reminder and recovers from 409 duplicate into edit mode', async () => {
    render(
      <QueryClientProvider client={makeClient()}>
        <I18nextProvider i18n={i18n}>
          <LogAbsenceModal
            open
            token={editor.token}
            today="2026-12-09"
            prefill={{ employeeId: 'u1', employeeName: 'Carla Example', date: '2026-12-07' }}
            onClose={vi.fn()}
            onExpired={vi.fn()}
          />
        </I18nextProvider>
      </QueryClientProvider>,
    )

    expect(screen.getByText(/Do not record medical diagnoses/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/Employee/i)).toHaveValue('u1'))

    fireEvent.click(screen.getByRole('button', { name: 'Save absence' }))

    expect(await screen.findByText('Already logged for this date')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit existing entry' }))
    expect(screen.getByRole('heading', { name: 'Edit attendance entry' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Internal note/i)).toHaveValue('Called before morning shift')
  })

  it('translates AttendanceView cleanly into French', async () => {
    await i18n.changeLanguage('fr')
    render(
      <QueryClientProvider client={makeClient()}>
        <I18nextProvider i18n={i18n}>
          <AttendanceView
            editor={editor}
            today="2026-12-09"
            onExpired={vi.fn()}
            onLogAbsence={vi.fn()}
            onEditAbsence={vi.fn()}
          />
        </I18nextProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole('button', { name: 'Signaler une absence' })).toBeInTheDocument()
    expect(screen.getByText('Par employé')).toBeInTheDocument()
    expect(screen.getByText('Journal des absences')).toBeInTheDocument()
  })
})
