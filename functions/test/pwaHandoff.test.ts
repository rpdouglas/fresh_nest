import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import {
  HANDOFF_TTL_MS,
  executeCreatePwaHandoffCode,
  executeExchangePwaHandoffCode,
  hashHandoffCode,
} from '../src/callable/pwaHandoff'

function createFakeFirestore() {
  const store = new Map<string, Record<string, unknown>>()
  const db = {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        path: `${col}/${id}`,
        set: async (data: Record<string, unknown>) => {
          store.set(`${col}/${id}`, { ...data })
        },
      }),
    }),
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const staged = new Map<string, Record<string, unknown>>()
      const tx = {
        get: async (ref: { path: string }) => {
          const v = store.get(ref.path)
          return { exists: v !== undefined, data: () => (v ? { ...v } : undefined) }
        },
        update: (ref: { path: string }, patch: Record<string, unknown>) => {
          staged.set(ref.path, { ...(store.get(ref.path) ?? {}), ...patch })
        },
      }
      const res = await fn(tx)
      for (const [k, v] of staged.entries()) store.set(k, v)
      return res
    },
  } as unknown as Firestore
  return { db, store }
}

describe('P3-E57 PR 1 pwaHandoff callables', () => {
  it('stores only SHA-256 hash, exchanges once for customToken, and rejects replay or expired codes', async () => {
    const { db, store } = createFakeFirestore()
    const now = 1_700_000_000_000
    const created = await executeCreatePwaHandoffCode({
      db,
      uid: 'brenda-uid',
      email: 'Brenda@FreshNestCo.ca',
      claimRole: 'staff',
      nowMs: now,
      generateCode: () => '482910',
    })

    expect(created).toEqual({ code: '482910', expiresAtMs: now + HANDOFF_TTL_MS })
    expect(store.has('pwaHandoffCodes/482910')).toBe(false)
    expect(store.has(`pwaHandoffCodes/${hashHandoffCode('482910')}`)).toBe(true)

    const createCustomToken = vi.fn().mockResolvedValue('custom-jwt-token')
    const exchanged = await executeExchangePwaHandoffCode(
      { code: '482910' },
      { db, createCustomToken, nowMs: now + 60_000 },
    )
    expect(exchanged).toEqual({ customToken: 'custom-jwt-token' })
    expect(createCustomToken).toHaveBeenCalledWith('brenda-uid', { role: 'staff' })

    // Second use (replay) fails
    await expect(
      executeExchangePwaHandoffCode({ code: '482910' }, { db, createCustomToken, nowMs: now + 70_000 }),
    ).rejects.toMatchObject({ code: 'failed-precondition' })

    // Expired code fails
    await executeCreatePwaHandoffCode({
      db,
      uid: 'brenda-uid',
      email: 'brenda@freshnestco.ca',
      claimRole: 'staff',
      nowMs: now,
      generateCode: () => '112233',
    })
    await expect(
      executeExchangePwaHandoffCode(
        { code: '112233' },
        { db, createCustomToken, nowMs: now + HANDOFF_TTL_MS + 1 },
      ),
    ).rejects.toMatchObject({ code: 'failed-precondition' })
  })
})
