/**
 * P3-E62: Scheduled Overrun Watcher & Deferred Client Delay SMS Dispatcher.
 *
 * Runs every 5 minutes during operating hours (08:00–20:00 America/Toronto):
 *  1. Dispatches deferred EN/FR client delay notifications for `shiftCascades` in
 *     `pending_undo` whose `undoExpiresAt <= now` (transactionally transitioning
 *     `pending_undo` -> `applied` so Undo and SMS dispatch are mutually exclusive).
 *  2. Detects unconfirmed overruns (active native visits clocked in past `endTime + 10 min`
 *     with no `depart` event and no cleaner ETA tap) -> prompts the cleaner and alerts
 *     Lauren/Ryan (`trigger: 'unconfirmed_overrun'`, `status: 'escalated'`) WITHOUT
 *     silently auto-shifting any downstream visits.
 */
import { FieldValue, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { serverStamp } from '../lib/audit'
import { notify, type NotifyDeps } from '../lib/notify'
import {
  RESEND_API_KEY,
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  TWILIO_PHONE_NUMBER,
  logError,
} from '../lib/shared'
import { normalizePolicySettings } from '../shared/policy'
import { timeToMinutes } from '../shared/scheduling'
import type { CascadeAffectedVisit } from '../shared/shiftCascade'
import { BUSINESS_TZ } from '../shared/time'
import { sendClientDelayNotifications } from '../callable/shiftCascade'

export const UNCONFIRMED_OVERRUN_GRACE_MINUTES = 10

function torontoParts(now: Date): { dateYmd: string; minutesOfDay: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]))
  const hh = Number(parts.hour) % 24
  const mm = Number(parts.minute)
  return {
    dateYmd: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: hh * 60 + mm,
  }
}

export async function runShiftOverrunSweep(
  db: Firestore,
  opts: { now?: Date; notifyDeps?: Omit<NotifyDeps, 'db'> } = {},
): Promise<{ dispatchedCascades: number; clientNotifiedCount: number; overrunAlerts: number }> {
  const now = opts.now ?? new Date()
  let dispatchedCascades = 0
  let clientNotifiedCount = 0
  let overrunAlerts = 0

  // 1. Dispatch deferred client delay notifications whose undo window expired
  const pendingSnap = await db
    .collection('shiftCascades')
    .where('status', '==', 'pending_undo')
    .get()

  for (const doc of pendingSnap.docs) {
    const d = doc.data() as Record<string, unknown>
    const exp = d.undoExpiresAt
    const expMs =
      exp instanceof Timestamp
        ? exp.toMillis()
        : exp instanceof Date
          ? exp.getTime()
          : typeof (exp as { toMillis?: () => number } | null)?.toMillis === 'function'
            ? (exp as { toMillis: () => number }).toMillis()
            : 0
    if (expMs > now.getTime()) continue

    const claimed = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(doc.ref)
      if (!fresh.exists || fresh.data()?.status !== 'pending_undo') return null
      tx.set(
        doc.ref,
        {
          status: 'applied',
          clientNotificationsSentAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      )
      const affected = fresh.data()?.affectedVisits
      return Array.isArray(affected) ? (affected as CascadeAffectedVisit[]) : []
    })

    if (claimed) {
      dispatchedCascades += 1
      clientNotifiedCount += await sendClientDelayNotifications(
        db,
        claimed,
        now,
        opts.notifyDeps,
      )
    }
  }

  // 2. Unconfirmed overrun watcher (never silently auto-shifts)
  const policySnap = await db.collection('settings').doc('policy').get()
  const policy = normalizePolicySettings(
    policySnap.exists ? (policySnap.data() as Record<string, unknown>) : undefined,
  )
  if (policy.autoShiftMode === 'off') {
    return { dispatchedCascades, clientNotifiedCount, overrunAlerts }
  }

  const { dateYmd, minutesOfDay } = torontoParts(now)
  const [visitsSnap, cascadesTodaySnap, openTimesheetsSnap] = await Promise.all([
    db
      .collection('visits')
      .where('dateYmd', '==', dateYmd)
      .where('status', '==', 'published')
      .get(),
    db.collection('shiftCascades').where('dateYmd', '==', dateYmd).get(),
    db.collection('timesheets').where('status', '==', 'open').get(),
  ])

  const cascadedSourceIds = new Set<string>(
    cascadesTodaySnap.docs
      .map((d) => d.data().sourceVisitId)
      .filter((id): id is string => typeof id === 'string'),
  )

  const openVisitKeys = new Set<string>(
    openTimesheetsSnap.docs
      .map((d) => d.data().visitKey)
      .filter((k): k is string => typeof k === 'string'),
  )

  for (const vDoc of visitsSnap.docs) {
    const v = vDoc.data() as Record<string, unknown>
    if (v.overrunAlertedAt || cascadedSourceIds.has(vDoc.id)) continue
    const endTime = typeof v.endTime === 'string' ? v.endTime : null
    if (!endTime) continue
    if (minutesOfDay < timeToMinutes(endTime) + UNCONFIRMED_OVERRUN_GRACE_MINUTES) continue

    const isOpen = openVisitKeys.has(`native:${vDoc.id}`) || openVisitKeys.has(vDoc.id)
    if (!isOpen) continue

    const siteName = typeof v.siteName === 'string' ? v.siteName : 'Visit'
    const assignedUids = Array.isArray(v.assignedUids) ? (v.assignedUids as string[]) : []
    const stamp = serverStamp('system:shiftOverruns', {
      source: 'system',
      reason: 'Unconfirmed overrun past scheduled end time',
    })

    await vDoc.ref.set({ overrunAlertedAt: FieldValue.serverTimestamp() }, { merge: true })
    await db.collection('shiftCascades').doc().set({
      dateYmd,
      sourceVisitId: vDoc.id,
      sourceSiteName: siteName,
      triggeredByUid: 'system',
      trigger: 'unconfirmed_overrun',
      status: 'escalated',
      projectedSourceEndTime: endTime,
      affectedVisits: [],
      blockedVisits: [],
      undoExpiresAt: null,
      clientNotificationsSentAt: null,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })

    // Prompt assigned cleaner(s) in EN/FR without silently shifting any downstream visits
    for (const uid of assignedUids) {
      const sSnap = await db.collection('staff').doc(uid).get()
      if (!sSnap.exists) continue
      const s = sSnap.data() as Record<string, unknown>
      const prefs = s.preferences as { language?: unknown } | undefined
      const language: 'en' | 'fr' = prefs?.language === 'fr' ? 'fr' : 'en'
      const title =
        language === 'fr' ? `Toujours sur place à ${siteName} ?` : `Still on site at ${siteName}?`
      const body =
        language === 'fr'
          ? `Votre visite à ${siteName} devait se terminer à ${endTime}. Ouvrez l'application pour indiquer votre retard (+15/+30/+45 min) ou pointer votre départ.`
          : `Your visit at ${siteName} was scheduled to finish at ${endTime}. Open the app to tap how late you're running (+15/+30/+45m) or clock out.`

      await notify(
        {
          recipientUid: uid,
          recipientEmail: typeof s.email === 'string' ? s.email : null,
          recipientPhone: typeof s.phone === 'string' ? s.phone : null,
          smsConsent: s.smsConsent === true,
          language,
          templateKey: 'unconfirmed_overrun_prompt',
          urgent: true,
          title,
          body,
        },
        { db, now, ...opts.notifyDeps },
      )
    }

    overrunAlerts += 1
  }

  return { dispatchedCascades, clientNotifiedCount, overrunAlerts }
}

export const onShiftOverrunSweep = onSchedule(
  {
    schedule: '*/5 8-20 * * *',
    timeZone: BUSINESS_TZ,
    secrets: [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, RESEND_API_KEY],
  },
  async () => {
    try {
      const db = getFirestore('(default)')
      const res = await runShiftOverrunSweep(db)
      console.log(
        `[onShiftOverrunSweep] dispatched=${res.dispatchedCascades} clientNotified=${res.clientNotifiedCount} overruns=${res.overrunAlerts}`,
      )
    } catch (err) {
      logError('[onShiftOverrunSweep] Failed:', err)
    }
  },
)
