// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import i18n from '../i18n'
import MyWeekPage from './MyWeekPage'

describe('MyWeekPage (P11 Brenda FR & P15 Daniel offline)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('fr')
  })

  afterEach(() => {
    cleanup()
  })

  it('highlights Today at the top in French and shows shift cards', () => {
    render(
      <MemoryRouter>
        <MyWeekPage
          weekData={{
            weekStartYmd: '2026-12-21',
            weekEndYmd: '2026-12-27',
            todayYmd: '2026-12-22',
            tomorrowYmd: '2026-12-23',
            linkedToCamelo: true,
            cameloError: null,
            shifts: [],
          }}
          shifts={[
            {
              visitKey: 'camelo:s-mon',
              source: 'camelo',
              dateYmd: '2026-12-21',
              startAtMs: Date.parse('2026-12-21T14:00:00Z'),
              endAtMs: Date.parse('2026-12-21T16:00:00Z'),
              clientName: 'Client Mon',
              siteName: 'Maison Lundi',
              address: '10 Main St',
              siteId: 'site-1',
              siteLat: null,
              siteLng: null,
              generalNotes: null,
              accessNotes: null,
              accessWindowOpen: false,
              teammates: [],
              events: [],
              photoCount: 0,
            },
            {
              visitKey: 'camelo:s-tue',
              source: 'camelo',
              dateYmd: '2026-12-22',
              startAtMs: Date.parse('2026-12-22T14:00:00Z'),
              endAtMs: Date.parse('2026-12-22T16:00:00Z'),
              clientName: 'Diane Lafleur',
              siteName: 'Maison Mardi',
              address: '123 Pitt St, Cornwall ON',
              siteId: 'site-2',
              siteLat: 45.0213,
              siteLng: -74.7303,
              generalNotes: null,
              accessNotes: null,
              accessWindowOpen: true,
              teammates: ['Sylvie Pilon'],
              events: [],
              photoCount: 2,
            },
          ]}
          loading={false}
          fromCache={true}
          error={null}
          onPrevWeek={vi.fn()}
          onThisWeek={vi.fn()}
          onNextWeek={vi.fn()}
          onReload={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Ma semaine')).toBeTruthy()
    expect(screen.getByText('Aujourd’hui')).toBeTruthy()
    expect(screen.getByText('Maison Mardi')).toBeTruthy()
    expect(screen.getByText('Maison Lundi')).toBeTruthy()
    expect(screen.getByText(/hors ligne/i)).toBeTruthy()
  })

  it('shows calm info card when staff profile is not yet linked to Camelo', () => {
    render(
      <MemoryRouter>
        <MyWeekPage
          weekData={{
            weekStartYmd: '2026-12-21',
            weekEndYmd: '2026-12-27',
            todayYmd: '2026-12-21',
            tomorrowYmd: '2026-12-22',
            linkedToCamelo: false,
            cameloError: null,
            shifts: [],
          }}
          shifts={[]}
          loading={false}
          fromCache={false}
          error={null}
          onPrevWeek={vi.fn()}
          onThisWeek={vi.fn()}
          onNextWeek={vi.fn()}
          onReload={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText(/votre horaire n’est pas encore lié/i)).toBeTruthy()
  })

  it('switches to Quarts ouverts (Open Shifts) in French and claims an eligible shift', async () => {
    const onClaim = vi.fn().mockResolvedValue(undefined)
    render(
      <MemoryRouter>
        <MyWeekPage
          weekData={{
            weekStartYmd: '2026-12-21',
            weekEndYmd: '2026-12-27',
            todayYmd: '2026-12-22',
            tomorrowYmd: '2026-12-23',
            linkedToCamelo: true,
            cameloError: null,
            shifts: [],
          }}
          shifts={[]}
          loading={false}
          fromCache={false}
          error={null}
          onPrevWeek={vi.fn()}
          onThisWeek={vi.fn()}
          onNextWeek={vi.fn()}
          onReload={vi.fn()}
          openShifts={[
            {
              visitId: 'v-open-1',
              dateYmd: '2026-12-23',
              startTime: '09:00',
              endTime: '11:00',
              durationMinutes: 120,
              siteName: 'Chalet Snye',
              area: 'Snye, QC',
              generalNotes: 'Produits éco',
              isHandoff: true,
            },
          ]}
          onClaimOpenShift={onClaim}
        />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('tab', { name: /quarts ouverts/i }))
    expect(screen.getByText('Chalet Snye')).toBeTruthy()
    expect(screen.getByText('Snye, QC')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /prendre ce quart/i }))
    await waitFor(() => expect(onClaim).toHaveBeenCalledWith('v-open-1'))
  })
})
