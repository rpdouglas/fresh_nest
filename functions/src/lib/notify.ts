/**
 * P3-E59 (Wave B1b-2, W3-8): Unified Server Notification Router (`notify()`).
 *
 * - Primary SMS via Twilio, fallback/companion Email via Resend, and in-app `notifications` doc.
 * - Enforces 21:00–07:00 America/Toronto quiet hours for non-urgent SMS (urgent bypasses).
 * - Enforces CASL / SMS opt-in consent (`smsConsent`).
 * - Logs every delivery attempt to server-only `notificationDeliveries/{id}` so `/today` can
 *   surface any failed deliveries from the last 24 hours.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { Resend } from 'resend'
import twilio from 'twilio'
import { normalizePhone } from '../sendSms'
import {
  isQuietHoursToronto,
  resolveNotificationChannels,
  type NotificationChannel,
  type NotificationDeliveryStatus,
} from '../shared/notifications'

export interface NotifyRequest {
  recipientUid?: string | null
  recipientEmail?: string | null
  recipientPhone?: string | null
  smsConsent: boolean
  language: 'en' | 'fr'
  templateKey: string
  urgent?: boolean
  title: string
  body: string
  smsBody?: string
}

export interface NotifyDeps {
  db: Firestore
  now?: Date
  twilio?: { accountSid: string; authToken: string; fromNumber: string }
  resend?: { apiKey: string; fromEmail: string; replyTo?: string }
  sendSmsImpl?: (to: string, body: string) => Promise<void>
  sendEmailImpl?: (to: string, subject: string, text: string) => Promise<void>
}

export interface NotifyOutcome {
  smsStatus: NotificationDeliveryStatus | 'not_applicable'
  emailStatus: NotificationDeliveryStatus | 'not_applicable'
  inAppStatus: NotificationDeliveryStatus | 'not_applicable'
}

async function logDelivery(
  db: Firestore,
  entry: {
    recipientUid: string | null
    recipientEmail: string | null
    recipientPhone: string | null
    channel: NotificationChannel
    templateKey: string
    language: 'en' | 'fr'
    urgent: boolean
    status: NotificationDeliveryStatus
    error: string | null
  },
): Promise<void> {
  try {
    await db.collection('notificationDeliveries').add({
      ...entry,
      createdAt: FieldValue.serverTimestamp(),
    })
  } catch (err) {
    console.error('[notify] Failed to write notificationDeliveries log:', err)
  }
}

export async function notify(req: NotifyRequest, deps: NotifyDeps): Promise<NotifyOutcome> {
  const now = deps.now ?? new Date()
  const urgent = req.urgent === true
  const quiet = isQuietHoursToronto(now)
  const plan = resolveNotificationChannels({
    smsConsent: req.smsConsent,
    phone: req.recipientPhone,
    email: req.recipientEmail,
    urgent,
    isQuietHours: quiet,
  })

  const uid = req.recipientUid ?? null
  const email = req.recipientEmail?.trim().toLowerCase() || null
  const phone = req.recipientPhone ? normalizePhone(req.recipientPhone) : null

  let smsStatus: NotifyOutcome['smsStatus'] = 'not_applicable'
  let emailStatus: NotifyOutcome['emailStatus'] = 'not_applicable'
  let inAppStatus: NotifyOutcome['inAppStatus'] = 'not_applicable'

  // 1. SMS channel
  if (plan.sendSms && phone) {
    const smsText = req.smsBody ?? `${req.title}: ${req.body}`
    try {
      if (deps.sendSmsImpl) {
        await deps.sendSmsImpl(phone, smsText)
        smsStatus = 'sent'
      } else if (deps.twilio?.accountSid && deps.twilio.authToken && deps.twilio.fromNumber) {
        const client = twilio(deps.twilio.accountSid, deps.twilio.authToken)
        await client.messages.create({ body: smsText, from: deps.twilio.fromNumber, to: phone })
        smsStatus = 'sent'
      } else {
        smsStatus = 'skipped_no_consent'
      }
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'sms',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: smsStatus,
        error: null,
      })
    } catch (err) {
      smsStatus = 'failed'
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'sms',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: 'failed',
        error: err instanceof Error ? err.message : 'SMS send failed',
      })
    }
  } else if (plan.smsSkipReason && req.recipientPhone) {
    smsStatus = plan.smsSkipReason
    await logDelivery(deps.db, {
      recipientUid: uid,
      recipientEmail: email,
      recipientPhone: phone,
      channel: 'sms',
      templateKey: req.templateKey,
      language: req.language,
      urgent,
      status: plan.smsSkipReason,
      error: null,
    })
  }

  // 2. Email channel
  if (plan.sendEmail && email) {
    try {
      if (deps.sendEmailImpl) {
        await deps.sendEmailImpl(email, req.title, req.body)
        emailStatus = 'sent'
      } else if (deps.resend?.apiKey && deps.resend.fromEmail) {
        const resend = new Resend(deps.resend.apiKey)
        const res = await resend.emails.send({
          from: deps.resend.fromEmail,
          to: [email],
          ...(deps.resend.replyTo ? { replyTo: deps.resend.replyTo } : {}),
          subject: req.title,
          text: req.body,
        })
        if (res.error) throw new Error(res.error.message || 'Resend error')
        emailStatus = 'sent'
      } else {
        emailStatus = 'skipped_no_consent'
      }
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'email',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: emailStatus,
        error: null,
      })
    } catch (err) {
      emailStatus = 'failed'
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'email',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: 'failed',
        error: err instanceof Error ? err.message : 'Email send failed',
      })
    }
  }

  // 3. In-app notification
  if (plan.sendInApp && uid) {
    try {
      await deps.db.collection('notifications').add({
        recipientUid: uid,
        type: req.templateKey,
        title: req.title,
        body: req.body,
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      })
      inAppStatus = 'sent'
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'in_app',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: 'sent',
        error: null,
      })
    } catch (err) {
      inAppStatus = 'failed'
      await logDelivery(deps.db, {
        recipientUid: uid,
        recipientEmail: email,
        recipientPhone: phone,
        channel: 'in_app',
        templateKey: req.templateKey,
        language: req.language,
        urgent,
        status: 'failed',
        error: err instanceof Error ? err.message : 'In-app notification failed',
      })
    }
  }

  return { smsStatus, emailStatus, inAppStatus }
}
