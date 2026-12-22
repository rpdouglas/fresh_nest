import { describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import {
  handleClaimNativeOpenShift,
  handleListNativeOpenShifts,
  handleReleaseVisitToOpenShifts,
  handleRequestShiftHandoff,
} from '../src/callable/openShiftsNative'

function createMockDb(seed: {
  staff?: Record<string, Record<string, unknown>>
  visits?: Record<string, Record<string, unknown>>
  timeOffRequests?: Array<Record<string, unknown>>
}) {
  const staff = new Map(Object.entries(seed.staff ?? {}))
  const visits = new Map(Object.entries(seed.visits ?? {}))
  const timeOff = seed.timeOffRequests ?? []
  const auditLogs: Array<Record<string, unknown>> = []

  const makeDocRef = (col: string, id: string) => ({
    id,
    get: async () => {
      const map = col === 'staff' ? staff : visits
      const data = map.get(id)
      return { id, exists: Boolean(data), data: () => data }
    },
    update: async (patch: Record<string, unknown>) => {
      const map = col === 'visits' ? visits : staff
      map.set(id, { ...(map.get(id) ?? {}), ...patch })
    },
  })

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => makeDocRef(name, id),
      get: async () => {
        if (name === 'visits') {
          return {
            docs: [...visits.entries()].map(([id, data]) => ({ id, data: () => data })),
          }
        }
        return { docs: [] }
      },
      where: () => ({
        get: async () => ({
          docs: timeOff.map((data, idx) => ({ id: `to-${idx}`, data: () => data })),
        }),
      }),
      add: async (data: Record<string, unknown>) => {
        if (name === 'auditLog') auditLogs.push(data)
        return { id: `audit-${auditLogs.length}` }
      },
    }),
    runTransaction: async <T>(fn: (tx: {
      get: (ref: ReturnType<typeof makeDocRef>) => Promise<{ id: string; exists: boolean; data: () => unknown }>
      update: (ref: ReturnType<typeof makeDocRef>, patch: Record<string, unknown>) => void
    }) => Promise<T>) => {
      const tx = {
        get: (ref: ReturnType<typeof makeDocRef>) => ref.get(),
        update: (ref: ReturnType<typeof makeDocRef>, patch: Record<string, unknown>) => {
          const prev = visits.get(ref.id) ?? {}
          visits.set(ref.id, { ...prev, ...patch })
        },
      }
      return fn(tx)
    },
  } as unknown as Firestore

  return { db, visits, auditLogs }
}

const mikeAuth = { uid: 'mike-uid', token: { role: 'staff', email: 'mike@freshnestco.ca' } }
const carlaAuth = { uid: 'carla-uid', token: { role: 'staff', email: 'carla@freshnestco.ca' } }
const brendaAuth = { uid: 'brenda-uid', token: { role: 'staff', email: 'brenda@freshnestco.ca' } }
const managerAuth = { uid: 'ryan-uid', token: { role: 'manager', email: 'ryan@freshnestco.ca' } }

describe('openShiftsNative callables (P3-E61 PR 1)', () => {
  it('hides P9 Mike blocked windows and P7 Carla ODSP cap overages completely from listNativeOpenShifts', async () => {
    // 2026-12-22 is a Tuesday (dayOfWeek = 2)
    const { db } = createMockDb({
      staff: {
        'mike-uid': {
          firstName: 'Mike',
          constraints: {
            blockedWindows: [{ dayOfWeek: 2, startTime: '09:00', endTime: '12:00', label: 'Recovery group' }],
          },
        },
        'carla-uid': {
          firstName: 'Carla',
          currentHourlyRateCents: 2500,
          financials: {
            monthlyEarningsLimitCents: 100000, // $1000
            currentMonthEarningsCents: 97000, // $970 already earned -> 2h ($50) pushes over cap
          },
        },
        'brenda-uid': {
          firstName: 'Brenda',
          preferences: { language: 'fr' },
        },
      },
      visits: {
        'v-tue-am': {
          siteName: 'Maison Lafleur',
          address: '123 Pitt St, Cornwall, ON',
          dateYmd: '2026-12-22',
          startTime: '09:30',
          endTime: '11:30',
          durationMinutes: 120,
          status: 'published',
          assignedUids: [],
          notes: 'Standard clean',
        },
        'v-wed-pm': {
          siteName: 'Chalet Snye',
          address: '45 River Rd, Snye, QC',
          dateYmd: '2026-12-23',
          startTime: '13:00',
          endTime: '14:00',
          durationMinutes: 60,
          status: 'published',
          assignedUids: [],
          notes: null,
          releasedFromHandoff: true,
        },
      },
    })

    const now = new Date('2026-12-22T12:00:00.000Z')

    // Mike only sees Wednesday (Tuesday AM is completely hidden, not greyed)
    const mikeRes = await handleListNativeOpenShifts(mikeAuth, {}, { db, now })
    expect(mikeRes.shifts.map((s) => s.visitId)).toEqual(['v-wed-pm'])
    expect(mikeRes.shifts[0].area).toBe('Snye, QC')
    expect(mikeRes.shifts[0].isHandoff).toBe(true)

    // Carla only sees the 1h shift ($25 -> $995 <= $1000); 2h shift ($50 -> $1020) is hidden
    const carlaRes = await handleListNativeOpenShifts(carlaAuth, {}, { db, now })
    expect(carlaRes.shifts.map((s) => s.visitId)).toEqual(['v-wed-pm'])

    // Brenda sees both shifts
    const brendaRes = await handleListNativeOpenShifts(brendaAuth, {}, { db, now })
    expect(brendaRes.shifts.map((s) => s.visitId)).toEqual(['v-tue-am', 'v-wed-pm'])
  })

  it('atomically claims an open shift and rejects a second claim, then supports hand-off & office release', async () => {
    const { db, visits } = createMockDb({
      staff: {
        'brenda-uid': { firstName: 'Brenda' },
        'mike-uid': { firstName: 'Mike' },
      },
      visits: {
        'v-1': {
          siteName: 'Maison Lafleur',
          address: '123 Pitt St, Cornwall, ON',
          dateYmd: '2026-12-23',
          startTime: '09:00',
          endTime: '11:00',
          durationMinutes: 120,
          status: 'published',
          assignedUids: [],
          rev: 1,
        },
      },
    })
    const now = new Date('2026-12-22T12:00:00.000Z')

    const claimed = await handleClaimNativeOpenShift(brendaAuth, { visitId: 'v-1' }, { db, now })
    expect(claimed).toEqual({ visitId: 'v-1', claimedBy: 'brenda-uid' })
    expect(visits.get('v-1')?.assignedUids).toEqual(['brenda-uid'])

    // Second cleaner cannot double-claim
    await expect(
      handleClaimNativeOpenShift(mikeAuth, { visitId: 'v-1' }, { db, now }),
    ).rejects.toMatchObject({ code: 'already-exists' })

    // Unassigned cleaner cannot request hand-off
    await expect(
      handleRequestShiftHandoff(mikeAuth, { visitId: 'v-1', reason: 'Sick' }, { db, now }),
    ).rejects.toMatchObject({ code: 'permission-denied' })

    // Assigned cleaner (Brenda) requests hand-off
    const handoff = await handleRequestShiftHandoff(
      brendaAuth,
      { visitId: 'v-1', reason: 'Appointment came up' },
      { db, now },
    )
    expect(handoff).toEqual({ visitId: 'v-1', handoffRequestedBy: 'brenda-uid' })
    expect(visits.get('v-1')?.handoffRequestedBy).toBe('brenda-uid')

    // Manager releases visit back to Open Shifts
    const released = await handleReleaseVisitToOpenShifts(managerAuth, { visitId: 'v-1' }, { db, now })
    expect(released).toEqual({ visitId: 'v-1', released: true })
    expect(visits.get('v-1')?.assignedUids).toEqual([])
    expect(visits.get('v-1')?.handoffRequestedBy).toBeNull()
    expect(visits.get('v-1')?.releasedFromHandoff).toBe(true)
  })
})
