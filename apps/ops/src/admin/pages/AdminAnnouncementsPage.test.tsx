// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import AdminAnnouncementsPage from './AdminAnnouncementsPage'

const mocks = vi.hoisted(() => ({
  fetchAnnouncements: vi.fn(),
  fetchAnnouncementAcks: vi.fn(),
  fetchActiveStaffForAnnouncements: vi.fn(),
  createAnnouncement: vi.fn(),
  updateAnnouncement: vi.fn(),
  archiveAnnouncement: vi.fn(),
}))

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuthContext: () => ({
    isAuthorized: true,
    isOwner: true,
    role: 'owner',
    email: 'lauren@freshnestco.ca',
  }),
}))

vi.mock('../lib/announcements', () => ({
  fetchAnnouncements: mocks.fetchAnnouncements,
  fetchAnnouncementAcks: mocks.fetchAnnouncementAcks,
  fetchActiveStaffForAnnouncements: mocks.fetchActiveStaffForAnnouncements,
  createAnnouncement: mocks.createAnnouncement,
  updateAnnouncement: mocks.updateAnnouncement,
  archiveAnnouncement: mocks.archiveAnnouncement,
  todayTorontoYmd: () => '2026-12-21',
}))

describe('AdminAnnouncementsPage (P12 Lauren & P16 Ryan)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    vi.clearAllMocks()
    mocks.fetchAnnouncements.mockResolvedValue([
      {
        id: 'ann-1',
        titleEn: 'Winter boots policy',
        bodyEn: 'Please bring indoor shoes for all visits.',
        titleFr: 'Politique de bottes d’hiver',
        bodyFr: 'Apportez des chaussures d’intérieur pour chaque visite.',
        priority: 'important',
        audience: 'cleaners',
        expiresAt: '2026-12-31',
        archivedAtMs: null,
        archivedBy: null,
        createdAtMs: Date.parse('2026-12-21T13:00:00Z'),
        createdBy: 'lauren@freshnestco.ca',
        updatedAtMs: Date.parse('2026-12-21T13:00:00Z'),
      },
    ])
    mocks.fetchActiveStaffForAnnouncements.mockResolvedValue([
      { uid: 'u-brenda', name: 'Brenda Côté', role: 'lead' },
      { uid: 'u-mike', name: 'Mike Tremblay', role: 'cleaner' },
      { uid: 'u-alex', name: 'Alex Contractor', role: 'contractor' },
    ])
    mocks.fetchAnnouncementAcks.mockResolvedValue([
      { uid: 'u-brenda', staffName: 'Brenda Côté', acknowledgedAtMs: Date.parse('2026-12-21T13:15:00Z') },
    ])
    mocks.createAnnouncement.mockResolvedValue({ id: 'ann-2' })
    mocks.archiveAnnouncement.mockResolvedValue({ id: 'ann-1', archived: true })
  })

  afterEach(() => {
    cleanup()
  })

  it('shows Read by X of Y matching audience and expands acknowledged + unread lists', async () => {
    render(<AdminAnnouncementsPage />)

    expect(await screen.findByText('Winter boots policy')).toBeTruthy()
    // Audience is 'cleaners' -> excludes contractor Alex -> 1 of 2
    const readByBtn = screen.getByRole('button', { name: /read by 1 of 2/i })
    expect(readByBtn).toBeTruthy()

    fireEvent.click(readByBtn)
    expect(screen.getByText('Brenda Côté')).toBeTruthy()
    expect(screen.getByText('Mike Tremblay')).toBeTruthy()
    expect(screen.queryByText('Alex Contractor')).toBeNull()
  })

  it('creates a bilingual announcement via the composer dialog', async () => {
    render(<AdminAnnouncementsPage />)
    await screen.findByText('Winter boots policy')

    fireEvent.click(screen.getByRole('button', { name: /new announcement/i }))
    fireEvent.change(screen.getByLabelText(/title \(en\)/i), { target: { value: 'Holiday hours' } })
    fireEvent.change(screen.getByLabelText(/message \(en\)/i), { target: { value: 'Closed Dec 25.' } })
    fireEvent.change(screen.getByLabelText(/title \(fr\)/i), { target: { value: 'Horaire des Fêtes' } })
    fireEvent.click(screen.getByRole('button', { name: /publish announcement/i }))

    await waitFor(() => {
      expect(mocks.createAnnouncement).toHaveBeenCalledWith({
        titleEn: 'Holiday hours',
        bodyEn: 'Closed Dec 25.',
        titleFr: 'Horaire des Fêtes',
        bodyFr: null,
        priority: 'normal',
        audience: 'all',
        expiresAt: null,
      })
    })
  })
})
