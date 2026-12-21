// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../../i18n'
import { AdminAuthProvider } from '../../context/AdminAuthContext'
import AdminClientsPage from '../../pages/AdminClientsPage'

const fetchNativeClients = vi.fn()
const fetchNativeSites = vi.fn()
const fetchSitePrivateAccess = vi.fn()
const upsertSiteAccessNote = vi.fn()
const importCameloMasterData = vi.fn()
const applyScheduleChange = vi.fn()

vi.mock('../../lib/masterRecords', () => ({
  fetchNativeClients: (...args: unknown[]) => fetchNativeClients(...args),
  fetchNativeSites: (...args: unknown[]) => fetchNativeSites(...args),
  fetchSitePrivateAccess: (...args: unknown[]) => fetchSitePrivateAccess(...args),
  upsertSiteAccessNote: (...args: unknown[]) => upsertSiteAccessNote(...args),
  importCameloMasterData: (...args: unknown[]) => importCameloMasterData(...args),
  applyScheduleChange: (...args: unknown[]) => applyScheduleChange(...args),
}))

const mockAuth = {
  user: null,
  loading: false,
  checkingAccess: false,
  isAuthorized: true,
  officeRole: 'owner' as const,
  isOwner: true,
  authError: null,
  handleSignIn: vi.fn(),
  handleSignOut: vi.fn(),
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchNativeClients.mockResolvedValue([
    {
      id: 'c1',
      name: 'Cedar Lodge',
      email: 'host@cedar.ca',
      phone: '613-555-0100',
      language: 'en',
      billingEmail: 'host@cedar.ca',
      payerName: null,
      cameloClientId: 'cam-c1',
      legacyClientKey: 'Cedar Lodge',
      billingRateHistory: [],
      active: true,
      rev: 1,
    },
  ])
  fetchNativeSites.mockResolvedValue([
    {
      id: 's1',
      clientId: 'c1',
      name: 'Cedar Lodge Main',
      address: '100 River Rd, Cornwall ON',
      geoLat: 45.02,
      geoLong: -74.73,
      geoSource: 'camelo',
      cameloSiteId: 'cam-s1',
      generalNotes: 'Park in driveway',
      active: true,
      rev: 1,
    },
  ])
  fetchSitePrivateAccess.mockResolvedValue({
    doorCode: '4829#',
    alarmCode: '9911',
    lockboxNote: 'Side porch',
    keyLocation: null,
  })
  upsertSiteAccessNote.mockResolvedValue({ siteId: 's1', updated: true })
  importCameloMasterData.mockResolvedValue({
    dryRun: true,
    summary: {
      clientsToCreate: 2,
      clientsToUpdate: 0,
      clientsUnchanged: 1,
      sitesToCreate: 2,
      sitesToUpdate: 0,
      sitesUnchanged: 1,
      staffToLink: 1,
      staffAlreadyLinked: 3,
      staffUnmatched: 0,
      conflicts: 0,
    },
    unmatchedUsers: [],
    conflicts: [],
    applied: { clientsCreated: 0, clientsUpdated: 0, sitesCreated: 0, sitesUpdated: 0, staffLinked: 0 },
  })
})

afterEach(() => {
  cleanup()
})

describe('P3-E56 PR 2 AdminClientsPage', () => {
  it('lists clients, masks entry/alarm codes by default, reveals them on click, and saves updates', async () => {
    render(
      <AdminAuthProvider value={mockAuth}>
        <AdminClientsPage />
      </AdminAuthProvider>,
    )

    expect(await screen.findByText('Cedar Lodge')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }))

    expect(await screen.findByText('Cedar Lodge Main')).toBeInTheDocument()
    expect(await screen.findByTestId('masked-door-code')).toHaveTextContent('••••••')
    expect(screen.queryByDisplayValue('4829#')).not.toBeInTheDocument()

    // Reveal codes
    fireEvent.click(screen.getByRole('button', { name: 'Show codes' }))
    const doorInput = await screen.findByLabelText('Door / keypad code')
    expect(doorInput).toHaveValue('4829#')

    fireEvent.change(doorInput, { target: { value: '5555#' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save access codes' }))

    await waitFor(() => {
      expect(upsertSiteAccessNote).toHaveBeenCalledWith(
        expect.objectContaining({ siteId: 's1', doorCode: '5555#', alarmCode: '9911' }),
      )
    })
  })

  it('runs Camelo dry-run preview and confirms live import', async () => {
    render(
      <AdminAuthProvider value={mockAuth}>
        <AdminClientsPage />
      </AdminAuthProvider>,
    )

    expect(await screen.findByText('Cedar Lodge')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import from Camelo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview import (Dry run)' }))

    await waitFor(() => {
      expect(importCameloMasterData).toHaveBeenCalledWith(true)
    })
    expect(await screen.findByRole('button', { name: 'Confirm & import' })).toBeInTheDocument()

    importCameloMasterData.mockResolvedValueOnce({
      dryRun: false,
      summary: {
        clientsToCreate: 2,
        clientsToUpdate: 0,
        clientsUnchanged: 1,
        sitesToCreate: 2,
        sitesToUpdate: 0,
        sitesUnchanged: 1,
        staffToLink: 1,
        staffAlreadyLinked: 3,
        staffUnmatched: 0,
        conflicts: 0,
      },
      unmatchedUsers: [],
      conflicts: [],
      applied: { clientsCreated: 2, clientsUpdated: 0, sitesCreated: 2, sitesUpdated: 0, staffLinked: 1 },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & import' }))
    expect(await screen.findByTestId('camelo-import-done')).toHaveTextContent('2 clients created')
  })
})
