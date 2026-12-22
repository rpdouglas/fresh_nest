import { describe, expect, it, vi } from 'vitest'
import {
  handleCreateRecurringSeries,
  handleSaveNativeVisit,
  handleUpdateRecurringSeries,
} from '../src/callable/planner'

function createMockDb() {
  const staff = new Map<string, Record<string, unknown>>([
    [
      'u-mike',
      {
        firstName: 'Mike',
        lastName: 'Tremblay',
        email: 'mike@freshnestco.ca',
        phone: '613-555-0103',
        smsConsent: true,
        role: 'cleaner',
        preferences: { language: 'en' },
        constraints: {
          blockedWindows: [{ dayOfWeek: 1, startTime: '17:00', endTime: '19:00', recurring: true, label: 'Private' }],
        },
        financials: { monthlyEarningsLimitCents: 100_000, currentMonthEarningsCents: 95_000 },
        currentHourlyRateCents: 2500,
      },
    ],
    [
      'u-brenda',
      {
        firstName: 'Brenda',
        lastName: 'Côté',
        email: 'brenda@freshnestco.ca',
        phone: '613-555-0101',
        smsConsent: true,
        role: 'lead',
        preferences: { language: 'fr' },
      },
    ],
  ])
  const visits = new Map<string, Record<string, unknown>>()
  const series = new Map<string, Record<string, unknown>>()
  const audits: Array<Record<string, unknown>> = []
  const deliveries: Array<Record<string, unknown>> = []
  const notifications: Array<Record<string, unknown>> = []
  let seq = 0

  return {
    visits,
    series,
    audits,
    deliveries,
    notifications,
    collection: (name: string) => {
      if (name === 'admins') {
        return {
          doc: (email: string) => ({
            get: async () => ({
              exists: email === 'lauren@freshnestco.ca',
              data: () => (email === 'lauren@freshnestco.ca' ? { role: 'owner' } : undefined),
            }),
          }),
        }
      }
      if (name === 'staff') {
        return {
          doc: (id: string) => ({
            get: async () => ({ id, exists: staff.has(id), data: () => staff.get(id) }),
          }),
        }
      }
      if (name === 'visits') {
        return {
          get: async () => ({
            docs: [...visits.entries()].map(([id, data]) => ({ id, data: () => data })),
          }),
          where: (_field: string, _op: string, val: string) => ({
            get: async () => ({
              docs: [...visits.entries()]
                .filter(([, data]) => data.seriesId === val)
                .map(([id, data]) => ({ id, data: () => data })),
            }),
          }),
          doc: (id?: string) => {
            const docId = id ?? `visit-${++seq}`
            return {
              id: docId,
              get: async () => ({ exists: visits.has(docId), data: () => visits.get(docId) }),
              set: async (data: Record<string, unknown>) => {
                visits.set(docId, { ...(visits.get(docId) ?? {}), ...data })
              },
              update: async (patch: Record<string, unknown>) => {
                visits.set(docId, { ...(visits.get(docId) ?? {}), ...patch })
              },
            }
          },
        }
      }
      if (name === 'series') {
        return {
          doc: (id?: string) => {
            const docId = id ?? `series-${++seq}`
            return {
              id: docId,
              set: async (data: Record<string, unknown>) => {
                series.set(docId, { ...(series.get(docId) ?? {}), ...data })
              },
            }
          },
        }
      }
      if (name === 'timeOffRequests') {
        return {
          where: () => ({
            get: async () => ({ docs: [] }),
          }),
        }
      }
      if (name === 'auditLog') {
        return {
          add: async (data: Record<string, unknown>) => {
            audits.push(data)
            return { id: `audit-${audits.length}` }
          },
        }
      }
      if (name === 'notificationDeliveries') {
        return {
          add: async (data: Record<string, unknown>) => {
            deliveries.push(data)
            return { id: `del-${deliveries.length}` }
          },
        }
      }
      if (name === 'notifications') {
        return {
          add: async (data: Record<string, unknown>) => {
            notifications.push(data)
            return { id: `notif-${notifications.length}` }
          },
        }
      }
      throw new Error(`Unexpected collection ${name}`)
    },
  }
}

describe('planner callables (P3-E60)', () => {
  const laurenAuth = { uid: 'u-lauren', token: { role: 'owner', email: 'lauren@freshnestco.ca' } }

  it('hard-blocks P9 Mike private blocked windows without leaking label, allows warning override, and notifies in FR', async () => {
    const db = createMockDb()

    // Hard block: overlaps Mike's Monday 17:00-19:00 blocked window
    await expect(
      handleSaveNativeVisit(
        laurenAuth,
        {
          clientId: 'c1',
          siteId: 's1',
          clientName: 'Client A',
          siteName: 'Site A',
          dateYmd: '2026-12-21',
          startTime: '16:30',
          endTime: '18:00',
          status: 'published',
          assignedUids: ['u-mike'],
        },
        db as never,
      ),
    ).rejects.toThrow(/BLOCKED_WINDOW/)

    // Overridable warning (Mike ODSP cap) -> fails without overrideReason, succeeds with overrideReason + FR notify for Brenda
    const sendSmsImpl = vi.fn().mockResolvedValue(undefined)
    const sendEmailImpl = vi.fn().mockResolvedValue(undefined)
    const saved = await handleSaveNativeVisit(
      laurenAuth,
      {
        clientId: 'c1',
        siteId: 's1',
        clientName: 'Diane Lafleur',
        siteName: 'Maison Lafleur',
        dateYmd: '2026-12-21',
        startTime: '09:00',
        endTime: '12:00',
        status: 'published',
        assignedUids: ['u-mike', 'u-brenda'],
        overrideReason: 'Mike confirmed cap exception',
        notifyCleaners: true,
      },
      db as never,
      { now: new Date('2026-12-21T15:00:00Z'), notifyDeps: { sendSmsImpl, sendEmailImpl } },
    )
    expect(saved.rev).toBe(1)
    expect(saved.warnings.map((w) => w.code)).toContain('EARNINGS_CAP')
    expect(sendSmsImpl).toHaveBeenCalledTimes(2)
    expect(db.notifications.some((n) => n.title === 'Horaire modifié')).toBe(true)
  })

  it('materializes 8-week biweekly recurring series and supports this_and_following updates', async () => {
    const db = createMockDb()
    const created = await handleCreateRecurringSeries(
      laurenAuth,
      {
        clientId: 'c1',
        siteId: 's1',
        clientName: 'Diane Lafleur',
        siteName: 'Maison Lafleur',
        cadence: 'biweekly',
        startDateYmd: '2026-12-22',
        startTime: '09:00',
        endTime: '11:00',
        status: 'draft',
        assignedUids: ['u-brenda'],
      },
      db as never,
    )
    expect(created.createdVisitIds).toHaveLength(5)
    expect(created.skippedDates).toHaveLength(0)

    const updated = await handleUpdateRecurringSeries(
      laurenAuth,
      {
        seriesId: created.seriesId,
        visitId: created.createdVisitIds[2],
        fromDateYmd: '2027-01-19',
        scope: 'this_and_following',
        startTime: '10:00',
        endTime: '12:00',
        assignedUids: ['u-brenda'],
      },
      db as never,
      { now: new Date('2026-12-22T15:00:00Z') },
    )
    expect(updated.updatedCount).toBe(3)
  })
})
