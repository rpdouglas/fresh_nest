import { describe, expect, it } from 'vitest'
import {
  isAnnouncementActive,
  matchesAnnouncementAudience,
  resolveAnnouncementCopy,
} from './announcements'

describe('P3-E57 announcements domain', () => {
  it('resolves FR copy when provided and falls back cleanly to EN when omitted', () => {
    const bilingual = {
      titleEn: 'Winter boots reminder',
      bodyEn: 'Please bring indoor shoes.',
      titleFr: 'Rappel bottes d’hiver',
      bodyFr: 'Veuillez apporter des chaussures d’intérieur.',
    }
    expect(resolveAnnouncementCopy(bilingual, 'fr-CA')).toEqual({
      title: 'Rappel bottes d’hiver',
      body: 'Veuillez apporter des chaussures d’intérieur.',
    })
    expect(resolveAnnouncementCopy(bilingual, 'en')).toEqual({
      title: 'Winter boots reminder',
      body: 'Please bring indoor shoes.',
    })

    const enOnly = { titleEn: 'Snow day', bodyEn: 'Delayed 1 hour.', titleFr: null, bodyFr: '' }
    expect(resolveAnnouncementCopy(enOnly, 'fr')).toEqual({
      title: 'Snow day',
      body: 'Delayed 1 hour.',
    })
  })

  it('matches audience filters accurately for cleaners, leads, supervisors, and contractors', () => {
    expect(matchesAnnouncementAudience('all', 'cleaner')).toBe(true)
    expect(matchesAnnouncementAudience('all', 'contractor')).toBe(true)
    expect(matchesAnnouncementAudience('cleaners', 'cleaner')).toBe(true)
    expect(matchesAnnouncementAudience('cleaners', 'lead')).toBe(true)
    expect(matchesAnnouncementAudience('cleaners', 'supervisor')).toBe(true)
    expect(matchesAnnouncementAudience('cleaners', 'contractor')).toBe(false)
    expect(matchesAnnouncementAudience('contractors', 'contractor')).toBe(true)
    expect(matchesAnnouncementAudience('contractors', 'cleaner')).toBe(false)
  })

  it('checks active status against archivedAt and Toronto YYYY-MM-DD expiresAt', () => {
    expect(isAnnouncementActive({ archivedAt: null, expiresAt: null }, '2026-12-21')).toBe(true)
    expect(isAnnouncementActive({ archivedAt: null, expiresAt: '2026-12-21' }, '2026-12-21')).toBe(true)
    expect(isAnnouncementActive({ archivedAt: null, expiresAt: '2026-12-20' }, '2026-12-21')).toBe(false)
    expect(isAnnouncementActive({ archivedAt: new Date(), expiresAt: null }, '2026-12-21')).toBe(false)
  })
})
