import { describe, expect, it } from 'vitest'
import { handleRecordTimeEvent } from '../src/callable/timeClock'

function createMockDb(sites: Record<string, { geoLat?: number; geoLong?: number }> = {}) {
  const store = new Map<string, Record<string, unknown>>()
  const timesheets = new Map<string, Record<string, unknown>>()
  return {
    store,
    timesheets,
    collection: (name: string) => {
      if (name === 'sites') {
        return {
          doc: (id: string) => ({
            get: async () => ({ exists: Boolean(sites[id]), data: () => sites[id] }),
          }),
        }
      }
      if (name === 'timeEvents') {
        return {
          doc: (id: string) => ({ id }),
          where: () => ({
            where: () => ({
              get: async () => ({
                docs: [...store.entries()].map(([id, data]) => ({ id, data: () => data })),
              }),
            }),
          }),
        }
      }
      if (name === 'timesheets') {
        return {
          doc: (id: string) => ({
            set: async (data: Record<string, unknown>) => {
              timesheets.set(id, data)
            },
          }),
        }
      }
      throw new Error(`Unexpected collection ${name}`)
    },
    runTransaction: async <T>(fn: (tx: { get: (ref: { id: string }) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>; create: (ref: { id: string }, data: Record<string, unknown>) => void }) => Promise<T>) => {
      return fn({
        get: async (ref) => ({
          exists: store.has(ref.id),
          data: () => store.get(ref.id),
        }),
        create: (ref, data) => {
          store.set(ref.id, data)
        },
      })
    },
  }
}

describe('recordTimeEvent callable (P3-E58)', () => {
  it('writes append-only timeEvent with flag-only >250m geofence and is idempotent on clientEventId', async () => {
    const db = createMockDb({
      'site-1': { geoLat: 45.0213, geoLong: -74.7303 },
    })

    const payload = {
      visitKey: 'camelo:shift-1',
      source: 'camelo',
      eventType: 'arrive',
      clientEventId: 'punch_abc12345',
      deviceAtMs: Date.parse('2026-12-21T14:00:00Z'),
      lat: 45.0313, // ~1.1km away -> flagged, NOT blocked
      lng: -74.7303,
      accuracyM: 20,
      geofenceReason: 'Basement signal drift',
      siteId: 'site-1',
    }

    const first = await handleRecordTimeEvent(
      { uid: 'uid-brenda', token: { role: 'staff', email: 'brenda@freshnestco.ca' } },
      payload,
      db as never,
    )
    expect(first.idempotent).toBe(false)
    expect(first.geofenceFlagged).toBe(true)
    expect(first.geofenceDistanceM).toBeGreaterThan(1000)
    expect(db.store.size).toBe(1)

    // Offline retry with same clientEventId -> idempotent, zero duplicate docs
    const retry = await handleRecordTimeEvent(
      { uid: 'uid-brenda', token: { role: 'staff', email: 'brenda@freshnestco.ca' } },
      payload,
      db as never,
    )
    expect(retry.idempotent).toBe(true)
    expect(retry.id).toBe(first.id)
    expect(db.store.size).toBe(1)

    // P3-E59: native timesheet was derived and upserted automatically
    const derivedSheet = db.timesheets.get('uid-brenda_camelo_shift-1')
    expect(derivedSheet?.status).toBe('open')
    expect(derivedSheet?.geofenceFlagged).toBe(true)
    expect(derivedSheet?.eventCount).toBe(1)
  })

  it('rejects unauthenticated or unauthorized callers', async () => {
    const db = createMockDb()
    await expect(handleRecordTimeEvent(undefined, {}, db as never)).rejects.toThrow(/sign in/i)
    await expect(
      handleRecordTimeEvent({ uid: 'c1', token: { role: 'customer' } }, {}, db as never),
    ).rejects.toThrow(/cannot record/i)
  })
})
