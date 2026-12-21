// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { DEFAULT_CAPACITY_SETTINGS, type CapacitySettings } from '@freshnest/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api'
import '../../i18n'
import i18n from '../../i18n'
import type { Shift, WeekResponse } from '../../types'
import type { Editor } from '../useEditor'
import CapacityView from './CapacityView'

vi.mock('../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api')>()
  return {
    ...actual,
    fetchWeek: vi.fn(),
    saveCapacitySettings: vi.fn(),
  }
})

const TODAY = '2026-12-09' // Wednesday -> This week = 2026-12-07, Next week = 2026-12-14
const NEXT_WEEK = '2026-12-14'

const iso = (date: string, hhmm: string) => `${date}T${hhmm}:00-05:00`

function makeShift(id: string, date: string, start: string, end: string, over: Partial<Shift> = {}): Shift {
  return {
    id,
    title: null,
    state: 'PUBLISHED',
    startTime: iso(date, start),
    endTime: iso(date, end),
    timezone: 'America/Toronto',
    breakDuration: 0,
    note: null,
    systemNote: null,
    client: { id: `c-${id}`, name: `Client ${id}`, clientNumber: null, phoneNumber: null, email: null },
    assignee: { id: 'u1', name: 'Brenda Côté' },
    jobSite: { name: 'Home', address: '123 Main St', note: null },
    schedule: { id: 's1', name: 'Main' },
    group: { name: 'Cleaning' },
    shiftPartners: [],
    checklistAssignments: [],
    ...over,
  }
}

function renderCapacity(settings: CapacitySettings = DEFAULT_CAPACITY_SETTINGS, claimRole: 'owner' | 'manager' = 'owner') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const editor: Editor = {
    token: 'dev:lauren@freshnestco.ca',
    email: claimRole === 'owner' ? 'lauren@freshnestco.ca' : 'ryan@freshnestco.ca',
    role: 'office',
    claimRole,
  }
  const onExpired = vi.fn()
  const view = render(
    <QueryClientProvider client={qc}>
      <CapacityView editor={editor} today={TODAY} settings={settings} onExpired={onExpired} />
    </QueryClientProvider>,
  )
  return { ...view, onExpired, qc }
}

describe('P3-E49 CapacityView', () => {
  const writeText = vi.fn().mockResolvedValue(undefined)

  beforeEach(async () => {
    vi.clearAllMocks()
    await i18n.changeLanguage('en')
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
  })

  it('defaults to Next week (Mon–Sat), shows Published/Unpublished/Unassigned/On Call, and toggles filters live', async () => {
    const mon = '2026-12-14'
    const shifts: Shift[] = [
      // Team 1 (Published): 8:00–10:00 and 12:00–14:00 (middle gap fits 1.5h at 10:15, NOT 2h)
      makeShift('p1a', mon, '08:00', '10:00', {
        client: { id: 'c1', name: 'Harper Home', clientNumber: null, phoneNumber: null, email: null },
        assignee: { id: 'u1', name: 'Brenda Côté' },
        shiftPartners: [{ id: 'p1b', assignee: { id: 'u2', name: 'Maya Okafor' } }],
      }),
      makeShift('p1b', mon, '08:00', '10:00', {
        client: { id: 'c1', name: 'Harper Home', clientNumber: null, phoneNumber: null, email: null },
        assignee: { id: 'u2', name: 'Maya Okafor' },
        shiftPartners: [{ id: 'p1a', assignee: { id: 'u1', name: 'Brenda Côté' } }],
      }),
      makeShift('p2a', mon, '12:00', '14:00', {
        client: { id: 'c2', name: 'Lafleur Condo', clientNumber: null, phoneNumber: null, email: null },
        assignee: { id: 'u1', name: 'Brenda Côté' },
        shiftPartners: [{ id: 'p2b', assignee: { id: 'u2', name: 'Maya Okafor' } }],
      }),
      makeShift('p2b', mon, '12:00', '14:00', {
        client: { id: 'c2', name: 'Lafleur Condo', clientNumber: null, phoneNumber: null, email: null },
        assignee: { id: 'u2', name: 'Maya Okafor' },
        shiftPartners: [{ id: 'p2a', assignee: { id: 'u1', name: 'Brenda Côté' } }],
      }),
      // Team 2 (Unpublished DRAFT): 9:00–11:00
      makeShift('d1', mon, '09:00', '11:00', {
        state: 'DRAFT',
        client: { id: 'c3', name: 'Draft Client', clientNumber: null, phoneNumber: null, email: null },
        assignee: { id: 'u3', name: 'Alex Reid' },
      }),
      // Unassigned OPENING: 8:00–10:00
      makeShift('o1', mon, '08:00', '10:00', {
        state: 'OPENING',
        client: { id: 'c4', name: 'Open Slot Client', clientNumber: null, phoneNumber: null, email: null },
        assignee: null,
      }),
      // On Call backup
      makeShift('oc1', mon, '08:00', '16:00', {
        group: { name: 'On Call' },
        client: null,
        jobSite: null,
        assignee: { id: 'u9', name: 'Carla Backup' },
      }),
    ]

    vi.mocked(api.fetchWeek).mockResolvedValue({
      weekStart: NEXT_WEEK,
      from: iso(NEXT_WEEK, '00:00'),
      to: iso('2026-12-21', '00:00'),
      shifts,
    } satisfies WeekResponse)

    renderCapacity({
      ...DEFAULT_CAPACITY_SETTINGS,
      teamsByDay: { mon: 3, tue: 1, wed: 1, thu: 1, fri: 1, sat: 1 },
    })

    // Defaults to Next week
    await waitFor(() => expect(api.fetchWeek).toHaveBeenCalledWith(NEXT_WEEK, 'dev:lauren@freshnestco.ca', expect.any(AbortSignal)))

    const mondayCard = await screen.findByTestId('capacity-day-2026-12-14')
    expect(within(mondayCard).getAllByText(/Harper Home/i).length).toBeGreaterThan(0)
    expect(within(mondayCard).getAllByText(/Draft Client/i).length).toBeGreaterThan(0)
    expect(within(mondayCard).getAllByText(/Unpublished/i).length).toBeGreaterThan(0)
    expect(within(mondayCard).getAllByText(/Unassigned/i).length).toBeGreaterThan(0)
    expect(within(mondayCard).getByText(/Carla Backup/i)).toBeInTheDocument()
    // Sunday hidden when no Sunday shifts
    expect(screen.queryByTestId('capacity-sunday-notice')).not.toBeInTheDocument()

    // At 2h default, middle gap exact 10:15 AM slot is NOT open
    expect(within(mondayCard).queryAllByText(/^Start 10:15 AM$/)).toHaveLength(0)

    // P3-E54: 1h duration pill is available alongside 1.5h–4h
    expect(screen.getByRole('button', { name: '1h' })).toBeInTheDocument()

    // Switching duration filter to 1.5h opens the exact 10:15 AM start window between 10:00 and 12:00!
    fireEvent.click(screen.getByRole('button', { name: '1.5h' }))
    expect(within(mondayCard).getAllByText(/^Start 10:15 AM$/).length).toBeGreaterThan(0)

    // Toggling Published only removes the DRAFT shift and frees an Open team
    fireEvent.click(screen.getByRole('button', { name: 'Published only' }))
    expect(within(mondayCard).queryByText(/Draft Client/i)).not.toBeInTheDocument()
    expect(within(mondayCard).getAllByText(/Open team 3/i).length).toBeGreaterThan(0)

    // Temporary per-day + override increases Monday target teams from 3 -> 4 and enables Reset
    fireEvent.click(within(mondayCard).getByRole('button', { name: /Increase teams for 2026-12-14/i }))
    expect(within(mondayCard).getByText('4 teams')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reset 1 day override/i })).toBeInTheDocument()

    // Reset restores 3 teams
    fireEvent.click(screen.getByRole('button', { name: /Reset 1 day override/i }))
    expect(within(mondayCard).getByText('3 teams')).toBeInTheDocument()

    // Copy open slots writes clean summary to clipboard
    fireEvent.click(screen.getByRole('button', { name: /Copy open slots/i }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain('Availability (1.5h clean)')
  })

  it('allows Manager (P16 Ryan) to save shared Mon–Sat capacity defaults and supports French UI + Sunday shifts', async () => {
    const sun = '2026-12-20'
    vi.mocked(api.fetchWeek).mockResolvedValue({
      weekStart: NEXT_WEEK,
      from: iso(NEXT_WEEK, '00:00'),
      to: iso('2026-12-21', '00:00'),
      shifts: [
        makeShift('sun1', sun, '11:00', '13:00', {
          group: { name: 'AirBnB' },
          client: { id: 'c-sun', name: 'Gallagher Airbnb', clientNumber: null, phoneNumber: null, email: null },
        }),
      ],
    })
    vi.mocked(api.saveCapacitySettings).mockResolvedValue({
      grace: { minutes: 15, updatedAt: null, updatedBy: null },
      autoApprove: {
        mode: 'off',
        scheduleToleranceMinutes: 15,
        teamSpreadMinutes: 5,
        coolOffMinutes: 60,
        liveEnabledAt: null,
        updatedAt: null,
        updatedBy: null,
      },
      autoApproveLastRun: null,
      capacity: {
        teamsByDay: { mon: 4, tue: 3, wed: 3, thu: 3, fri: 3, sat: 2 },
        windowStartMinutes: 480,
        windowEndMinutes: 900,
        bufferMinutes: 15,
        updatedAt: Date.now(),
        updatedBy: 'ryan@freshnestco.ca',
      },
    })

    renderCapacity(DEFAULT_CAPACITY_SETTINGS, 'manager')

    // Sunday shift surfaces conditional Sunday card
    const sundayCard = await screen.findByTestId('capacity-sunday-notice')
    expect(within(sundayCard).getByText(/Gallagher Airbnb/i)).toBeInTheDocument()

    // Open settings panel, update Monday -> 4 and Saturday -> 2, and save
    fireEvent.click(screen.getByRole('button', { name: /Capacity settings/i }))
    const panel = screen.getByTestId('capacity-settings-panel')
    fireEvent.change(within(panel).getByLabelText('Monday'), { target: { value: '4' } })
    fireEvent.change(within(panel).getByLabelText('Saturday'), { target: { value: '2' } })
    fireEvent.click(within(panel).getByRole('button', { name: /Save defaults/i }))

    await waitFor(() =>
      expect(api.saveCapacitySettings).toHaveBeenCalledWith(
        {
          teamsByDay: { mon: 4, tue: 3, wed: 3, thu: 3, fri: 3, sat: 2 },
          windowStartMinutes: 480,
          windowEndMinutes: 900,
          bufferMinutes: 15,
        },
        'dev:lauren@freshnestco.ca',
      ),
    )
    expect(await screen.findByText(/Capacity defaults saved/i)).toBeInTheDocument()

    // Switch to French and verify bilingual headings & clipboard output
    await i18n.changeLanguage('fr')
    expect(await screen.findByRole('heading', { name: /Capacité de la semaine à venir/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Copier les plages libres/i }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls.at(-1)?.[0]).toContain('Disponibilités (2 h)')
  })
})
