import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import {
  handleApproveShiftCascade,
  handleDismissShiftCascade,
  handleReportVisitRunningLate,
  handleUndoShiftCascade,
} from '../src/callable/shiftCascade'
import { runShiftOverrunSweep } from '../src/scheduled/shiftOverruns'

function createMockDb(seed: {
  policy?: Record<string, unknown>
  visits?: Record<string, Record<string, unknown>>
  staff?: Record<string, Record<string, unknown>>
  clients?: Record<string, Record<string, unknown>>
  timesheets?: Record<string, Record<string, unknown>>
  shiftCascades?: Record<string, Record<string, unknown>>
}) {
  const collections: Record<string, Map<string, Record<string, unknown>>> = {
    settings: new Map(seed.policy ? [['policy', seed.policy]] : []),
    visits: new Map(Object.entries(seed.visits ?? {})),
    staff: new Map(Object.entries(seed.staff ?? {})),
    clients: new Map(Object.entries(seed.clients ?? {})),
    timesheets: new Map(Object.entries(seed.timesheets ?? {})),
    shiftCascades: new Map(Object.entries(seed.shiftCascades ?? {})),
    timeOffRequests: new Map(),
    notifications: new Map(),
    notificationDeliveries: new Map(),
    auditLog: new Map(),
    admins: new Map([['lauren@freshnestco.ca', { role: 'owner' }]]),
  }
  let autoId = 0

  const makeDocRef = (col: string, id: string) => ({
    id,
    _col: col,
    get: async () => {
      const data = collections[col]?.get(id)
      return { id, ref: makeDocRef(col, id), exists: Boolean(data), data: () => data }
    },
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      const map = (collections[col] = collections[col] ?? new Map())
      map.set(id, opts?.merge ? { ...(map.get(id) ?? {}), ...data } : data)
    },
  })

  const makeQuery = (col: string, filters: Array<{ field: string; val: unknown }> = []) => ({
    where: (field: string, _op: string, val: unknown) =>
      makeQuery(col, [...filters, { field, val }]),
    get: async () => {
      const map = collections[col] ?? new Map()
      const docs = [...map.entries()]
        .filter(([, data]) => filters.every((f) => data[f.field] === f.val))
        .map(([id, data]) => ({ id, ref: makeDocRef(col, id), data: () => data }))
      return { docs }
    },
  })

  const db = {
    collection: (name: string) => ({
      doc: (id?: string) => makeDocRef(name, id ?? `${name}-${++autoId}`),
      add: async (data: Record<string, unknown>) => {
        const id = `${name}-${++autoId}`
        const map = (collections[name] = collections[name] ?? new Map())
        map.set(id, data)
        return makeDocRef(name, id)
      },
      ...makeQuery(name),
    }),
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        get: (ref: ReturnType<typeof makeDocRef>) => ref.get(),
        set: (
          ref: ReturnType<typeof makeDocRef>,
          data: Record<string, unknown>,
          opts?: { merge?: boolean },
        ) => {
          const map = (collections[ref._col] = collections[ref._col] ?? new Map())
          map.set(ref.id, opts?.merge ? { ...(map.get(ref.id) ?? {}), ...data } : data)
        },
      }
      return fn(tx)
    },
  } as unknown as Firestore

  return { db, collections }
}

const brendaAuth = { uid: 'brenda', token: { role: 'staff', email: 'brenda@freshnestco.ca' } }
const ownerAuth = { uid: 'lauren', token: { role: 'owner', email: 'lauren@freshnestco.ca' } }

describe('P3-E62 shiftCascade callables & shiftOverruns sweep', () => {
  it('auto-shifts in hybrid_auto, creates pending_undo, notifies cleaner in FR, and allows Undo to cancel client SMS', async () => {
    const sendSmsImpl = vi.fn(async () => undefined)
    const sendEmailImpl = vi.fn(async () => undefined)
    const now = new Date('2026-12-28T16:00:00Z') // 11:00 Toronto

    const { db, collections } = createMockDb({
      policy: { autoShiftMode: 'hybrid_auto', autoShiftMaxMinutes: 30, autoShiftUndoWindowMinutes: 3 },
      staff: {
        brenda: {
          firstName: 'Brenda',
          lastName: 'Côté',
          email: 'brenda@freshnestco.ca',
          phone: '+16135550101',
          smsConsent: true,
          preferences: { language: 'fr' },
        },
      },
      clients: {
        diane: {
          language: 'fr',
          email: 'diane@example.ca',
          phone: '+16135550199',
          smsConsent: true,
        },
      },
      visits: {
        v1: {
          clientId: 'c1',
          siteId: 's1',
          clientName: 'Client A',
          siteName: 'Site A',
          address: '100 Pitt St, Cornwall, ON',
          dateYmd: '2026-12-28',
          startTime: '09:00',
          endTime: '11:00',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
        v2: {
          clientId: 'diane',
          siteId: 's2',
          clientName: 'Diane Lafleur',
          siteName: 'Maison Lafleur',
          address: '120 Pitt St, Cornwall, ON',
          dateYmd: '2026-12-28',
          startTime: '11:15',
          endTime: '13:15',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
      },
    })

    const res = await handleReportVisitRunningLate(
      brendaAuth,
      { visitId: 'v1', extraMinutes: 15 },
      db,
      { now, notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )

    expect(res.outcome).toBe('auto_apply')
    expect(res.status).toBe('pending_undo')
    expect(res.cascadeId).toBeTruthy()
    expect(collections.visits.get('v2')?.startTime).toBe('11:30')
    expect(collections.visits.get('v2')?.originalStartTime).toBe('11:15')
    // Cleaner notified immediately in FR; client NOT notified yet (held in undo window)
    expect(sendSmsImpl).toHaveBeenCalledTimes(1)

    // Lauren clicks Undo within 3-min window -> reverts v2 and cancels client SMS
    const undoRes = await handleUndoShiftCascade(
      ownerAuth,
      { cascadeId: res.cascadeId! },
      db,
      { now: new Date(now.getTime() + 60_000), notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )
    expect(undoRes.revertedCount).toBe(1)
    expect(undoRes.clientSmsCancelled).toBe(true)
    expect(collections.visits.get('v2')?.startTime).toBe('11:15')
    expect(collections.visits.get('v2')?.originalStartTime).toBeNull()

    // Subsequent sweep sees status=undone -> sends zero client SMS
    const sweep = await runShiftOverrunSweep(db, {
      now: new Date(now.getTime() + 5 * 60_000),
      notifyDeps: { sendSmsImpl, sendEmailImpl },
    })
    expect(sweep.dispatchedCascades).toBe(0)
    expect(sweep.clientNotifiedCount).toBe(0)
  })

  it('dispatches deferred FR client SMS after Undo window expires and handles propose_only approval + dismiss', async () => {
    const sendSmsImpl = vi.fn(async () => undefined)
    const sendEmailImpl = vi.fn(async () => undefined)
    const now = new Date('2026-12-28T16:00:00Z')

    const { db, collections } = createMockDb({
      policy: { autoShiftMode: 'hybrid_auto', autoShiftUndoWindowMinutes: 3 },
      staff: {
        brenda: { firstName: 'Brenda', preferences: { language: 'fr' } },
      },
      clients: {
        diane: { language: 'fr', email: 'diane@example.ca', phone: '+16135550199', smsConsent: true },
      },
      visits: {
        v1: {
          clientId: 'c1',
          siteId: 's1',
          clientName: 'Client A',
          siteName: 'Site A',
          dateYmd: '2026-12-28',
          startTime: '09:00',
          endTime: '11:00',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
        v2: {
          clientId: 'diane',
          siteId: 's2',
          clientName: 'Diane Lafleur',
          siteName: 'Maison Lafleur',
          dateYmd: '2026-12-28',
          startTime: '11:15',
          endTime: '13:15',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
      },
    })

    const res = await handleReportVisitRunningLate(
      brendaAuth,
      { visitId: 'v1', extraMinutes: 15 },
      db,
      { now, notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )
    expect(res.status).toBe('pending_undo')

    // After 4 min, scheduled sweep dispatches FR client SMS
    const sweep = await runShiftOverrunSweep(db, {
      now: new Date(now.getTime() + 4 * 60_000),
      notifyDeps: { sendSmsImpl, sendEmailImpl },
    })
    expect(sweep.dispatchedCascades).toBe(1)
    expect(sweep.clientNotifiedCount).toBe(1)
    expect(collections.shiftCascades.get(res.cascadeId!)?.status).toBe('applied')
    expect(collections.visits.get('v2')?.clientDelayNotifiedAt).toBeTruthy()
    expect(sendSmsImpl).toHaveBeenCalledWith('+16135550199', expect.stringContaining('11:30'))

    // Propose-only test: approve & dismiss
    collections.settings.set('policy', { autoShiftMode: 'propose_only' })
    collections.visits.set('v2', {
      ...collections.visits.get('v2')!,
      startTime: '11:15',
      endTime: '13:15',
      originalStartTime: null,
      cumulativeShiftMinutes: 0,
    })
    const prop = await handleReportVisitRunningLate(
      brendaAuth,
      { visitId: 'v1', extraMinutes: 30 },
      db,
      { now, notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )
    expect(prop.status).toBe('proposed')
    expect(collections.visits.get('v2')?.startTime).toBe('11:15') // unchanged until approved

    const approved = await handleApproveShiftCascade(
      ownerAuth,
      { cascadeId: prop.cascadeId! },
      db,
      { now, notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )
    expect(approved.appliedCount).toBe(1)
    expect(collections.visits.get('v2')?.startTime).toBe('11:45')

    const dismissed = await handleDismissShiftCascade(ownerAuth, { cascadeId: prop.cascadeId! }, db)
    expect(dismissed.status).toBe('dismissed')
  })

  it('alerts on unconfirmed overrun past grace period WITHOUT silently shifting downstream visits', async () => {
    const sendSmsImpl = vi.fn(async () => undefined)
    const sendEmailImpl = vi.fn(async () => undefined)
    // 2026-12-28 11:15 EST = 16:15 UTC (15 min past v1's 11:00 endTime)
    const now = new Date('2026-12-28T16:15:00Z')

    const { db, collections } = createMockDb({
      policy: { autoShiftMode: 'hybrid_auto' },
      staff: {
        brenda: {
          firstName: 'Brenda',
          email: 'brenda@freshnestco.ca',
          phone: '+16135550101',
          smsConsent: true,
          preferences: { language: 'fr' },
        },
      },
      timesheets: {
        'brenda_native_v1': { visitKey: 'native:v1', status: 'open' },
      },
      visits: {
        v1: {
          clientId: 'c1',
          siteId: 's1',
          clientName: 'Client A',
          siteName: 'Site A',
          dateYmd: '2026-12-28',
          startTime: '09:00',
          endTime: '11:00',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
        v2: {
          clientId: 'c2',
          siteId: 's2',
          clientName: 'Client B',
          siteName: 'Site B',
          dateYmd: '2026-12-28',
          startTime: '11:15',
          endTime: '13:15',
          durationMinutes: 120,
          status: 'published',
          assignedUids: ['brenda'],
          rev: 1,
        },
      },
    })

    const sweep = await runShiftOverrunSweep(db, { now, notifyDeps: { sendSmsImpl, sendEmailImpl } })
    expect(sweep.overrunAlerts).toBe(1)
    // v2 was NOT silently shifted!
    expect(collections.visits.get('v2')?.startTime).toBe('11:15')
    // Escalated unconfirmed_overrun doc created & Brenda prompted in FR
    const cascades = [...collections.shiftCascades.values()]
    expect(cascades[0]).toMatchObject({
      sourceVisitId: 'v1',
      trigger: 'unconfirmed_overrun',
      status: 'escalated',
    })
    expect(sendSmsImpl).toHaveBeenCalledWith('+16135550101', expect.stringContaining('Site A'))
  })
})
