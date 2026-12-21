// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import i18n from '../i18n'
import JobDetailPage from './JobDetailPage'

const mocks = vi.hoisted(() => ({
  submitTimeEvent: vi.fn(),
  fetchVisitPhotosForVisit: vi.fn(),
  uploadVisitPhoto: vi.fn(),
}))

vi.mock('./StaffProfileContext', () => ({
  useStaffProfile: () => ({
    staffProfile: {
      id: 'u-brenda',
      firstName: 'Brenda',
      lastName: 'Côté',
      email: 'brenda@freshnestco.ca',
      role: 'lead',
    },
    isDevMock: false,
  }),
}))

vi.mock('../lib/firebase', () => ({
  isFirebaseConfigured: true,
}))

vi.mock('./cleanerApi', () => ({
  submitTimeEvent: mocks.submitTimeEvent,
  fetchVisitPhotosForVisit: mocks.fetchVisitPhotosForVisit,
  uploadVisitPhoto: mocks.uploadVisitPhoto,
}))

describe('JobDetailPage (P11 Brenda — access codes & flag-only geofence)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('fr')
    vi.clearAllMocks()
    mocks.fetchVisitPhotosForVisit.mockResolvedValue([])
    mocks.submitTimeEvent.mockResolvedValue({
      id: 'u-brenda_ev1',
      visitKey: 'camelo:shift-1',
      eventType: 'arrive',
      clientEventId: 'ev1',
      idempotent: false,
      geofenceDistanceM: 1100,
      geofenceFlagged: true,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('masks today access codes until tapped and records flag-only >250m punch without blocking', async () => {
    const onDataChanged = vi.fn().mockResolvedValue(undefined)
    render(
      <MemoryRouter initialEntries={['/me/jobs/camelo%3Ashift-1']}>
        <Routes>
          <Route
            path="/me/jobs/:id"
            element={
              <JobDetailPage
                shifts={[
                  {
                    visitKey: 'camelo:shift-1',
                    source: 'camelo',
                    dateYmd: '2026-12-21',
                    startAtMs: Date.parse('2026-12-21T14:00:00Z'),
                    endAtMs: Date.parse('2026-12-21T16:00:00Z'),
                    clientName: 'Diane Lafleur',
                    siteName: 'Maison Lafleur',
                    address: '123 Pitt St, Cornwall ON',
                    siteId: 'site-1',
                    siteLat: 45.0213,
                    siteLng: -74.7303,
                    generalNotes: 'Eco products only',
                    accessNotes: {
                      doorCode: '4829#',
                      alarmCode: null,
                      lockboxNote: 'Side porch',
                      keyLocation: null,
                    },
                    accessWindowOpen: true,
                    teammates: ['Sylvie Pilon'],
                    events: [],
                    photoCount: 0,
                  },
                ]}
                pendingPhotos={[]}
                onDataChanged={onDataChanged}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    // Access code is masked initially
    expect(screen.queryByText('4829#')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /afficher les codes d’accès/i }))
    expect(screen.getByText('4829#')).toBeTruthy()

    // Tap Clock In (jsdom has no geolocation -> flag-only reason prompt appears, never blocks)
    fireEvent.click(screen.getByRole('button', { name: /pointer l’arrivée/i }))
    expect(await screen.findByText(/votre pointage n’est jamais bloqué/i)).toBeTruthy()

    // Confirm Clock In -> submits punch with reason
    fireEvent.click(screen.getByRole('button', { name: /confirmer l’arrivée/i }))
    await waitFor(() => expect(mocks.submitTimeEvent).toHaveBeenCalledTimes(1))
    expect(onDataChanged).toHaveBeenCalledTimes(1)
  })
})
