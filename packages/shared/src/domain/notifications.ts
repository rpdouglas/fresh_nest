/**
 * P3-E59 (Wave B1b-2, W3-8): Pure Unified Notification Policy Helpers.
 *
 * - Quiet hours: 21:00–07:00 America/Toronto for non-urgent SMS.
 * - Urgent same-day shift changes bypass quiet hours.
 * - Non-urgent SMS during quiet hours (or without SMS consent) falls back to email + in-app.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/notifications.ts`.
 */

export type NotificationChannel = 'sms' | 'email' | 'in_app'

export type NotificationDeliveryStatus =
  | 'sent'
  | 'deferred_quiet_hours'
  | 'skipped_no_consent'
  | 'failed'

export interface NotificationChannelInput {
  smsConsent: boolean
  phone: string | null | undefined
  email: string | null | undefined
  urgent: boolean
  isQuietHours: boolean
}

export interface ResolvedNotificationPlan {
  sendSms: boolean
  smsSkipReason: 'deferred_quiet_hours' | 'skipped_no_consent' | null
  sendEmail: boolean
  sendInApp: boolean
}

/**
 * Returns the local hour (0..23) in `America/Toronto` for `now`.
 */
export function torontoHour(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '12')
  return Number.isFinite(h) ? h % 24 : 12
}

/**
 * True during Fresh Nest quiet hours: 21:00–06:59 America/Toronto.
 */
export function isQuietHoursToronto(now: Date = new Date()): boolean {
  const h = torontoHour(now)
  return h >= 21 || h < 7
}

/**
 * Resolves which delivery channels should fire for a notification.
 */
export function resolveNotificationChannels(
  input: NotificationChannelInput,
): ResolvedNotificationPlan {
  const hasPhone = typeof input.phone === 'string' && input.phone.trim().length >= 7
  const hasEmail = typeof input.email === 'string' && input.email.includes('@')

  if (!input.smsConsent || !hasPhone) {
    return {
      sendSms: false,
      smsSkipReason: 'skipped_no_consent',
      sendEmail: hasEmail,
      sendInApp: true,
    }
  }

  if (input.isQuietHours && !input.urgent) {
    return {
      sendSms: false,
      smsSkipReason: 'deferred_quiet_hours',
      sendEmail: hasEmail,
      sendInApp: true,
    }
  }

  return {
    sendSms: true,
    smsSkipReason: null,
    sendEmail: hasEmail,
    sendInApp: true,
  }
}
