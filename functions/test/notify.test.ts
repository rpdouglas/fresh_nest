import { describe, expect, it, vi } from 'vitest'
import { notify } from '../src/lib/notify'

function createMockDb() {
  const deliveries: Array<Record<string, unknown>> = []
  const notifications: Array<Record<string, unknown>> = []
  return {
    deliveries,
    notifications,
    collection: (name: string) => ({
      add: async (data: Record<string, unknown>) => {
        if (name === 'notificationDeliveries') deliveries.push(data)
        if (name === 'notifications') notifications.push(data)
        return { id: `${name}-${deliveries.length + notifications.length}` }
      },
    }),
  }
}

describe('unified notify() router (P3-E59)', () => {
  it('defers non-urgent SMS during 21:00–07:00 Toronto quiet hours, falls back to email + in-app, and logs deliveries', async () => {
    const db = createMockDb()
    const sendSmsImpl = vi.fn().mockResolvedValue(undefined)
    const sendEmailImpl = vi.fn().mockResolvedValue(undefined)

    // 2026-12-22T02:30:00Z = 9:30 PM EST (quiet hours)
    const outcome = await notify(
      {
        recipientUid: 'u-sylvie',
        recipientEmail: 'sylvie@freshnestco.ca',
        recipientPhone: '613-555-0102',
        smsConsent: true,
        language: 'fr',
        templateKey: 'time_off_approved',
        urgent: false,
        title: 'Congé approuvé',
        body: 'Votre demande de congé a été approuvée.',
      },
      { db: db as never, now: new Date('2026-12-22T02:30:00Z'), sendSmsImpl, sendEmailImpl },
    )

    expect(outcome).toEqual({
      smsStatus: 'deferred_quiet_hours',
      emailStatus: 'sent',
      inAppStatus: 'sent',
    })
    expect(sendSmsImpl).not.toHaveBeenCalled()
    expect(sendEmailImpl).toHaveBeenCalledTimes(1)
    expect(db.notifications).toHaveLength(1)
    expect(db.deliveries).toHaveLength(3)
  })

  it('sends urgent SMS during quiet hours and logs failed SMS errors cleanly', async () => {
    const db = createMockDb()
    const sendSmsImpl = vi.fn().mockRejectedValue(new Error('Twilio 503'))
    const sendEmailImpl = vi.fn().mockResolvedValue(undefined)

    const outcome = await notify(
      {
        recipientUid: 'u-brenda',
        recipientEmail: 'brenda@freshnestco.ca',
        recipientPhone: '613-555-0101',
        smsConsent: true,
        language: 'fr',
        templateKey: 'shift_changed_today',
        urgent: true,
        title: 'Horaire modifié',
        body: 'Votre visite de 9 h est déplacée à 10 h.',
      },
      { db: db as never, now: new Date('2026-12-22T02:30:00Z'), sendSmsImpl, sendEmailImpl },
    )

    expect(outcome.smsStatus).toBe('failed')
    expect(outcome.emailStatus).toBe('sent')
    expect(outcome.inAppStatus).toBe('sent')
    const failedLog = db.deliveries.find((d) => d.channel === 'sms')
    expect(failedLog?.status).toBe('failed')
    expect(failedLog?.error).toBe('Twilio 503')
  })
})
