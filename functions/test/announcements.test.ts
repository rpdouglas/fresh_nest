import { describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import {
  executeArchiveAnnouncement,
  executeCreateAnnouncement,
  executeUpdateAnnouncement,
} from '../src/callable/announcements'

function createFakeFirestore() {
  const store = new Map<string, Record<string, unknown>>()
  let autoId = 0
  const db = {
    collection: (col: string) => ({
      doc: (id?: string) => {
        const docId = id ?? `auto-${++autoId}`
        return { id: docId, path: `${col}/${docId}` }
      },
    }),
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const staged = new Map<string, Record<string, unknown>>()
      const tx = {
        get: async (ref: { path: string }) => {
          const v = store.get(ref.path)
          return { exists: v !== undefined, data: () => (v ? { ...v } : undefined) }
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          staged.set(ref.path, { ...data })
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
  const audits = () => [...store.entries()].filter(([p]) => p.startsWith('auditLog/')).map(([, d]) => d)
  return { db, store, audits }
}

describe('P3-E57 PR 1 announcements callables', () => {
  it('creates, updates, and archives bilingual announcements with auditLog entries', async () => {
    const { db, store, audits } = createFakeFirestore()
    const created = await executeCreateAnnouncement(
      {
        titleEn: 'Winter boots',
        bodyEn: 'Bring indoor shoes.',
        titleFr: 'Bottes d’hiver',
        bodyFr: 'Apportez des chaussures d’intérieur.',
        priority: 'important',
        audience: 'cleaners',
        expiresAt: '2026-12-31',
      },
      { db, actorEmail: 'Lauren@FreshNestCo.ca' },
    )

    expect(store.get(`announcements/${created.id}`)).toMatchObject({
      titleEn: 'Winter boots',
      titleFr: 'Bottes d’hiver',
      priority: 'important',
      audience: 'cleaners',
      expiresAt: '2026-12-31',
      archivedAt: null,
      createdBy: 'lauren@freshnestco.ca',
    })

    await executeUpdateAnnouncement(
      {
        announcementId: created.id,
        titleEn: 'Winter boots (updated)',
        bodyEn: 'Bring indoor shoes for all visits.',
        priority: 'normal',
        audience: 'all',
      },
      { db, actorEmail: 'ryan@freshnestco.ca' },
    )
    expect(store.get(`announcements/${created.id}`)).toMatchObject({
      titleEn: 'Winter boots (updated)',
      priority: 'normal',
      audience: 'all',
    })

    const archived = await executeArchiveAnnouncement(
      { announcementId: created.id },
      { db, actorEmail: 'lauren@freshnestco.ca' },
    )
    expect(archived).toEqual({ id: created.id, archived: true })
    expect(store.get(`announcements/${created.id}`)).toMatchObject({ archivedBy: 'lauren@freshnestco.ca' })
    expect(audits()).toHaveLength(3)
  })
})
