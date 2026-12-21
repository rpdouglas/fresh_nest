/**
 * P3-E56 PR 1 (W1-1, W1-2, W1-3): Master Records & Idempotent Camelo Importer callables.
 *
 * Exports 4 Firebase `onCall` functions:
 * - `upsertSiteAccessNote`: Owner/Manager — writes sensitive entry/alarm codes into isolated `sites/{siteId}/private/access` + `auditLog`.
 * - `setStaffPayRate`: Owner-only — appends/replaces an effective-dated hourly pay rate (integer cents) in `staff/{uid}.payRateHistory` + `currentHourlyRateCents` + atomic `auditLog`.
 * - `linkStaffCameloId`: Owner/Manager — links or unlinks `staff/{uid}.cameloEmployeeId` with duplicate-ID guard + `auditLog`.
 * - `importCameloMasterData`: Owner/Manager — strictly read-only against Camelo (`clients`, `jobSites`, `users`); supports `dryRun: true` preview and idempotent `dryRun: false` write via `executeScheduleChange` (never overwrites `sites/{id}/private/access` or `staff.payRateHistory`).
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { CAMELO_TOKEN, logError } from '../lib/shared'
import { requireOffice } from '../lib/roles'
import { serverStamp } from '../lib/audit'
import {
  listCameloClients,
  listCameloJobSites,
  listCameloUsers,
  type CameloCallOptions,
} from '../lib/cameloClient'
import { isValidDatabaseId, normalizeDatabaseId } from '../shared/agreements'
import {
  DATE_YMD_RE,
  planCameloMasterImport,
  resolveHourlyRateCents,
  upsertEffectiveRate,
  type CameloImportClient,
  type CameloImportJobSite,
  type CameloImportUser,
  type CameloMasterImportPlan,
  type ClientRecord,
  type ExistingStaffRef,
  type SiteRecord,
  type StaffPayRateRecord,
} from '../shared/masterRecords'
import { executeScheduleChange } from './schedule'

const DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/

const UpsertSiteAccessSchema = z.object({
  siteId: z.string().trim().regex(DOC_ID_RE, 'siteId must be 1–128 URL-safe characters'),
  doorCode: z.string().trim().max(120).nullable().optional(),
  alarmCode: z.string().trim().max(120).nullable().optional(),
  lockboxNote: z.string().trim().max(500).nullable().optional(),
  keyLocation: z.string().trim().max(300).nullable().optional(),
  reason: z.string().trim().max(500).nullable().optional(),
  databaseId: z.string().optional(),
})

const SetStaffPayRateSchema = z.object({
  staffUid: z.string().trim().regex(DOC_ID_RE, 'staffUid must be 1–128 URL-safe characters'),
  effectiveFrom: z.string().trim().regex(DATE_YMD_RE, 'effectiveFrom must be YYYY-MM-DD'),
  /** Integer cents per hour ($10.00 to $250.00/hr guard). */
  hourlyRateCents: z.number().int().min(1000).max(25000),
  reason: z.string().trim().max(500).nullable().optional(),
  databaseId: z.string().optional(),
})

const LinkStaffCameloSchema = z.object({
  staffUid: z.string().trim().regex(DOC_ID_RE, 'staffUid must be 1–128 URL-safe characters'),
  cameloEmployeeId: z.string().trim().min(1).max(128).nullable(),
  reason: z.string().trim().max(500).nullable().optional(),
  databaseId: z.string().optional(),
})

const ImportCameloMasterSchema = z.object({
  dryRun: z.boolean().default(true),
  databaseId: z.string().optional(),
})

const cleanNullable = (v: string | null | undefined): string | null => {
  if (v == null) return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

function getCallerEmail(request: { auth?: { uid: string; token: { email?: string } } }): string {
  const email = request.auth?.token.email
  return typeof email === 'string' && email.trim().length > 0
    ? email.trim().toLowerCase()
    : `uid:${request.auth?.uid ?? 'unknown'}`
}

export async function executeUpsertSiteAccessNote(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string },
): Promise<{ siteId: string; updated: true }> {
  const parsed = UpsertSiteAccessSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const reason = cleanNullable(input.reason)
  const siteRef = deps.db.collection('sites').doc(input.siteId)
  const accessRef = siteRef.collection('private').doc('access')
  const auditRef = deps.db.collection('auditLog').doc()

  await deps.db.runTransaction(async (tx) => {
    const siteSnap = await tx.get(siteRef)
    const siteData = siteSnap.exists ? (siteSnap.data() as Record<string, unknown>) : null
    if (!siteData || siteData.deletedAt != null) {
      throw new HttpsError('not-found', `sites/${input.siteId} was not found.`)
    }
    const existingSnap = await tx.get(accessRef)
    const existing = existingSnap.exists ? (existingSnap.data() as Record<string, unknown>) : null

    const nextAccess = {
      doorCode: input.doorCode !== undefined ? cleanNullable(input.doorCode) : (existing?.doorCode ?? null),
      alarmCode: input.alarmCode !== undefined ? cleanNullable(input.alarmCode) : (existing?.alarmCode ?? null),
      lockboxNote: input.lockboxNote !== undefined ? cleanNullable(input.lockboxNote) : (existing?.lockboxNote ?? null),
      keyLocation: input.keyLocation !== undefined ? cleanNullable(input.keyLocation) : (existing?.keyLocation ?? null),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actorEmail,
      lastChange: serverStamp(actorEmail, { source: 'admin', reason }),
    }
    tx.set(accessRef, nextAccess)
    // Never log raw alarm/door codes in auditLog — record only which access fields changed.
    const changedFields = (['doorCode', 'alarmCode', 'lockboxNote', 'keyLocation'] as const).filter(
      (k) => input[k] !== undefined,
    )
    tx.set(auditRef, {
      collection: 'sites',
      documentId: input.siteId,
      action: existing ? 'update' : 'create',
      actor: actorEmail,
      source: 'admin',
      changes: changedFields.map((f) => ({ field: `private.access.${f}`, before: '[redacted]', after: '[redacted]' })),
      reason,
      overrideType: null,
      recordLabel: `sites/${input.siteId}/private/access`,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: changedFields.length ? `private.access (${changedFields.join(', ')})` : 'private.access',
      oldValue: null,
      newValue: '[redacted]',
    })
  })

  return { siteId: input.siteId, updated: true }
}

export async function executeSetStaffPayRate(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string; now?: Date },
): Promise<{
  staffUid: string
  effectiveFrom: string
  hourlyRateCents: number
  currentHourlyRateCents: number | null
  historyCount: number
}> {
  const parsed = SetStaffPayRateSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const reason = cleanNullable(input.reason)
  const now = deps.now ?? new Date()
  const staffRef = deps.db.collection('staff').doc(input.staffUid)
  const auditRef = deps.db.collection('auditLog').doc()

  return deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(staffRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', `staff/${input.staffUid} was not found.`)
    }
    const data = snap.data() as Record<string, unknown>
    const existingHistory = Array.isArray(data.payRateHistory)
      ? (data.payRateHistory as StaffPayRateRecord[])
      : []
    const prevCurrent = typeof data.currentHourlyRateCents === 'number' ? data.currentHourlyRateCents : null

    const nextEntry: StaffPayRateRecord = {
      effectiveFrom: input.effectiveFrom,
      hourlyRateCents: input.hourlyRateCents,
      setAt: now,
      setBy: actorEmail,
      reason,
    }
    const nextHistory = upsertEffectiveRate(existingHistory, nextEntry)
    const nextCurrent = resolveHourlyRateCents(nextHistory)

    tx.update(staffRef, {
      payRateHistory: nextHistory,
      currentHourlyRateCents: nextCurrent,
      lastChange: serverStamp(actorEmail, { source: 'admin', reason }),
    })
    tx.set(auditRef, {
      collection: 'staff',
      documentId: input.staffUid,
      action: 'update',
      actor: actorEmail,
      source: 'admin',
      changes: [
        {
          field: 'currentHourlyRateCents',
          before: prevCurrent,
          after: nextCurrent,
        },
        {
          field: `payRateHistory[${input.effectiveFrom}]`,
          before: existingHistory.find((e) => e.effectiveFrom === input.effectiveFrom)?.hourlyRateCents ?? null,
          after: input.hourlyRateCents,
        },
      ],
      reason,
      overrideType: 'pay_rate_change',
      recordLabel: `staff/${input.staffUid}`,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: 'payRateHistory',
      oldValue: prevCurrent,
      newValue: input.hourlyRateCents,
    })

    return {
      staffUid: input.staffUid,
      effectiveFrom: input.effectiveFrom,
      hourlyRateCents: input.hourlyRateCents,
      currentHourlyRateCents: nextCurrent,
      historyCount: nextHistory.length,
    }
  })
}

export async function executeLinkStaffCameloId(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string },
): Promise<{ staffUid: string; cameloEmployeeId: string | null }> {
  const parsed = LinkStaffCameloSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const reason = cleanNullable(input.reason)
  const cameloId = cleanNullable(input.cameloEmployeeId)

  if (cameloId) {
    const dupSnap = await deps.db.collection('staff').where('cameloEmployeeId', '==', cameloId).get()
    const conflict = dupSnap.docs.find((d) => d.id !== input.staffUid)
    if (conflict) {
      throw new HttpsError(
        'already-exists',
        `Camelo employee ${cameloId} is already linked to staff/${conflict.id}.`,
      )
    }
  }

  const staffRef = deps.db.collection('staff').doc(input.staffUid)
  const auditRef = deps.db.collection('auditLog').doc()

  await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(staffRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', `staff/${input.staffUid} was not found.`)
    }
    const prev = (snap.data() as Record<string, unknown>).cameloEmployeeId ?? null
    tx.update(staffRef, {
      cameloEmployeeId: cameloId,
      lastChange: serverStamp(actorEmail, { source: 'admin', reason }),
    })
    tx.set(auditRef, {
      collection: 'staff',
      documentId: input.staffUid,
      action: 'update',
      actor: actorEmail,
      source: 'admin',
      changes: [{ field: 'cameloEmployeeId', before: prev, after: cameloId }],
      reason,
      overrideType: null,
      recordLabel: `staff/${input.staffUid}`,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: 'cameloEmployeeId',
      oldValue: prev,
      newValue: cameloId,
    })
  })

  return { staffUid: input.staffUid, cameloEmployeeId: cameloId }
}

export interface CameloMasterReader {
  listClients: () => Promise<CameloImportClient[]>
  listJobSites: () => Promise<CameloImportJobSite[]>
  listUsers: () => Promise<CameloImportUser[]>
}

export interface ImportCameloMasterResult {
  dryRun: boolean
  summary: CameloMasterImportPlan['summary']
  unmatchedUsers: CameloMasterImportPlan['unmatchedUsers']
  conflicts: CameloMasterImportPlan['conflicts']
  applied: {
    clientsCreated: number
    clientsUpdated: number
    sitesCreated: number
    sitesUpdated: number
    staffLinked: number
  }
}

export async function executeImportCameloMasterData(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string; camelo: CameloMasterReader },
): Promise<ImportCameloMasterResult> {
  const parsed = ImportCameloMasterSchema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const { dryRun } = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()

  const [cameloClients, cameloSites, cameloUsers, clientsSnap, sitesSnap, staffSnap] = await Promise.all([
    deps.camelo.listClients(),
    deps.camelo.listJobSites(),
    deps.camelo.listUsers(),
    deps.db.collection('clients').get(),
    deps.db.collection('sites').get(),
    deps.db.collection('staff').get(),
  ])

  const existingClients: ClientRecord[] = clientsSnap.docs
    .map((doc): Record<string, unknown> & { id: string } => ({ ...(doc.data() as Record<string, unknown>), id: doc.id }))
    .filter((d) => d.deletedAt == null)
    .map((d) => ({
      id: String(d.id),
      name: typeof d.name === 'string' ? d.name : '',
      email: typeof d.email === 'string' ? d.email : null,
      phone: typeof d.phone === 'string' ? d.phone : null,
      language: d.language === 'fr' ? 'fr' : 'en',
      billingEmail: typeof d.billingEmail === 'string' ? d.billingEmail : null,
      payerName: typeof d.payerName === 'string' ? d.payerName : null,
      cameloClientId: typeof d.cameloClientId === 'string' ? d.cameloClientId : null,
      legacyClientKey: typeof d.legacyClientKey === 'string' ? d.legacyClientKey : null,
      billingRateHistory: Array.isArray(d.billingRateHistory) ? d.billingRateHistory : [],
      active: d.active !== false,
      rev: typeof d.rev === 'number' ? d.rev : 1,
    }))

  const existingSites: SiteRecord[] = sitesSnap.docs
    .map((doc): Record<string, unknown> & { id: string } => ({ ...(doc.data() as Record<string, unknown>), id: doc.id }))
    .filter((d) => d.deletedAt == null)
    .map((d) => ({
      id: String(d.id),
      clientId: typeof d.clientId === 'string' ? d.clientId : null,
      name: typeof d.name === 'string' ? d.name : '',
      address: typeof d.address === 'string' ? d.address : '',
      geoLat: typeof d.geoLat === 'number' ? d.geoLat : null,
      geoLong: typeof d.geoLong === 'number' ? d.geoLong : null,
      geoSource:
        d.geoSource === 'camelo' || d.geoSource === 'nominatim' || d.geoSource === 'manual' || d.geoSource === 'fallback'
          ? d.geoSource
          : null,
      cameloSiteId: typeof d.cameloSiteId === 'string' ? d.cameloSiteId : null,
      generalNotes: typeof d.generalNotes === 'string' ? d.generalNotes : null,
      active: d.active !== false,
      rev: typeof d.rev === 'number' ? d.rev : 1,
    }))

  const existingStaff: ExistingStaffRef[] = staffSnap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>
    return {
      uid: d.id,
      email: typeof data.email === 'string' ? data.email : null,
      cameloEmployeeId: typeof data.cameloEmployeeId === 'string' ? data.cameloEmployeeId : null,
      firstName: typeof data.firstName === 'string' ? data.firstName : null,
      lastName: typeof data.lastName === 'string' ? data.lastName : null,
    }
  })

  const plan = planCameloMasterImport({
    cameloClients,
    cameloSites,
    cameloUsers,
    existingClients,
    existingSites,
    existingStaff,
  })

  const applied = {
    clientsCreated: 0,
    clientsUpdated: 0,
    sitesCreated: 0,
    sitesUpdated: 0,
    staffLinked: 0,
  }

  if (dryRun) {
    return {
      dryRun: true,
      summary: plan.summary,
      unmatchedUsers: plan.unmatchedUsers,
      conflicts: plan.conflicts,
      applied,
    }
  }

  for (const c of plan.clients) {
    if (c.op === 'noop') continue
    await executeScheduleChange(
      {
        collection: 'clients',
        docId: c.docId,
        action: c.op,
        expectedRev: c.expectedRev,
        patch: c.patch,
        reason: 'Camelo master data import',
        ...(c.op === 'create' ? { idempotencyKey: `camelo-client:${c.cameloClientId}` } : {}),
      },
      { db: deps.db, actorEmail },
    )
    if (c.op === 'create') applied.clientsCreated++
    else applied.clientsUpdated++
  }

  for (const s of plan.sites) {
    if (s.op === 'noop') continue
    await executeScheduleChange(
      {
        collection: 'sites',
        docId: s.docId,
        action: s.op,
        expectedRev: s.expectedRev,
        patch: s.patch,
        reason: 'Camelo master data import',
        ...(s.op === 'create' ? { idempotencyKey: `camelo-site:${s.cameloSiteId}` } : {}),
      },
      { db: deps.db, actorEmail },
    )
    if (s.op === 'create') applied.sitesCreated++
    else applied.sitesUpdated++
  }

  for (const st of plan.staffLinks) {
    if (st.op !== 'link') continue
    await executeLinkStaffCameloId(
      {
        staffUid: st.uid,
        cameloEmployeeId: st.cameloEmployeeId,
        reason: 'Camelo master data import',
      },
      { db: deps.db, actorEmail },
    )
    applied.staffLinked++
  }

  return {
    dryRun: false,
    summary: plan.summary,
    unmatchedUsers: plan.unmatchedUsers,
    conflicts: plan.conflicts,
    applied,
  }
}

export const upsertSiteAccessNote = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'update site access notes')
  try {
    return await executeUpsertSiteAccessNote(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[upsertSiteAccessNote] Failed:', err)
    throw new HttpsError('internal', 'Failed to update site access notes.')
  }
})

export const setStaffPayRate = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  const role = await requireOffice(request.auth, db, 'set staff pay rates')
  if (role !== 'owner') {
    throw new HttpsError('permission-denied', 'Only an Owner can set staff pay rates.')
  }
  try {
    return await executeSetStaffPayRate(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[setStaffPayRate] Failed:', err)
    throw new HttpsError('internal', 'Failed to set staff pay rate.')
  }
})

export const linkStaffCameloId = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'link staff Camelo IDs')
  try {
    return await executeLinkStaffCameloId(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[linkStaffCameloId] Failed:', err)
    throw new HttpsError('internal', 'Failed to link staff Camelo ID.')
  }
})

export const importCameloMasterData = onCall({ secrets: [CAMELO_TOKEN] }, async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'import Camelo master data')
  const token = CAMELO_TOKEN.value()
  if (!token) {
    throw new HttpsError('failed-precondition', 'CAMELO_TOKEN secret is not configured.')
  }
  const opts: CameloCallOptions = { token }
  try {
    return await executeImportCameloMasterData(request.data, {
      db,
      actorEmail: getCallerEmail(request),
      camelo: {
        listClients: () => listCameloClients(opts),
        listJobSites: () => listCameloJobSites(opts),
        listUsers: () => listCameloUsers(opts),
      },
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[importCameloMasterData] Failed:', err)
    throw new HttpsError('internal', 'Failed to import Camelo master data.')
  }
})
