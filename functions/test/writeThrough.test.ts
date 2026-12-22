import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import { handlePushVisitToCamelo, handleSetWriteThroughMode } from '../src/callable/writeThrough'

function createMockDb(seed: {
  visits?: Record<string, Record<string, unknown>>
  settings?: Record<string, Record<string, unknown>>
  sites?: Record<string, Record<string, unknown>>
  staff?: Record<string, Record<string, unknown>>
}) {
  const visits = new Map(Object.entries(seed.visits ?? {}))
  const settings = new Map(Object.entries(seed.settings ?? {}))
  const sites = new Map(Object.entries(seed.sites ?? {}))
  const staff = new Map(Object.entries(seed.staff ?? {}))
  const auditLogs: Array<Record<string, unknown>> = []

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => {
          const map =
            name === 'visits'
              ? visits
              : name === 'scheduleSettings'
                ? settings
                : name === 'sites'
                  ? sites
                  : staff
          const data = map.get(id)
          return { id, exists: Boolean(data), data: () => data }
        },
        set: async (data: Record<string, unknown>) => {
          const map = name === 'scheduleSettings' ? settings : visits
          map.set(id, { ...(map.get(id) ?? {}), ...data })
        },
        update: async (patch: Record<string, unknown>) => {
          const map = name === 'visits' ? visits : settings
          map.set(id, { ...(map.get(id) ?? {}), ...patch })
        },
      }),
      add: async (data: Record<string, unknown>) => {
        if (name === 'auditLog') auditLogs.push(data)
        return { id: `audit-${auditLogs.length}` }
      },
    }),
  } as unknown as Firestore

  return { db, visits, settings, auditLogs }
}

const ownerAuth = { uid: 'owner-1', token: { role: 'owner', email: 'lauren@freshnestco.ca' } }
const managerAuth = { uid: 'mgr-1', token: { role: 'manager', email: 'ryan@freshnestco.ca' } }

describe('writeThrough callables (P3-E61 PR 1)', () => {
  it('restricts setWriteThroughMode to Owner and forces dry_run on freshnest-dev', async () => {
    const { db, settings } = createMockDb({})

    await expect(
      handleSetWriteThroughMode(managerAuth, { mode: 'dry_run' }, { db, databaseId: '(default)' }),
    ).rejects.toMatchObject({ code: 'permission-denied' })

    const devRes = await handleSetWriteThroughMode(
      ownerAuth,
      { mode: 'live' },
      { db, databaseId: 'freshnest-dev' },
    )
    expect(devRes).toEqual({
      configuredMode: 'live',
      effectiveMode: 'dry_run',
      forcedDryRun: true,
    })
    expect(settings.get('writeThrough')?.mode).toBe('live')
  })

  it('refuses pushVisitToCamelo when mode is off and never calls Camelo on freshnest-dev', async () => {
    const { db, visits } = createMockDb({
      visits: {
        'v-1': {
          status: 'published',
          siteId: 'site-1',
          dateYmd: '2026-12-22',
          startTime: '09:00',
          endTime: '11:00',
          assignedUids: ['staff-1'],
        },
      },
      settings: { writeThrough: { mode: 'off' } },
    })

    await expect(
      handlePushVisitToCamelo(managerAuth, { visitId: 'v-1' }, { db, databaseId: '(default)' }),
    ).rejects.toMatchObject({ code: 'failed-precondition' })

    // Even if configured live, freshnest-dev forces dry_run without calling Camelo
    const createShift = vi.fn()
    const { db: devDb, visits: devVisits } = createMockDb({
      visits: {
        'v-1': {
          status: 'published',
          siteId: 'site-1',
          dateYmd: '2026-12-22',
          startTime: '09:00',
          endTime: '11:00',
          assignedUids: ['staff-1'],
        },
      },
      settings: { writeThrough: { mode: 'live' } },
    })

    const res = await handlePushVisitToCamelo(
      managerAuth,
      { visitId: 'v-1' },
      { db: devDb, databaseId: 'freshnest-dev', cameloToken: 'tok', createShift, nowMs: () => 1000 },
    )
    expect(res.status).toBe('dry_run')
    expect(res.forcedDryRun).toBe(true)
    expect(createShift).not.toHaveBeenCalled()
    expect((devVisits.get('v-1')?.cameloSync as { status: string }).status).toBe('dry_run')
    expect(visits.get('v-1')?.cameloSync).toBeUndefined()
  })

  it('pushes once in live mode and stamps synced or failed without retrying', async () => {
    const createShift = vi.fn().mockResolvedValue({ id: 'cam-shift-99' })
    const { db, visits } = createMockDb({
      visits: {
        'v-1': {
          status: 'published',
          siteId: 'site-1',
          dateYmd: '2026-12-22',
          startTime: '09:00',
          endTime: '11:00',
          assignedUids: ['staff-1'],
          notes: 'Kitchen focus',
        },
      },
      settings: { writeThrough: { mode: 'live' } },
      sites: { 'site-1': { cameloSiteId: 'js-1', cameloClientId: 'cl-1' } },
      staff: { 'staff-1': { cameloEmployeeId: 'emp-1' } },
    })

    const okRes = await handlePushVisitToCamelo(
      ownerAuth,
      { visitId: 'v-1' },
      { db, databaseId: '(default)', cameloToken: 'tok', createShift, nowMs: () => 2000 },
    )
    expect(okRes).toEqual({
      visitId: 'v-1',
      status: 'synced',
      forcedDryRun: false,
      cameloShiftIds: ['cam-shift-99'],
      lastError: null,
    })
    expect(createShift).toHaveBeenCalledTimes(1)
    expect((visits.get('v-1')?.cameloSync as { cameloShiftIds: string[] }).cameloShiftIds).toEqual([
      'cam-shift-99',
    ])

    // Failure stamps failed status with error message and calls mutation only once
    const failingUpdate = vi.fn().mockRejectedValue(new Error('Camelo HTTP 500'))
    const failRes = await handlePushVisitToCamelo(
      ownerAuth,
      { visitId: 'v-1' },
      { db, databaseId: '(default)', cameloToken: 'tok', updateShift: failingUpdate, nowMs: () => 3000 },
    )
    expect(failRes.status).toBe('failed')
    expect(failRes.lastError).toBe('Camelo HTTP 500')
    expect(failingUpdate).toHaveBeenCalledTimes(1)
  })
})
