import { describe, expect, it, vi } from 'vitest'
import {
  handleCancelMyTimeOffRequest,
  handleRequestTimeOff,
  handleReviewTimeOffRequest,
  handleSaveMyWeeklyAvailability,
} from '../src/callable/timeOff'

function createMockDb() {
  const staff = new Map<string, Record<string, unknown>>([
    [
      'u-sylvie',
      {
        firstName: 'Sylvie',
        lastName: 'Pilon',
        email: 'sylvie@freshnestco.ca',
        phone: '613-555-0102',
        smsConsent: true,
        preferences: { language: 'fr' },
      },
    ],
  ])
  const requests = new Map<string, Record<string, unknown>>()
  const audits: Array<Record<string, unknown>> = []
  const deliveries: Array<Record<string, unknown>> = []
  const notifications: Array<Record<string, unknown>> = []
  let seq = 0

  return {
    staff,
    requests,
    audits,
    deliveries,
    notifications,
    collection: (name: string) => {
      if (name === 'staff') {
        return {
          doc: (id: string) => ({
            get: async () => ({ exists: staff.has(id), data: () => staff.get(id) }),
            set: async (data: Record<string, unknown>) => {
              staff.set(id, { ...(staff.get(id) ?? {}), ...data })
            },
          }),
        }
      }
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
      if (name === 'timeOffRequests') {
        return {
          doc: (id?: string) => {
            const docId = id ?? `req-${++seq}`
            return {
              id: docId,
              get: async () => ({ exists: requests.has(docId), data: () => requests.get(docId) }),
              set: async (data: Record<string, unknown>) => {
                requests.set(docId, data)
              },
              update: async (patch: Record<string, unknown>) => {
                requests.set(docId, { ...(requests.get(docId) ?? {}), ...patch })
              },
            }
          },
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

describe('timeOff & availability callables (P3-E59)', () => {
  it('saves cleaner weekly availability, submits time-off, and notifies cleaner in FR on office approval', async () => {
    const db = createMockDb()
    const sylvieAuth = { uid: 'u-sylvie', token: { role: 'staff', email: 'sylvie@freshnestco.ca' } }
    const laurenAuth = { uid: 'u-lauren', token: { role: 'owner', email: 'lauren@freshnestco.ca' } }

    const avail = await handleSaveMyWeeklyAvailability(
      sylvieAuth,
      {
        availability: [
          { dayOfWeek: 1, state: 'preferred' },
          { dayOfWeek: 2, state: 'available' },
          { dayOfWeek: 6, state: 'unavailable' },
        ],
      },
      db as never,
    )
    expect(avail).toEqual({ saved: true, days: 3 })

    const req = await handleRequestTimeOff(
      sylvieAuth,
      {
        startDateYmd: '2026-12-28',
        endDateYmd: '2026-12-29',
        leaveType: 'family_responsibility',
        note: 'Rendez-vous familial',
      },
      db as never,
    )
    expect(req.status).toBe('pending')

    const sendSmsImpl = vi.fn().mockResolvedValue(undefined)
    const sendEmailImpl = vi.fn().mockResolvedValue(undefined)
    const reviewed = await handleReviewTimeOffRequest(
      laurenAuth,
      { requestId: req.id, decision: 'approved', officeNote: 'Bon congé!' },
      db as never,
      { now: new Date('2026-12-21T15:00:00Z'), sendSmsImpl, sendEmailImpl },
    )
    expect(reviewed.status).toBe('approved')
    expect(sendSmsImpl).toHaveBeenCalledTimes(1)
    expect(sendEmailImpl).toHaveBeenCalledTimes(1)
    expect(db.notifications[0]?.title).toBe('Congé approuvé')
  })

  it('allows cleaner to cancel own pending request and blocks cancelling someone else', async () => {
    const db = createMockDb()
    const sylvieAuth = { uid: 'u-sylvie', token: { role: 'staff', email: 'sylvie@freshnestco.ca' } }
    const mikeAuth = { uid: 'u-mike', token: { role: 'staff', email: 'mike@freshnestco.ca' } }

    const req = await handleRequestTimeOff(
      sylvieAuth,
      { startDateYmd: '2026-12-30', endDateYmd: '2026-12-30', leaveType: 'personal' },
      db as never,
    )

    await expect(
      handleCancelMyTimeOffRequest(mikeAuth, { requestId: req.id }, db as never),
    ).rejects.toThrow(/own requests/i)

    const cancelled = await handleCancelMyTimeOffRequest(
      sylvieAuth,
      { requestId: req.id },
      db as never,
    )
    expect(cancelled.status).toBe('cancelled')
  })
})
