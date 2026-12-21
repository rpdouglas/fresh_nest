/**
 * P3-E57 PR 1 (Wave B1a): Office-to-crew bilingual Team Announcements callables.
 *
 * Exports:
 * - `createAnnouncement` (Owner/Manager)
 * - `updateAnnouncement` (Owner/Manager)
 * - `archiveAnnouncement` (Owner/Manager)
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { requireOffice } from '../lib/roles'
import { serverStamp } from '../lib/audit'
import { logError } from '../lib/shared'
import { isValidDatabaseId, normalizeDatabaseId } from '../shared/agreements'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_PRIORITIES } from '../shared/announcements'

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/
const DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/

const CreateAnnouncementSchema = z.object({
  titleEn: z.string().trim().min(1, 'English title is required.').max(140),
  bodyEn: z.string().trim().min(1, 'English message is required.').max(2000),
  titleFr: z.string().trim().max(140).nullable().optional(),
  bodyFr: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('normal'),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('all'),
  expiresAt: z.string().trim().regex(DATE_YMD_RE, 'expiresAt must be YYYY-MM-DD').nullable().optional(),
  databaseId: z.string().optional(),
})

const UpdateAnnouncementSchema = CreateAnnouncementSchema.extend({
  announcementId: z.string().trim().regex(DOC_ID_RE, 'announcementId is required.'),
})

const ArchiveAnnouncementSchema = z.object({
  announcementId: z.string().trim().regex(DOC_ID_RE, 'announcementId is required.'),
  databaseId: z.string().optional(),
})

const cleanOptional = (v: string | null | undefined): string | null => {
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

export async function executeCreateAnnouncement(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string },
): Promise<{ id: string }> {
  const parsed = CreateAnnouncementSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const docRef = deps.db.collection('announcements').doc()
  const auditRef = deps.db.collection('auditLog').doc()

  await deps.db.runTransaction(async (tx) => {
    tx.set(docRef, {
      titleEn: input.titleEn,
      bodyEn: input.bodyEn,
      titleFr: cleanOptional(input.titleFr),
      bodyFr: cleanOptional(input.bodyFr),
      priority: input.priority,
      audience: input.audience,
      expiresAt: cleanOptional(input.expiresAt),
      archivedAt: null,
      archivedBy: null,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actorEmail,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin', reason: 'Created announcement' }),
    })
    tx.set(auditRef, {
      collection: 'announcements',
      documentId: docRef.id,
      action: 'create',
      actor: actorEmail,
      source: 'admin',
      changes: [{ field: 'titleEn', before: null, after: input.titleEn }],
      reason: null,
      overrideType: null,
      recordLabel: input.titleEn,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: 'titleEn',
      oldValue: null,
      newValue: input.titleEn,
    })
  })

  return { id: docRef.id }
}

export async function executeUpdateAnnouncement(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string },
): Promise<{ id: string }> {
  const parsed = UpdateAnnouncementSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const docRef = deps.db.collection('announcements').doc(input.announcementId)
  const auditRef = deps.db.collection('auditLog').doc()

  await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', `announcements/${input.announcementId} was not found.`)
    }
    const prev = snap.data() as Record<string, unknown>
    tx.update(docRef, {
      titleEn: input.titleEn,
      bodyEn: input.bodyEn,
      titleFr: cleanOptional(input.titleFr),
      bodyFr: cleanOptional(input.bodyFr),
      priority: input.priority,
      audience: input.audience,
      expiresAt: cleanOptional(input.expiresAt),
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin', reason: 'Updated announcement' }),
    })
    tx.set(auditRef, {
      collection: 'announcements',
      documentId: docRef.id,
      action: 'update',
      actor: actorEmail,
      source: 'admin',
      changes: [{ field: 'titleEn', before: prev.titleEn ?? null, after: input.titleEn }],
      reason: null,
      overrideType: null,
      recordLabel: input.titleEn,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: 'titleEn',
      oldValue: prev.titleEn ?? null,
      newValue: input.titleEn,
    })
  })

  return { id: input.announcementId }
}

export async function executeArchiveAnnouncement(
  rawInput: unknown,
  deps: { db: Firestore; actorEmail: string },
): Promise<{ id: string; archived: true }> {
  const parsed = ArchiveAnnouncementSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues.map((i) => i.message).join('; '))
  }
  const input = parsed.data
  const actorEmail = deps.actorEmail.trim().toLowerCase()
  const docRef = deps.db.collection('announcements').doc(input.announcementId)
  const auditRef = deps.db.collection('auditLog').doc()

  await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', `announcements/${input.announcementId} was not found.`)
    }
    const prev = snap.data() as Record<string, unknown>
    tx.update(docRef, {
      archivedAt: FieldValue.serverTimestamp(),
      archivedBy: actorEmail,
      updatedAt: FieldValue.serverTimestamp(),
      lastChange: serverStamp(actorEmail, { source: 'admin', reason: 'Archived announcement' }),
    })
    tx.set(auditRef, {
      collection: 'announcements',
      documentId: docRef.id,
      action: 'update',
      actor: actorEmail,
      source: 'admin',
      changes: [{ field: 'archivedAt', before: null, after: 'archived' }],
      reason: null,
      overrideType: null,
      recordLabel: typeof prev.titleEn === 'string' ? prev.titleEn : docRef.id,
      snapshot: null,
      changedBy: actorEmail,
      changedAt: FieldValue.serverTimestamp(),
      field: 'archivedAt',
      oldValue: null,
      newValue: 'archived',
    })
  })

  return { id: input.announcementId, archived: true }
}

export const createAnnouncement = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'create announcements')
  try {
    return await executeCreateAnnouncement(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[createAnnouncement] Failed:', err)
    throw new HttpsError('internal', 'Failed to create announcement.')
  }
})

export const updateAnnouncement = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'update announcements')
  try {
    return await executeUpdateAnnouncement(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[updateAnnouncement] Failed:', err)
    throw new HttpsError('internal', 'Failed to update announcement.')
  }
})

export const archiveAnnouncement = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  await requireOffice(request.auth, db, 'archive announcements')
  try {
    return await executeArchiveAnnouncement(request.data, { db, actorEmail: getCallerEmail(request) })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[archiveAnnouncement] Failed:', err)
    throw new HttpsError('internal', 'Failed to archive announcement.')
  }
})
