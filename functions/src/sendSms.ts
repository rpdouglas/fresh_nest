import twilio from 'twilio'
import { isQuoteRequest, type BookingData } from './emailTemplates'
import { confirmationSms, reminderSms, onMyWaySms, ownerAlertSms, leadAssignedSms } from './smsTemplates'

export interface SmsConfig {
  accountSid: string
  authToken: string
  fromNumber: string
}

export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return null
}

export async function sendSmsConfirmation(booking: BookingData, config: SmsConfig): Promise<void> {
  const to = normalizePhone(booking.phone)
  if (!to) {
    console.warn(`[sendSmsConfirmation] Invalid phone "${booking.phone}" — skipping`)
    return
  }
  const lang: 'en' | 'fr' = booking.language === 'fr' ? 'fr' : 'en'
  const body = confirmationSms(booking.firstName, booking.serviceType, booking.preferredDate, lang, isQuoteRequest(booking))
  const client = twilio(config.accountSid, config.authToken)
  await client.messages.create({ body, from: config.fromNumber, to })
}

export async function sendOwnerAlertSms(
  booking: BookingData,
  docId: string,
  renewal: boolean,
  ownerPhone: string,
  config: SmsConfig,
): Promise<void> {
  const client = twilio(config.accountSid, config.authToken)
  await client.messages.create({ body: ownerAlertSms(booking, docId, renewal), from: config.fromNumber, to: ownerPhone })
}

export async function sendSmsReminder(
  phone: string,
  language: string,
  preferredDate: string,
  config: SmsConfig,
): Promise<void> {
  const to = normalizePhone(phone)
  if (!to) {
    console.warn(`[sendSmsReminder] Invalid phone "${phone}" — skipping`)
    return
  }
  const lang: 'en' | 'fr' = language === 'fr' ? 'fr' : 'en'
  const body = reminderSms(preferredDate, lang)
  const client = twilio(config.accountSid, config.authToken)
  await client.messages.create({ body, from: config.fromNumber, to })
}

export async function sendOnMyWaySms(
  phone: string,
  language: string,
  cleanerName: string,
  config: SmsConfig,
): Promise<void> {
  const to = normalizePhone(phone)
  if (!to) {
    console.warn(`[sendOnMyWaySms] Invalid phone "${phone}" — skipping`)
    return
  }
  const lang: 'en' | 'fr' = language === 'fr' ? 'fr' : 'en'
  const body = onMyWaySms(cleanerName, lang)
  const client = twilio(config.accountSid, config.authToken)
  await client.messages.create({ body, from: config.fromNumber, to })
}

export async function sendLeadAssignedSms(
  phone: string,
  params: {
    clientName: string
    clientPhone: string
    serviceType: string
    preferredDate: string
    bookingId: string
    needsSiteVisit: boolean
    isNewLead: boolean
    leadUrl?: string
  },
  lang: 'en' | 'fr',
  config: SmsConfig,
): Promise<void> {
  const to = normalizePhone(phone)
  if (!to) {
    console.warn(`[sendLeadAssignedSms] Invalid phone "${phone}" — skipping`)
    return
  }
  const body = leadAssignedSms(params, lang)
  const client = twilio(config.accountSid, config.authToken)
  await client.messages.create({ body, from: config.fromNumber, to })
}

