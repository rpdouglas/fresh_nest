/**
 * P3-E61 (Wave B2b): Camelo Write-Through Bridge Callables (`writeThrough.ts`).
 *
 * Exports:
 * - `setWriteThroughMode` (Owner-only — toggles `scheduleSettings/writeThrough` between `off` | `dry_run` | `live`)
 * - `pushVisitToCamelo` (Owner / Manager — pushes a published native visit to Camelo with zero auto-retries,
 *   always forcing `dry_run` on `freshnest-dev`, and stamps `visits/{id}.cameloSync` + `auditLog`)
 */
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import { z } from 'zod'
import { serverStamp } from '../lib/audit'
import {
  createCameloShift,
  updateCameloShift,
  type CameloCallOptions,
  type CreateCameloShiftInput,
  type UpdateCameloShiftInput,
} from '../lib/cameloClient'
import { requireOffice } from '../lib/roles'
import { normalizeDatabaseId } from '../shared/agreements'
import {
  resolveEffectiveWriteThroughMode,
  torontoLocalToIso,
  type VisitCameloSyncStatus,
  type WriteThroughMode,
} from '../shared/writeThrough'

const CAMELO_TOKEN = defineSecret('CAMELO_TOKEN')

const SetWriteThroughModeInput = z.object({
  mode: z.enum(['off', 'dry_run', 'live']),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

const PushVisitToCameloInput = z.object({
  visitId: z.string().trim().min(1).max(128),
  databaseId: z.enum(['(default)', 'freshnest-dev']).optional(),
})

export interface WriteThroughDeps {
  db: Firestore
  databaseId: string
  nowMs?: () => number
  cameloToken?: string
  createShift?: (input: CreateCameloShiftInput, opts: CameloCallOptions) => Promise<{ id: string }>
  updateShift?: (input: UpdateCameloShiftInput, opts: CameloCallOptions) => Promise<{ id: string }>
}

export async function handleSetWriteThroughMode(
  auth: { uid: string; token: { role?: unknown; email?: string } } | undefined,
  rawData: unknown,
  deps: Pick<WriteThroughDeps, 'db' | 'databaseId'>,
): Promise<{
  configuredMode: WriteThroughMode
  effectiveMode: WriteThroughMode
  forcedDryRun: boolean
}> {
  const role = await requireOffice(auth, deps.db, 'change Camelo write-through mode')
  if (role !== 'owner') {
    throw new HttpsError('permission-denied', 'Only an Owner can change Camelo write-through mode.')
  }

  const parsed = SetWriteThroughModeInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid write-through mode (off, dry_run, live) is required.')
  }

  const actorEmail = (auth?.token.email ?? auth?.uid ?? 'owner').toLowerCase()
  const { mode } = parsed.data
  const resolved = resolveEffectiveWriteThroughMode(mode, deps.databaseId)

  await deps.db.collection('scheduleSettings').doc('writeThrough').set(
    {
      mode,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actorEmail,
      lastChange: serverStamp(actorEmail, { source: 'admin' }),
    },
    { merge: true },
  )

  await deps.db.collection('auditLog').add({
    action: 'write_through_mode_updated',
    actorUid: auth?.uid ?? null,
    actorEmail,
    configuredMode: mode,
    effectiveMode: resolved.effectiveMode,
    forcedDryRun: resolved.forcedDryRun,
    createdAt: FieldValue.serverTimestamp(),
  })

  return resolved
}

export async function handlePushVisitToCamelo(
  auth: { uid: string; token: { role?: unknown; email?: string } } | undefined,
  rawData: unknown,
  deps: WriteThroughDeps,
): Promise<{
  visitId: string
  status: VisitCameloSyncStatus
  forcedDryRun: boolean
  cameloShiftIds: string[]
  lastError: string | null
}> {
  await requireOffice(auth, deps.db, 'push visits to Camelo')

  const parsed = PushVisitToCameloInput.safeParse(rawData ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Valid visitId is required.')
  }

  const actorEmail = (auth?.token.email ?? auth?.uid ?? 'office').toLowerCase()
  const { visitId } = parsed.data
  const nowMs = (deps.nowMs ?? Date.now)()

  const [visitSnap, settingsSnap] = await Promise.all([
    deps.db.collection('visits').doc(visitId).get(),
    deps.db.collection('scheduleSettings').doc('writeThrough').get(),
  ])

  if (!visitSnap.exists) {
    throw new HttpsError('not-found', 'Visit not found.')
  }

  const visit = visitSnap.data() as Record<string, unknown>
  if (visit.status !== 'published') {
    throw new HttpsError('failed-precondition', 'Only published visits can be pushed to Camelo.')
  }

  const rawMode = settingsSnap.exists ? (settingsSnap.data() as Record<string, unknown>).mode : 'off'
  const configuredMode: WriteThroughMode =
    rawMode === 'dry_run' || rawMode === 'live' ? rawMode : 'off'
  const resolved = resolveEffectiveWriteThroughMode(configuredMode, deps.databaseId)

  if (resolved.effectiveMode === 'off') {
    throw new HttpsError(
      'failed-precondition',
      'Camelo write-through is currently off. Switch to dry-run or live mode first.',
    )
  }

  const prevSync = (visit.cameloSync ?? {}) as { cameloShiftIds?: unknown }
  const existingShiftIds = Array.isArray(prevSync.cameloShiftIds)
    ? (prevSync.cameloShiftIds as string[]).filter((s) => typeof s === 'string' && s.length > 0)
    : []

  if (resolved.effectiveMode === 'dry_run') {
    const cameloSync = {
      status: 'dry_run' as const,
      cameloShiftIds: existingShiftIds,
      lastAttemptAtMs: nowMs,
      lastError: null,
    }
    await deps.db.collection('visits').doc(visitId).update({
      cameloSync,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin' }),
    })
    await deps.db.collection('auditLog').add({
      action: 'camelo_write_through_dry_run',
      visitId,
      actorUid: auth?.uid ?? null,
      actorEmail,
      forcedDryRun: resolved.forcedDryRun,
      createdAt: FieldValue.serverTimestamp(),
    })
    return {
      visitId,
      status: 'dry_run',
      forcedDryRun: resolved.forcedDryRun,
      cameloShiftIds: existingShiftIds,
      lastError: null,
    }
  }

  // Live mode: push once per assigned cleaner with zero automatic retries
  const assignedUids = Array.isArray(visit.assignedUids) ? (visit.assignedUids as string[]) : []
  const siteId = typeof visit.siteId === 'string' ? visit.siteId : ''
  const dateYmd = typeof visit.dateYmd === 'string' ? visit.dateYmd : ''
  const startTime = typeof visit.startTime === 'string' ? visit.startTime : '09:00'
  const endTime = typeof visit.endTime === 'string' ? visit.endTime : '11:00'
  const note = typeof visit.notes === 'string' ? visit.notes : null

  const token = deps.cameloToken ?? process.env['CAMELO_TOKEN'] ?? ''

  async function recordFailure(message: string) {
    const cameloSync = {
      status: 'failed' as const,
      cameloShiftIds: existingShiftIds,
      lastAttemptAtMs: nowMs,
      lastError: message,
    }
    await deps.db.collection('visits').doc(visitId).update({
      cameloSync,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin' }),
    })
    await deps.db.collection('auditLog').add({
      action: 'camelo_write_through_failed',
      visitId,
      actorUid: auth?.uid ?? null,
      actorEmail,
      error: message,
      createdAt: FieldValue.serverTimestamp(),
    })
    return {
      visitId,
      status: 'failed' as const,
      forcedDryRun: false,
      cameloShiftIds: existingShiftIds,
      lastError: message,
    }
  }

  if (!token) {
    return recordFailure('CAMELO_TOKEN secret is not configured.')
  }
  if (assignedUids.length === 0) {
    return recordFailure('Visit has no assigned cleaners to push to Camelo.')
  }

  const [siteSnap, ...staffSnaps] = await Promise.all([
    siteId ? deps.db.collection('sites').doc(siteId).get() : Promise.resolve(null),
    ...assignedUids.map((uid) => deps.db.collection('staff').doc(uid).get()),
  ])

  const siteData = siteSnap && siteSnap.exists ? (siteSnap.data() as Record<string, unknown>) : null
  const cameloSiteId =
    typeof siteData?.cameloSiteId === 'string' && siteData.cameloSiteId.trim()
      ? siteData.cameloSiteId.trim()
      : null
  const cameloClientId =
    typeof siteData?.cameloClientId === 'string' && siteData.cameloClientId.trim()
      ? siteData.cameloClientId.trim()
      : null

  const employeeIds: string[] = []
  for (const snap of staffSnaps) {
    const s = snap.exists ? (snap.data() as Record<string, unknown>) : null
    const empId =
      typeof s?.cameloEmployeeId === 'string' && s.cameloEmployeeId.trim()
        ? s.cameloEmployeeId.trim()
        : null
    if (!empId) {
      return recordFailure(`Assigned staff member ${snap.id} is not linked to a Camelo employee ID.`)
    }
    employeeIds.push(empId)
  }

  const startIso = torontoLocalToIso(dateYmd, startTime)
  const endIso = torontoLocalToIso(dateYmd, endTime)
  const createFn = deps.createShift ?? createCameloShift
  const updateFn = deps.updateShift ?? updateCameloShift

  try {
    const syncedShiftIds: string[] = []
    for (let i = 0; i < employeeIds.length; i++) {
      const assigneeId = employeeIds[i]
      const existingId = existingShiftIds[i]
      if (existingId) {
        const updated = await updateFn(
          {
            shiftId: existingId,
            startTime: startIso,
            endTime: endIso,
            assigneeId,
            jobSiteId: cameloSiteId,
            note,
          },
          { token },
        )
        syncedShiftIds.push(updated.id)
      } else {
        const created = await createFn(
          {
            startTime: startIso,
            endTime: endIso,
            assigneeId,
            jobSiteId: cameloSiteId,
            clientId: cameloClientId,
            note,
          },
          { token },
        )
        syncedShiftIds.push(created.id)
      }
    }

    const cameloSync = {
      status: 'synced' as const,
      cameloShiftIds: syncedShiftIds,
      lastAttemptAtMs: nowMs,
      lastError: null,
    }
    await deps.db.collection('visits').doc(visitId).update({
      cameloSync,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin' }),
    })
    await deps.db.collection('auditLog').add({
      action: 'camelo_write_through_synced',
      visitId,
      cameloShiftIds: syncedShiftIds,
      actorUid: auth?.uid ?? null,
      actorEmail,
      createdAt: FieldValue.serverTimestamp(),
    })

    return {
      visitId,
      status: 'synced',
      forcedDryRun: false,
      cameloShiftIds: syncedShiftIds,
      lastError: null,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Camelo shift push failed.'
    return recordFailure(msg)
  }
}

export const setWriteThroughMode = onCall({ region: 'us-central1' }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: string }
  const databaseId = normalizeDatabaseId(raw.databaseId)
  const db = getFirestore(databaseId)
  return handleSetWriteThroughMode(
    request.auth
      ? { uid: request.auth.uid, token: request.auth.token as { role?: unknown; email?: string } }
      : undefined,
    request.data,
    { db, databaseId },
  )
})

export const pushVisitToCamelo = onCall(
  { region: 'us-central1', secrets: [CAMELO_TOKEN] },
  async (request) => {
    const raw = (request.data ?? {}) as { databaseId?: string }
    const databaseId = normalizeDatabaseId(raw.databaseId)
    const db = getFirestore(databaseId)
    return handlePushVisitToCamelo(
      request.auth
        ? { uid: request.auth.uid, token: request.auth.token as { role?: unknown; email?: string } }
        : undefined,
      request.data,
      { db, databaseId, cameloToken: CAMELO_TOKEN.value() },
    )
  },
)
