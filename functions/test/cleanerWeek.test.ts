import { describe, expect, it, vi } from 'vitest'
import { handleGetMyCleanerWeek } from '../src/callable/cleanerWeek'

function createMockDb(seed: {
  staff?: Record<string, Record<string, unknown>>
  sites?: Record<string, Record<string, unknown>>
  siteAccess?: Record<string, Record<string, unknown>>
  visits?: Array<{ id: string; data: Record<string, unknown> }>
  timeEvents?: Array<{ id: string; data: Record<string, unknown> }>
  visitPhotos?: Array<{ id: string; data: Record<string, unknown> }>
}) {
  return {
    collection: (name: string) => {
      if (name === 'staff') {
        return {
          doc: (id: string) => ({
            get: async () => ({
              exists: Boolean(seed.staff?.[id]),
              data: () => seed.staff?.[id],
            }),
          }),
        }
      }
      if (name === 'sites') {
        return {
          get: async () => ({
            docs: Object.entries(seed.sites ?? {}).map(([id, data]) => ({ id, data: () => data })),
          }),
          doc: (id: string) => ({
            collection: (sub: string) => ({
              doc: (subId: string) => ({
                get: async () => {
                  const hit = sub === 'private' && subId === 'access' ? seed.siteAccess?.[id] : undefined
                  return { exists: Boolean(hit), data: () => hit }
                },
              }),
            }),
          }),
        }
      }
      if (name === 'timeEvents') {
        return {
          where: () => ({
            get: async () => ({
              docs: (seed.timeEvents ?? []).map((e) => ({ id: e.id, data: () => e.data })),
            }),
          }),
        }
      }
      if (name === 'visitPhotos') {
        return {
          where: () => ({
            get: async () => ({
              docs: (seed.visitPhotos ?? []).map((p) => ({ id: p.id, data: () => p.data })),
            }),
          }),
        }
      }
      if (name === 'visits') {
        return {
          where: () => ({
            get: async () => ({
              docs: (seed.visits ?? []).map((v) => ({ id: v.id, data: () => v.data })),
            }),
          }),
        }
      }
      throw new Error(`Unexpected collection ${name}`)
    },
  }
}

describe('getMyCleanerWeek callable (P3-E58)', () => {
  it('enriches Camelo shifts with native site data and reveals private access ONLY for today/tomorrow', async () => {
    const db = createMockDb({
      staff: { 'uid-brenda': { cameloEmployeeId: 'cam-u-1' } },
      sites: {
        'site-1': {
          cameloSiteId: 'cam-js-1',
          name: 'Lafleur Home',
          address: '123 Pitt St, Cornwall ON',
          geoLat: 45.0213,
          geoLong: -74.7303,
          generalNotes: 'Eco products only',
        },
      },
      siteAccess: {
        'site-1': { doorCode: '4829#', alarmCode: null, lockboxNote: 'Side porch', keyLocation: null },
      },
      timeEvents: [
        {
          id: 'uid-brenda_ev1',
          data: {
            uid: 'uid-brenda',
            visitKey: 'camelo:shift-today',
            source: 'camelo',
            eventType: 'arrive',
            clientEventId: 'ev1',
            deviceAtMs: Date.parse('2026-12-21T14:00:00Z'),
            serverAt: { toMillis: () => Date.parse('2026-12-21T14:00:05Z') },
            geofenceFlagged: false,
          },
        },
      ],
      visitPhotos: [
        { id: 'p1', data: { uid: 'uid-brenda', visitKey: 'camelo:shift-today' } },
      ],
    })

    const fetchShifts = vi.fn().mockResolvedValue([
      {
        id: 'shift-today',
        state: 'PUBLISHED',
        startTime: '2026-12-21T14:00:00.000Z', // Mon Dec 21 (today)
        endTime: '2026-12-21T16:00:00.000Z',
        note: 'Focus on kitchen',
        client: { id: 'c1', name: 'Diane Lafleur' },
        jobSite: { id: 'cam-js-1', name: 'Lafleur', address: '123 Pitt St', note: null, geoLat: null, geoLong: null },
        group: { name: 'Residential' },
        assignee: { id: 'cam-u-1' },
        shiftPartners: [{ assignee: { name: 'Sylvie Pilon' } }],
      },
      {
        id: 'shift-later',
        state: 'PUBLISHED',
        startTime: '2026-12-24T14:00:00.000Z', // Thu Dec 24 (>1 day away)
        endTime: '2026-12-24T16:00:00.000Z',
        note: null,
        client: { id: 'c1', name: 'Diane Lafleur' },
        jobSite: { id: 'cam-js-1', name: 'Lafleur', address: '123 Pitt St', note: null, geoLat: null, geoLong: null },
        group: { name: 'Residential' },
        assignee: { id: 'cam-u-1' },
        shiftPartners: [],
      },
      {
        id: 'shift-draft',
        state: 'DRAFT', // must be filtered out
        startTime: '2026-12-21T18:00:00.000Z',
        endTime: '2026-12-21T20:00:00.000Z',
        note: null,
        client: { id: 'c2', name: 'Hidden Draft' },
        jobSite: null,
        group: { name: 'Residential' },
        assignee: { id: 'cam-u-1' },
        shiftPartners: [],
      },
    ])

    const res = await handleGetMyCleanerWeek(
      { uid: 'uid-brenda', token: { role: 'staff', email: 'brenda@freshnestco.ca' } },
      { anchorYmd: '2026-12-21' },
      { db: db as never, now: new Date('2026-12-21T13:00:00Z'), cameloToken: 'tok', fetchShifts },
    )

    expect(res.linkedToCamelo).toBe(true)
    expect(res.shifts).toHaveLength(2)

    // Today's shift has private access codes, teammates, timeEvents, and photoCount
    const todayShift = res.shifts[0]
    expect(todayShift.visitKey).toBe('camelo:shift-today')
    expect(todayShift.accessWindowOpen).toBe(true)
    expect(todayShift.accessNotes?.doorCode).toBe('4829#')
    expect(todayShift.teammates).toEqual(['Sylvie Pilon'])
    expect(todayShift.events).toHaveLength(1)
    expect(todayShift.photoCount).toBe(1)

    // Thursday's shift (>1 day away) MUST NOT expose door/alarm codes
    const laterShift = res.shifts[1]
    expect(laterShift.visitKey).toBe('camelo:shift-later')
    expect(laterShift.accessWindowOpen).toBe(false)
    expect(laterShift.accessNotes).toBeNull()
  })

  it('merges assigned published native visits and deduplicates synced Camelo shifts', async () => {
    const db = createMockDb({
      staff: { 'uid-brenda': { cameloEmployeeId: 'cam-u-1' } },
      sites: {
        'site-1': {
          cameloSiteId: 'cam-js-1',
          name: 'Lafleur Home',
          address: '123 Pitt St, Cornwall ON',
          geoLat: 45.0213,
          geoLong: -74.7303,
          generalNotes: 'Eco products only',
        },
      },
      siteAccess: {
        'site-1': { doorCode: '4829#', alarmCode: null, lockboxNote: null, keyLocation: null },
      },
      visits: [
        {
          id: 'v-native-1',
          data: {
            siteId: 'site-1',
            clientName: 'Diane Lafleur',
            siteName: 'Lafleur Home',
            address: '123 Pitt St, Cornwall ON',
            dateYmd: '2026-12-21',
            startTime: '09:00',
            endTime: '11:00',
            status: 'published',
            assignedUids: ['uid-brenda'],
            cameloSync: { status: 'synced', cameloShiftIds: ['shift-dup'] },
          },
        },
      ],
    })

    const fetchShifts = vi.fn().mockResolvedValue([
      {
        id: 'shift-dup',
        state: 'PUBLISHED',
        startTime: '2026-12-21T14:00:00.000Z',
        endTime: '2026-12-21T16:00:00.000Z',
        note: null,
        client: { id: 'c1', name: 'Diane Lafleur' },
        jobSite: { id: 'cam-js-1', name: 'Lafleur', address: '123 Pitt St', note: null, geoLat: null, geoLong: null },
        group: { name: 'Residential' },
        assignee: { id: 'cam-u-1' },
        shiftPartners: [],
      },
    ])

    const res = await handleGetMyCleanerWeek(
      { uid: 'uid-brenda', token: { role: 'staff', email: 'brenda@freshnestco.ca' } },
      { anchorYmd: '2026-12-21' },
      { db: db as never, now: new Date('2026-12-21T13:00:00Z'), cameloToken: 'tok', fetchShifts },
    )

    expect(res.shifts).toHaveLength(1)
    expect(res.shifts[0].visitKey).toBe('native:v-native-1')
    expect(res.shifts[0].source).toBe('native')
    expect(res.shifts[0].accessNotes?.doorCode).toBe('4829#')
  })

  it('rejects unauthenticated or non-staff callers', async () => {
    const db = createMockDb({})
    await expect(
      handleGetMyCleanerWeek(undefined, {}, { db: db as never }),
    ).rejects.toThrow(/sign in/i)

    await expect(
      handleGetMyCleanerWeek({ uid: 'c1', token: { role: 'customer' } }, {}, { db: db as never }),
    ).rejects.toThrow(/schedule access/i)
  })
})
