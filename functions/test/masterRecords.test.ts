import { describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import {
  executeImportCameloMasterData,
  executeLinkStaffCameloId,
  executeSetStaffPayRate,
  executeUpsertSiteAccessNote,
} from '../src/callable/masterRecords'

function createFakeFirestore(seed: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>(Object.entries(seed))
  let autoId = 0

  const makeDocRef = (path: string) => ({
    id: path.split('/').pop()!,
    path,
    collection: (sub: string) => makeColRef(`${path}/${sub}`),
  })

  const makeColRef = (colPath: string) => ({
    doc: (id?: string) => makeDocRef(`${colPath}/${id ?? `auto-${++autoId}`}`),
    get: async () => ({
      docs: [...store.entries()]
        .filter(([p]) => {
          const rest = p.startsWith(`${colPath}/`) ? p.slice(colPath.length + 1) : null
          return rest !== null && !rest.includes('/')
        })
        .map(([p, data]) => ({ id: p.slice(colPath.length + 1), data: () => ({ ...data }) })),
    }),
    where: (field: string, op: string, value: unknown) => ({
      get: async () => ({
        docs: [...store.entries()]
          .filter(([p, data]) => {
            const rest = p.startsWith(`${colPath}/`) ? p.slice(colPath.length + 1) : null
            return rest !== null && !rest.includes('/') && op === '==' && data[field] === value
          })
          .map(([p, data]) => ({ id: p.slice(colPath.length + 1), data: () => ({ ...data }) })),
      }),
    }),
  })

  const db = {
    collection: (col: string) => makeColRef(col),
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

  const audits = () =>
    [...store.entries()].filter(([p]) => p.startsWith('auditLog/')).map(([, d]) => d)

  return { db, store, audits }
}

describe('P3-E56 PR 1 masterRecords callables', () => {
  it('upsertSiteAccessNote writes isolated sites/{id}/private/access and redacts codes in auditLog', async () => {
    const { db, store, audits } = createFakeFirestore({
      'sites/s1': { name: 'Cedar Lodge', rev: 1, deletedAt: null },
    })

    const res = await executeUpsertSiteAccessNote(
      { siteId: 's1', doorCode: '4829#', alarmCode: '9911', reason: 'Client updated alarm' },
      { db, actorEmail: 'Lauren@FreshNestCo.ca' },
    )
    expect(res).toEqual({ siteId: 's1', updated: true })
    expect(store.get('sites/s1/private/access')).toMatchObject({
      doorCode: '4829#',
      alarmCode: '9911',
      updatedBy: 'lauren@freshnestco.ca',
    })
    const log = audits()
    expect(log).toHaveLength(1)
    expect(JSON.stringify(log[0])).not.toContain('4829#')
    expect(JSON.stringify(log[0])).not.toContain('9911')
  })

  it('setStaffPayRate versions integer-cent hourly rates and preserves prior history', async () => {
    const { db, store, audits } = createFakeFirestore({
      'staff/brenda': { firstName: 'Brenda', email: 'brenda@freshnestco.ca', payRateHistory: [] },
    })

    const r1 = await executeSetStaffPayRate(
      { staffUid: 'brenda', effectiveFrom: '2026-01-01', hourlyRateCents: 2100, reason: 'Hire rate' },
      { db, actorEmail: 'lauren@freshnestco.ca', now: new Date('2026-01-01T12:00:00Z') },
    )
    expect(r1).toMatchObject({ hourlyRateCents: 2100, currentHourlyRateCents: 2100, historyCount: 1 })

    const r2 = await executeSetStaffPayRate(
      { staffUid: 'brenda', effectiveFrom: '2026-12-21', hourlyRateCents: 2350, reason: 'Annual raise' },
      { db, actorEmail: 'lauren@freshnestco.ca', now: new Date('2026-12-21T12:00:00Z') },
    )
    expect(r2).toMatchObject({ hourlyRateCents: 2350, currentHourlyRateCents: 2350, historyCount: 2 })
    expect(store.get('staff/brenda')).toMatchObject({ currentHourlyRateCents: 2350 })
    expect(audits()).toHaveLength(2)
  })

  it('linkStaffCameloId blocks duplicate cameloEmployeeId across two staff docs', async () => {
    const { db } = createFakeFirestore({
      'staff/u1': { email: 'u1@freshnestco.ca', cameloEmployeeId: 'cam-10' },
      'staff/u2': { email: 'u2@freshnestco.ca', cameloEmployeeId: null },
    })

    await expect(
      executeLinkStaffCameloId(
        { staffUid: 'u2', cameloEmployeeId: 'cam-10' },
        { db, actorEmail: 'ryan@freshnestco.ca' },
      ),
    ).rejects.toMatchObject({ code: 'already-exists' })
  })

  it('importCameloMasterData supports dryRun preview, idempotent live import, and never overwrites private/access or payRateHistory', async () => {
    const { db, store } = createFakeFirestore({
      'staff/brenda': {
        email: 'brenda@freshnestco.ca',
        cameloEmployeeId: null,
        currentHourlyRateCents: 2350,
        payRateHistory: [{ effectiveFrom: '2026-12-21', hourlyRateCents: 2350, setBy: 'lauren@freshnestco.ca', reason: null }],
      },
    })

    const camelo = {
      listClients: async () => [{ id: 'c1', name: 'Cedar Lodge', email: 'host@cedar.ca', phoneNumber: '613-555-0100' }],
      listJobSites: async () => [
        {
          id: 's1',
          name: 'Cedar Lodge',
          address: '100 River Rd, Cornwall ON',
          note: 'Side door',
          geoLat: 45.02,
          geoLong: -74.73,
          clientId: 'c1',
        },
      ],
      listUsers: async () => [{ id: 'u1', name: 'Brenda', email: 'brenda@freshnestco.ca', state: 'ACTIVE' }],
    }

    // 1. Dry run makes zero writes
    const dry = await executeImportCameloMasterData({ dryRun: true }, { db, actorEmail: 'lauren@freshnestco.ca', camelo })
    expect(dry.dryRun).toBe(true)
    expect(dry.summary.clientsToCreate).toBe(1)
    expect(dry.summary.sitesToCreate).toBe(1)
    expect(dry.summary.staffToLink).toBe(1)
    expect(store.has('clients/camelo-c-c1')).toBe(false)

    // 2. First live run creates client + site + links Brenda
    const live1 = await executeImportCameloMasterData({ dryRun: false }, { db, actorEmail: 'lauren@freshnestco.ca', camelo })
    expect(live1.applied).toEqual({
      clientsCreated: 1,
      clientsUpdated: 0,
      sitesCreated: 1,
      sitesUpdated: 0,
      staffLinked: 1,
    })

    // Save private access code on imported site
    await executeUpsertSiteAccessNote({ siteId: 'camelo-s-s1', alarmCode: '1234' }, { db, actorEmail: 'lauren@freshnestco.ca' })

    // 3. Second live run is 100% idempotent (zero writes) and preserves private/access + payRateHistory
    const live2 = await executeImportCameloMasterData({ dryRun: false }, { db, actorEmail: 'lauren@freshnestco.ca', camelo })
    expect(live2.applied).toEqual({
      clientsCreated: 0,
      clientsUpdated: 0,
      sitesCreated: 0,
      sitesUpdated: 0,
      staffLinked: 0,
    })
    expect(store.get('sites/camelo-s-s1/private/access')).toMatchObject({ alarmCode: '1234' })
    expect(store.get('staff/brenda')).toMatchObject({ currentHourlyRateCents: 2350, cameloEmployeeId: 'u1' })
  })
})
