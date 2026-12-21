import { describe, expect, it } from 'vitest'
import { isQuietHoursToronto, resolveNotificationChannels } from './notifications'

describe('notifications domain (P3-E59)', () => {
  it('detects 21:00–06:59 America/Toronto quiet hours accurately', () => {
    // 2026-12-21T15:00:00Z = 10:00 AM EST -> daytime
    expect(isQuietHoursToronto(new Date('2026-12-21T15:00:00Z'))).toBe(false)
    // 2026-12-22T02:30:00Z = 9:30 PM EST -> quiet hours
    expect(isQuietHoursToronto(new Date('2026-12-22T02:30:00Z'))).toBe(true)
    // 2026-12-21T11:30:00Z = 6:30 AM EST -> quiet hours
    expect(isQuietHoursToronto(new Date('2026-12-21T11:30:00Z'))).toBe(true)
    // 2026-12-21T12:00:00Z = 7:00 AM EST -> daytime
    expect(isQuietHoursToronto(new Date('2026-12-21T12:00:00Z'))).toBe(false)
  })

  it('respects quiet hours for non-urgent SMS, allows urgent bypass, and enforces SMS consent', () => {
    // Non-urgent during quiet hours -> defers SMS, falls back to email + in-app
    expect(
      resolveNotificationChannels({
        smsConsent: true,
        phone: '613-555-0101',
        email: 'sylvie@freshnestco.ca',
        urgent: false,
        isQuietHours: true,
      }),
    ).toEqual({
      sendSms: false,
      smsSkipReason: 'deferred_quiet_hours',
      sendEmail: true,
      sendInApp: true,
    })

    // Urgent during quiet hours -> SMS fires
    expect(
      resolveNotificationChannels({
        smsConsent: true,
        phone: '613-555-0101',
        email: 'sylvie@freshnestco.ca',
        urgent: true,
        isQuietHours: true,
      }),
    ).toEqual({
      sendSms: true,
      smsSkipReason: null,
      sendEmail: true,
      sendInApp: true,
    })

    // No SMS consent -> skips SMS even in daytime
    expect(
      resolveNotificationChannels({
        smsConsent: false,
        phone: '613-555-0101',
        email: 'sylvie@freshnestco.ca',
        urgent: false,
        isQuietHours: false,
      }),
    ).toEqual({
      sendSms: false,
      smsSkipReason: 'skipped_no_consent',
      sendEmail: true,
      sendInApp: true,
    })
  })
})
