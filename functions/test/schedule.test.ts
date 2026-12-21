import { describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import { executeScheduleChange } from '../src/callable/schedule'

interface FakeDoc {
  id: string
  path: string
  data: Record<string, unknown>
}

function createFakeFirestore() {
  const store = new Map<string, Record<string, unknown>>()
  let autoId = 0

  const makeRef = (col: string, id?: string) => {
    const docId = id ?? `auto-${++autoId}`
    return { id: docId, path: `${col}/${docId}` }
  }

  const db = {
    collection: (col: string) => ({
      doc: (id?: string) => makeRef(col, id),
    }),
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const staged = new Map<string, Record<string, unknown>>()
      const tx = {
        get: async (ref: { path: string }) => {
          const val = store.get(ref.path)
          return {
            exists: val !== undefined,
            data: () => (val ? { ...val } : undefined),
          }
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          staged.set(ref.path, { ...data })
        },
        update: (ref: { path: string }, patch: Record<string, unknown>) => {
          const cur = store.get(ref.path) ?? {}
          staged.set(ref.path, { ...cur, ...patch })
        },
      }
      const result = await fn(tx)
      for (const [k, v] of staged.entries()) {
        store.set(k, v)
      }
      return result
    },
  } as unknown as Firestore

  const list = (col: string): FakeDoc[] =>
    [...store.entries()]
      .filter(([p]) => p.startsWith(`${col}/`))
      .map(([path, data]) => ({ id: path.slice(col.length + 1), path, data }))

  return { db, store, list }
}

describe('P3-E54 PR 2 executeScheduleChange', () => {
  it('creates a visit with rev=1, server lastChange stamp, and atomic auditLog entry', async () => {
    const { db, store, list } = createFakeFirestore()
    const res = await executeScheduleChange(
      {
        collection: 'visits',
        docId: 'visit-1',
        action: 'create',
        patch: { clientId: 'c1', date: '2026-12-22', status: 'scheduled' },
        reason: 'Initial schedule',
        idempotencyKey: 'idem-1',
      },
      { db, actorEmail: 'Lauren@FreshNestCo.ca' },
    )

    expect(res).toEqual({
      collection: 'visits',
      docId: 'visit-1',
      action: 'create',
      rev: 1,
      idempotent: false,
    })

    const saved = store.get('visits/visit-1')
    expect(saved).toMatchObject({
      clientId: 'c1',
      date: '2026-12-22',
      status: 'scheduled',
      rev: 1,
      deletedAt: null,
      deletedBy: null,
      idempotencyKey: 'idem-1',
      lastChange: { by: 'lauren@freshnestco.ca', source: 'admin', reason: 'Initial schedule' },
    })

    const audits = list('auditLog')
    expect(audits).toHaveLength(1)
    expect(audits[0].data).toMatchObject({
      collection: 'visits',
      documentId: 'visit-1',
      action: 'create',
      actor: 'lauren@freshnestco.ca',
      reason: 'Initial schedule',
    })
  })

  it('replays create cleanly when docId + idempotencyKey match, and rejects mismatched create with already-exists', async () => {
    const { db, list } = createFakeFirestore()
    await executeScheduleChange(
      {
        collection: 'visits',
        docId: 'visit-2',
        action: 'create',
        patch: { clientId: 'c1' },
        idempotencyKey: 'key-abc',
      },
      { db, actorEmail: 'ryan@freshnestco.ca' },
    )

    const replay = await executeScheduleChange(
      {
        collection: 'visits',
        docId: 'visit-2',
        action: 'create',
        patch: { clientId: 'c1' },
        idempotencyKey: 'key-abc',
      },
      { db, actorEmail: 'ryan@freshnestco.ca' },
    )
    expect(replay).toMatchObject({ docId: 'visit-2', rev: 1, idempotent: true })
    expect(list('auditLog')).toHaveLength(1)

    await expect(
      executeScheduleChange(
        {
          collection: 'visits',
          docId: 'visit-2',
          action: 'create',
          patch: { clientId: 'c2' },
          idempotencyKey: 'key-different',
        },
        { db, actorEmail: 'ryan@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'already-exists' })
  })

  it('updates with matching expectedRev, increments rev, writes auditLog, and rejects stale expectedRev with failed-precondition', async () => {
    const { db, store, list } = createFakeFirestore()
    await executeScheduleChange(
      {
        collection: 'assignments',
        docId: 'asg-1',
        action: 'create',
        patch: { visitId: 'visit-1', staffId: 's1' },
      },
      { db, actorEmail: 'lauren@freshnestco.ca' },
    )

    const updated = await executeScheduleChange(
      {
        collection: 'assignments',
        docId: 'asg-1',
        action: 'update',
        expectedRev: 1,
        patch: { staffId: 's2' },
        reason: 'Coverage swap',
      },
      { db, actorEmail: 'ryan@freshnestco.ca' },
    )
    expect(updated).toEqual({
      collection: 'assignments',
      docId: 'asg-1',
      action: 'update',
      rev: 2,
      idempotent: false,
    })
    expect(store.get('assignments/asg-1')).toMatchObject({ staffId: 's2', rev: 2 })

    // Stale expectedRev=1 must fail cleanly without writing another auditLog entry
    await expect(
      executeScheduleChange(
        {
          collection: 'assignments',
          docId: 'asg-1',
          action: 'update',
          expectedRev: 1,
          patch: { staffId: 's3' },
        },
        { db, actorEmail: 'lauren@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'failed-precondition' })

    const audits = list('auditLog')
    expect(audits).toHaveLength(2)
    expect(audits[1].data).toMatchObject({
      action: 'update',
      actor: 'ryan@freshnestco.ca',
      field: 'staffId',
      oldValue: 's1',
      newValue: 's2',
    })
  })

  it('soft-deletes with snapshot audit entry and rejects subsequent updates as not-found', async () => {
    const { db, store, list } = createFakeFirestore()
    await executeScheduleChange(
      {
        collection: 'timeEvents',
        docId: 'te-1',
        action: 'create',
        patch: { staffId: 's1', kind: 'clock_in' },
      },
      { db, actorEmail: 'lauren@freshnestco.ca' },
    )

    const deleted = await executeScheduleChange(
      {
        collection: 'timeEvents',
        docId: 'te-1',
        action: 'softDelete',
        expectedRev: 1,
        reason: 'Duplicate punch',
      },
      { db, actorEmail: 'lauren@freshnestco.ca' },
    )
    expect(deleted).toMatchObject({ action: 'softDelete', rev: 2 })
    expect(store.get('timeEvents/te-1')).toMatchObject({ deletedBy: 'lauren@freshnestco.ca', rev: 2 })

    const deleteAudit = list('auditLog')[1].data
    expect(deleteAudit).toMatchObject({
      action: 'delete',
      collection: 'timeEvents',
      documentId: 'te-1',
      reason: 'Duplicate punch',
    })
    expect(deleteAudit.snapshot).toMatchObject({ staffId: 's1', kind: 'clock_in', rev: 1 })

    await expect(
      executeScheduleChange(
        {
          collection: 'timeEvents',
          docId: 'te-1',
          action: 'update',
          expectedRev: 2,
          patch: { kind: 'clock_out' },
        },
        { db, actorEmail: 'lauren@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'not-found' })
  })

  it('rejects non-allowlisted collections and reserved server-managed patch fields', async () => {
    const { db } = createFakeFirestore()
    await expect(
      executeScheduleChange(
        { collection: 'bookings', action: 'create', patch: { firstName: 'Hack' } },
        { db, actorEmail: 'lauren@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'invalid-argument' })

    await expect(
      executeScheduleChange(
        { collection: 'clients', action: 'create', patch: { name: 'Acme', rev: 99 } },
        { db, actorEmail: 'lauren@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'invalid-argument' })
  })
})
