/**
 * P3-E54 PR 2 (W0-6): Server-side transactional write path for Wave B native schedule collections.
 *
 * Exports `applyScheduleChange` (Owner / Manager callable):
 * - Allowlisted collections: `clients`, `sites`, `visits`, `assignments`, `timeEvents`
 * - Actions: `create`, `update`, `softDelete`
 * - Optimistic concurrency via `expectedRev` checked inside a Firestore transaction (`rev` incremented on every write)
 * - Retry-safe `create` via optional `docId` + `idempotencyKey`
 * - Mandatory P3-E37 `lastChange` server stamp and atomic `auditLog` entry in the same transaction
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { requireOffice } from '../lib/roles'
import { serverStamp } from '../lib/audit'
import { logError } from '../lib/shared'
import { isValidDatabaseId, normalizeDatabaseId } from '../shared/agreements'
import type { AuditAction, AuditFieldChange } from '../shared/audit'

export const SCHEDULE_COLLECTIONS = ['clients', 'sites', 'visits', 'assignments', 'timeEvents'] as const
export type ScheduleCollection = (typeof SCHEDULE_COLLECTIONS)[number]

export const SCHEDULE_ACTIONS = ['create', 'update', 'softDelete'] as const
export type ScheduleAction = (typeof SCHEDULE_ACTIONS)[number]

export const RESERVED_SCHEDULE_FIELDS = new Set([
  'rev',
  'lastChange',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'deletedBy',
  'idempotencyKey',
])

const ApplyScheduleChangeSchema = z.object({
  collection: z.enum(SCHEDULE_COLLECTIONS),
  docId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,128}$/, 'docId must be 1–128 URL-safe characters')
    .optional(),
  action: z.enum(SCHEDULE_ACTIONS),
  expectedRev: z.number().int().min(0).optional(),
  patch: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  databaseId: z.string().optional(),
})

export type ApplyScheduleChangeInput = z.infer<typeof ApplyScheduleChangeSchema>

export interface ApplyScheduleChangeResult {
  collection: ScheduleCollection
  docId: string
  action: ScheduleAction
  rev: number
  idempotent: boolean
}

function validatePatch(patch: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!patch || Object.keys(patch).length === 0) {
    throw new HttpsError('invalid-argument', 'patch must be a non-empty object.')
  }
  for (const key of Object.keys(patch)) {
    if (RESERVED_SCHEDULE_FIELDS.has(key)) {
      throw new HttpsError('invalid-argument', `Field "${key}" is server-managed and cannot be set in patch.`)
    }
  }
  return patch
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a == null || b == null) return false
  if (typeof a !== typeof b) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function computePatchChanges(
  before: Record<string, unknown> | null,
  patch: Record<string, unknown>,
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = []
  for (const [field, afterVal] of Object.entries(patch)) {
    const beforeVal = before ? (before[field] ?? null) : null
    if (!before || !valuesEqual(beforeVal, afterVal)) {
      changes.push({ field, before: beforeVal, after: afterVal ?? null })
    }
  }
  return changes
}

function buildScheduleAuditDoc(params: {
  collection: ScheduleCollection
  documentId: string
  action: AuditAction
  actor: string
  changes: AuditFieldChange[]
  reason: string | null
  snapshot: Record<string, unknown> | null
}): Record<string, unknown> {
  const { collection, documentId, action, actor, changes, reason, snapshot } = params
  const field =
    changes.length === 0
      ? action
      : changes.length === 1
        ? changes[0].field
        : changes.map((c) => c.field).join(', ')
  return {
    collection,
    documentId,
    action,
    actor,
    source: 'admin',
    changes,
    reason,
    overrideType: null,
    recordLabel: `${collection}/${documentId}`,
    snapshot,
    changedBy: actor,
    changedAt: FieldValue.serverTimestamp(),
    field,
    oldValue: changes.length === 1 ? changes[0].before : null,
    newValue: changes.length === 1 ? changes[0].after : null,
  }
}

export interface ExecuteScheduleChangeDeps {
  db: Firestore
  actorEmail: string
}

/**
 * Core transactional engine for `applyScheduleChange` (exported for direct unit testing).
 */
export async function executeScheduleChange(
  rawInput: unknown,
  deps: ExecuteScheduleChangeDeps,
): Promise<ApplyScheduleChangeResult> {
  const parsed = ApplyScheduleChangeSchema.safeParse(rawInput)
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')
    throw new HttpsError('invalid-argument', msg)
  }
  const input = parsed.data
  if (input.databaseId !== undefined && !isValidDatabaseId(input.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }

  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const reason = input.reason && input.reason.length > 0 ? input.reason : null
  const stamp = serverStamp(actorEmail, { source: 'admin', reason })

  if (input.action === 'create') {
    if (input.expectedRev !== undefined && input.expectedRev !== 0) {
      throw new HttpsError('invalid-argument', 'expectedRev must be 0 or omitted for create.')
    }
    const patch = validatePatch(input.patch)
    const colRef = deps.db.collection(input.collection)
    const docRef = input.docId ? colRef.doc(input.docId) : colRef.doc()
    const auditRef = deps.db.collection('auditLog').doc()

    return deps.db.runTransaction(async (tx) => {
      if (input.docId) {
        const existing = await tx.get(docRef)
        if (existing.exists) {
          const existingData = existing.data() as Record<string, unknown> | undefined
          if (input.idempotencyKey && existingData?.idempotencyKey === input.idempotencyKey) {
            const existingRev = typeof existingData.rev === 'number' ? existingData.rev : 1
            return {
              collection: input.collection,
              docId: docRef.id,
              action: 'create',
              rev: existingRev,
              idempotent: true,
            }
          }
          throw new HttpsError('already-exists', `${input.collection}/${docRef.id} already exists.`)
        }
      }

      const nextDoc: Record<string, unknown> = {
        ...patch,
        rev: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        deletedAt: null,
        deletedBy: null,
        lastChange: stamp,
      }
      if (input.idempotencyKey) {
        nextDoc.idempotencyKey = input.idempotencyKey
      }

      const changes = computePatchChanges(null, patch)
      tx.set(docRef, nextDoc)
      tx.set(
        auditRef,
        buildScheduleAuditDoc({
          collection: input.collection,
          documentId: docRef.id,
          action: 'create',
          actor: actorEmail,
          changes,
          reason,
          snapshot: null,
        }),
      )
      return {
        collection: input.collection,
        docId: docRef.id,
        action: 'create',
        rev: 1,
        idempotent: false,
      }
    })
  }

  if (!input.docId) {
    throw new HttpsError('invalid-argument', `docId is required for ${input.action}.`)
  }
  if (input.expectedRev === undefined || input.expectedRev < 1) {
    throw new HttpsError('invalid-argument', `expectedRev (>= 1) is required for ${input.action}.`)
  }
  const patch = input.action === 'update' ? validatePatch(input.patch) : null
  const docRef = deps.db.collection(input.collection).doc(input.docId)
  const auditRef = deps.db.collection('auditLog').doc()

  return deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef)
    const data = snap.exists ? (snap.data() as Record<string, unknown>) : null
    if (!data || data.deletedAt != null) {
      throw new HttpsError('not-found', `${input.collection}/${input.docId} was not found.`)
    }
    const currentRev = typeof data.rev === 'number' && Number.isInteger(data.rev) ? data.rev : 0
    if (currentRev !== input.expectedRev) {
      throw new HttpsError(
        'failed-precondition',
        `Stale revision for ${input.collection}/${input.docId}: expected ${input.expectedRev}, found ${currentRev}.`,
      )
    }

    const nextRev = currentRev + 1
    if (input.action === 'update' && patch) {
      const changes = computePatchChanges(data, patch)
      tx.update(docRef, {
        ...patch,
        rev: nextRev,
        updatedAt: FieldValue.serverTimestamp(),
        lastChange: stamp,
      })
      tx.set(
        auditRef,
        buildScheduleAuditDoc({
          collection: input.collection,
          documentId: docRef.id,
          action: 'update',
          actor: actorEmail,
          changes,
          reason,
          snapshot: null,
        }),
      )
      return {
        collection: input.collection,
        docId: docRef.id,
        action: 'update',
        rev: nextRev,
        idempotent: false,
      }
    }

    // softDelete
    const snapshot: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(data)) {
      if (k !== 'lastChange') snapshot[k] = v
    }
    tx.update(docRef, {
      rev: nextRev,
      deletedAt: FieldValue.serverTimestamp(),
      deletedBy: actorEmail,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: stamp,
    })
    tx.set(
      auditRef,
      buildScheduleAuditDoc({
        collection: input.collection,
        documentId: docRef.id,
        action: 'delete',
        actor: actorEmail,
        changes: [{ field: 'deletedAt', before: null, after: 'soft_deleted' }],
        reason,
        snapshot,
      }),
    )
    return {
      collection: input.collection,
      docId: docRef.id,
      action: 'softDelete',
      rev: nextRev,
      idempotent: false,
    }
  })
}

export const applyScheduleChange = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const databaseId = normalizeDatabaseId(raw.databaseId)
  const db = getFirestore(databaseId)
  await requireOffice(request.auth, db, 'apply schedule changes')
  const actorEmail =
    typeof request.auth?.token.email === 'string' && request.auth.token.email.trim().length > 0
      ? request.auth.token.email.trim().toLowerCase()
      : `uid:${request.auth?.uid ?? 'unknown'}`
  try {
    return await executeScheduleChange(request.data, {
      db,
      actorEmail,
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[applyScheduleChange] Transaction failed:', err)
    throw new HttpsError('internal', 'Failed to apply schedule change.')
  }
})
