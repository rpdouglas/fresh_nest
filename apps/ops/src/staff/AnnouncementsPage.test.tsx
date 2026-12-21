// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import i18n from '../i18n'
import AnnouncementsPage from './AnnouncementsPage'
import { PwaHandoffCard } from './PwaHandoffCard'

const mocks = vi.hoisted(() => ({
  createPwaHandoffCode: vi.fn(),
}))

vi.mock('../lib/firebase', () => ({
  isFirebaseConfigured: true,
  createPwaHandoffCode: mocks.createPwaHandoffCode,
}))

describe('Cleaner AnnouncementsPage & PwaHandoffCard (P11 Brenda)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('fr')
    vi.clearAllMocks()
    mocks.createPwaHandoffCode.mockResolvedValue({ code: '482910', expiresAtMs: Date.now() + 300_000 })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders FR copy with EN fallback and triggers Compris acknowledgement', async () => {
    const onAck = vi.fn().mockResolvedValue(undefined)
    render(
      <AnnouncementsPage
        announcements={[
          {
            id: 'a1',
            titleEn: 'Bridge traffic',
            bodyEn: 'Leave 10 minutes early.',
            titleFr: 'Circulation sur le pont',
            bodyFr: 'Partez 10 minutes plus tôt.',
            priority: 'important',
            audience: 'all',
            expiresAt: null,
            createdAtMs: Date.parse('2026-12-21T12:00:00Z'),
          },
          {
            id: 'a2',
            titleEn: 'New eco spray',
            bodyEn: 'Now in supply room.',
            titleFr: null,
            bodyFr: null,
            priority: 'normal',
            audience: 'cleaners',
            expiresAt: null,
            createdAtMs: Date.parse('2026-12-20T12:00:00Z'),
          },
        ]}
        acknowledgedIds={new Set(['a2'])}
        loading={false}
        acknowledgingId={null}
        onAcknowledge={onAck}
      />,
    )

    // FR localized announcement
    expect(screen.getByText('Circulation sur le pont')).toBeTruthy()
    expect(screen.getByText('Partez 10 minutes plus tôt.')).toBeTruthy()

    // Fallback to EN when FR omitted + acknowledged badge
    expect(screen.getByText('New eco spray')).toBeTruthy()

    // Tap 48px "Compris" button on unacknowledged Important item
    const comprisBtn = screen.getByRole('button', { name: /compris/i })
    fireEvent.click(comprisBtn)
    await waitFor(() => expect(onAck).toHaveBeenCalledWith('a1'))
  })

  it('generates a 6-digit iOS PWA handoff code in PwaHandoffCard', async () => {
    render(<PwaHandoffCard isDevMock={false} />)
    fireEvent.click(screen.getByRole('button', { name: /générer un code à 6 chiffres/i }))

    expect(await screen.findByTestId('pwa-handoff-code')).toBeTruthy()
    expect(screen.getByTestId('pwa-handoff-code').textContent).toBe('482910')
  })
})
