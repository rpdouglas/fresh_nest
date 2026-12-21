import { describe, expect, it } from 'vitest'
import {
  deterministicCameloClientDocId,
  deterministicCameloSiteDocId,
  planCameloMasterImport,
  resolveEffectiveRate,
  resolveHourlyRateCents,
  upsertEffectiveRate,
  type ClientRecord,
  type SiteRecord,
  type StaffPayRateRecord,
} from './masterRecords'

describe('P3-E56 effective-dated pay & billing rate helpers', () => {
  it('upserts rates in ascending effectiveFrom order and resolves historical vs current dates accurately', () => {
    let history: StaffPayRateRecord[] = []
    history = upsertEffectiveRate(history, {
      effectiveFrom: '2026-01-01',
      hourlyRateCents: 2100,
      setAt: 't1',
      setBy: 'lauren@freshnestco.ca',
      reason: 'Initial rate',
    })
    history = upsertEffectiveRate(history, {
      effectiveFrom: '2026-07-01',
      hourlyRateCents: 2350,
      setAt: 't2',
      setBy: 'lauren@freshnestco.ca',
      reason: 'Annual raise',
    })
    // Same-day correction replaces existing entry for that effectiveFrom
    history = upsertEffectiveRate(history, {
      effectiveFrom: '2026-07-01',
      hourlyRateCents: 2400,
      setAt: 't3',
      setBy: 'lauren@freshnestco.ca',
      reason: 'Adjusted raise',
    })

    expect(history).toHaveLength(2)
    expect(resolveEffectiveRate(history, '2025-12-31')).toBeNull()
    expect(resolveHourlyRateCents(history, '2026-06-30')).toBe(2100)
    expect(resolveHourlyRateCents(history, '2026-07-01')).toBe(2400)
    expect(resolveHourlyRateCents(history, '2026-12-21')).toBe(2400)
    expect(resolveHourlyRateCents(history)).toBe(2400)
  })
})

describe('P3-E56 planCameloMasterImport (idempotent matcher)', () => {
  it('creates missing clients/sites, links staff by email, and produces zero diffs on second run', () => {
    const cameloClients = [
      { id: 'c-1', name: 'Cedar Lodge', email: 'host@cedar.ca', phoneNumber: '613-555-0100' },
    ]
    const cameloSites = [
      {
        id: 's-1',
        name: 'Cedar Lodge Main',
        address: '100 River Rd, Cornwall ON',
        note: 'Park in driveway',
        geoLat: 45.02,
        geoLong: -74.73,
        clientId: 'c-1',
      },
    ]
    const cameloUsers = [
      { id: 'u-1', name: 'Brenda Cote', email: 'Brenda@FreshNestCo.ca', state: 'ACTIVE' },
      { id: 'u-2', name: 'Unmapped Person', email: 'ghost@example.com', state: 'ACTIVE' },
      { id: 'u-3', name: 'Inactive Person', email: 'old@example.com', state: 'INACTIVE' },
    ]

    const first = planCameloMasterImport({
      cameloClients,
      cameloSites,
      cameloUsers,
      existingClients: [],
      existingSites: [],
      existingStaff: [{ uid: 'staff-brenda', email: 'brenda@freshnestco.ca', cameloEmployeeId: null }],
    })

    expect(first.summary).toEqual({
      clientsToCreate: 1,
      clientsToUpdate: 0,
      clientsUnchanged: 0,
      sitesToCreate: 1,
      sitesToUpdate: 0,
      sitesUnchanged: 0,
      staffToLink: 1,
      staffAlreadyLinked: 0,
      staffUnmatched: 1,
      conflicts: 0,
    })

    const existingClients: ClientRecord[] = [
      {
        id: deterministicCameloClientDocId('c-1'),
        name: 'Cedar Lodge',
        email: 'host@cedar.ca',
        phone: '613-555-0100',
        language: 'en',
        billingEmail: 'host@cedar.ca',
        payerName: null,
        cameloClientId: 'c-1',
        legacyClientKey: 'Cedar Lodge',
        billingRateHistory: [],
        active: true,
        rev: 1,
      },
    ]
    const existingSites: SiteRecord[] = [
      {
        id: deterministicCameloSiteDocId('s-1'),
        clientId: deterministicCameloClientDocId('c-1'),
        name: 'Cedar Lodge Main',
        address: '100 River Rd, Cornwall ON',
        geoLat: 45.02,
        geoLong: -74.73,
        geoSource: 'camelo',
        cameloSiteId: 's-1',
        generalNotes: 'Manually edited general note',
        active: true,
        rev: 2,
      },
    ]

    // Second run is 100% idempotent and preserves manually edited generalNotes
    const second = planCameloMasterImport({
      cameloClients,
      cameloSites,
      cameloUsers,
      existingClients,
      existingSites,
      existingStaff: [{ uid: 'staff-brenda', email: 'brenda@freshnestco.ca', cameloEmployeeId: 'u-1' }],
    })

    expect(second.summary).toEqual({
      clientsToCreate: 0,
      clientsToUpdate: 0,
      clientsUnchanged: 1,
      sitesToCreate: 0,
      sitesToUpdate: 0,
      sitesUnchanged: 1,
      staffToLink: 0,
      staffAlreadyLinked: 1,
      staffUnmatched: 1,
      conflicts: 0,
    })
  })
})
