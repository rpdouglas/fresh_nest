/**
 * P3-E57 PR 1 (Wave B1a): PIPEDA-compliant iOS Home Screen PWA magic-link handoff callables.
 *
 * On iOS, tapping a magic link in Mail opens Safari rather than the installed Home Screen PWA.
 * Because `docs/COMPLIANCE.md` forbids storing PII in `localStorage`, the authenticated Safari
 * session requests a single-use 5-minute 6-digit handoff code (`createPwaHandoffCode`), stored
 * strictly as a SHA-256 hash in server-only `pwaHandoffCodes/{hash}`. The installed PWA exchanges
 * that code (`exchangePwaHandoffCode`) for a Firebase custom token (`signInWithCustomToken`).
 */
import { createHash, randomInt } from 'node:crypto'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { logError } from '../lib/shared'
import { isValidDatabaseId, normalizeDatabaseId } from '../shared/agreements'

export const HANDOFF_TTL_MS = 5 * 60 * 1000
const CODE_RE = /^\d{6}$/

export function hashHandoffCode(code: string): string {
  return createHash('sha256').update(`fn-pwa-handoff:${code.trim()}`).digest('hex')
}

const ExchangeSchema = z.object({
  code: z.string().trim().regex(CODE_RE, 'Handoff code must be 6 digits.'),
  databaseId: z.string().optional(),
})

export interface CreateHandoffResult {
  code: string
  expiresAtMs: number
}

export async function executeCreatePwaHandoffCode(deps: {
  db: Firestore
  uid: string
  email: string | null
  claimRole: string | null
  nowMs?: number
  generateCode?: () => string
}): Promise<CreateHandoffResult> {
  const nowMs = deps.nowMs ?? Date.now()
  const expiresAtMs = nowMs + HANDOFF_TTL_MS
  const code = (deps.generateCode ?? (() => String(randomInt(100000, 1000000))))()
  const codeHash = hashHandoffCode(code)

  await deps.db.collection('pwaHandoffCodes').doc(codeHash).set({
    uid: deps.uid,
    email: deps.email ? deps.email.trim().toLowerCase() : null,
    claimRole: deps.claimRole,
    createdAt: FieldValue.serverTimestamp(),
    expiresAtMs,
    usedAt: null,
  })

  return { code, expiresAtMs }
}

export async function executeExchangePwaHandoffCode(
  rawInput: unknown,
  deps: {
    db: Firestore
    createCustomToken: (uid: string, claims?: Record<string, unknown>) => Promise<string>
    nowMs?: number
  },
): Promise<{ customToken: string }> {
  const parsed = ExchangeSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Enter the 6-digit handoff code.')
  }
  const nowMs = deps.nowMs ?? Date.now()
  const codeHash = hashHandoffCode(parsed.data.code)
  const docRef = deps.db.collection('pwaHandoffCodes').doc(codeHash)

  const record = await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef)
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Invalid or expired handoff code.')
    }
    const data = snap.data() as Record<string, unknown>
    const expiresAtMs = typeof data.expiresAtMs === 'number' ? data.expiresAtMs : 0
    if (data.usedAt != null || nowMs > expiresAtMs) {
      throw new HttpsError('failed-precondition', 'This handoff code has expired or was already used.')
    }
    const uid = typeof data.uid === 'string' && data.uid ? data.uid : null
    if (!uid) {
      throw new HttpsError('failed-precondition', 'Invalid handoff code.')
    }
    tx.update(docRef, { usedAt: FieldValue.serverTimestamp() })
    return {
      uid,
      claimRole: typeof data.claimRole === 'string' ? data.claimRole : null,
    }
  })

  const claims = record.claimRole ? { role: record.claimRole } : undefined
  const customToken = await deps.createCustomToken(record.uid, claims)
  return { customToken }
}

export const createPwaHandoffCode = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first to create a handoff code.')
  }
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  const claimRole = typeof request.auth.token.role === 'string' ? request.auth.token.role : null
  const email = typeof request.auth.token.email === 'string' ? request.auth.token.email : null
  try {
    return await executeCreatePwaHandoffCode({
      db,
      uid: request.auth.uid,
      email,
      claimRole,
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[createPwaHandoffCode] Failed:', err)
    throw new HttpsError('internal', 'Could not create handoff code.')
  }
})

export const exchangePwaHandoffCode = onCall(async (request) => {
  const raw = (request.data ?? {}) as { databaseId?: unknown }
  if (raw.databaseId !== undefined && !isValidDatabaseId(raw.databaseId)) {
    throw new HttpsError('invalid-argument', 'Invalid databaseId.')
  }
  const db = getFirestore(normalizeDatabaseId(raw.databaseId))
  try {
    return await executeExchangePwaHandoffCode(request.data, {
      db,
      createCustomToken: (uid, claims) => getAuth().createCustomToken(uid, claims),
    })
  } catch (err) {
    if (err instanceof HttpsError) throw err
    logError('[exchangePwaHandoffCode] Failed:', err)
    throw new HttpsError('internal', 'Could not exchange handoff code.')
  }
})
