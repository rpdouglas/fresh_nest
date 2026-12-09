import { describe, expect, it } from 'vitest'
import { ALL_VIEWS, VIEW_TO_PATH, buildOfficeUrl, readOfficeLocation, resolveLegacyOfficeRedirect } from './routes'

const DEFAULTS = {
  thisWeek: '2026-10-12',
  lastPeriod: '2026-10-02',
  last7: '2026-10-08',
}

describe('office routes & legacy redirects (ADR-024)', () => {
  it('maps every Ops view to a clean root pathname', () => {
    for (const view of ALL_VIEWS) {
      expect(VIEW_TO_PATH[view]).toMatch(/^\/[a-z]+$/)
    }
    expect(VIEW_TO_PATH.dashboard).toBe('/today')
    expect(VIEW_TO_PATH.live).toBe('/live')
    expect(VIEW_TO_PATH.teams).toBe('/schedule')
    expect(VIEW_TO_PATH.capacity).toBe('/schedule')
    expect(VIEW_TO_PATH.review).toBe('/pay')
    expect(VIEW_TO_PATH.payroll).toBe('/pay')
    expect(VIEW_TO_PATH.clienthours).toBe('/billing')
    expect(VIEW_TO_PATH.invoicing).toBe('/billing')
    expect(VIEW_TO_PATH.feedback).toBe('/feedback')
    expect(VIEW_TO_PATH.attendance).toBe('/attendance')
  })

  it('builds canonical clean URLs and omits ?view= for path defaults', () => {
    expect(buildOfficeUrl({ ...DEFAULTS, weekStart: DEFAULTS.thisWeek, periodStart: DEFAULTS.lastPeriod, hoursStart: DEFAULTS.last7, view: 'dashboard' }, DEFAULTS)).toBe('/today')
    expect(buildOfficeUrl({ weekStart: DEFAULTS.thisWeek, periodStart: DEFAULTS.lastPeriod, hoursStart: DEFAULTS.last7, view: 'teams' }, DEFAULTS)).toBe('/schedule')
    expect(buildOfficeUrl({ weekStart: '2026-10-19', periodStart: DEFAULTS.lastPeriod, hoursStart: DEFAULTS.last7, view: 'staff' }, DEFAULTS)).toBe('/schedule?week=2026-10-19&view=staff')
    expect(buildOfficeUrl({ weekStart: DEFAULTS.thisWeek, periodStart: '2026-10-09', hoursStart: DEFAULTS.last7, view: 'payroll' }, DEFAULTS)).toBe('/pay?period=2026-10-09&view=payroll')
    expect(buildOfficeUrl({ weekStart: DEFAULTS.thisWeek, periodStart: DEFAULTS.lastPeriod, hoursStart: '2026-10-16', view: 'invoicing' }, DEFAULTS)).toBe('/billing?from=2026-10-16&view=invoicing')
  })

  it('reads both clean paths and legacy ?view=* query parameters', () => {
    expect(readOfficeLocation('/today', '', DEFAULTS).view).toBe('dashboard')
    expect(readOfficeLocation('/live', '', DEFAULTS).view).toBe('live')
    expect(readOfficeLocation('/schedule', '', DEFAULTS).view).toBe('teams')
    expect(readOfficeLocation('/schedule', '?view=patterns', DEFAULTS).view).toBe('patterns')
    expect(readOfficeLocation('/schedule', '?view=capacity', DEFAULTS).view).toBe('capacity')
    expect(readOfficeLocation('/pay', '?view=payroll&period=2026-10-10', DEFAULTS)).toMatchObject({
      view: 'payroll',
      periodStart: '2026-10-09', // snapped to Friday
    })
    expect(readOfficeLocation('/', '?view=invoicing&from=2026-10-16', DEFAULTS)).toMatchObject({
      view: 'invoicing',
      hoursStart: '2026-10-16',
    })
  })

  it('resolves legacy /?view=*, /, /login, and /admin/* URLs to canonical paths while preserving dates', () => {
    expect(resolveLegacyOfficeRedirect('/today', '')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/pay', '?view=payroll&period=2026-10-09')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/', '')).toBe('/today')
    expect(resolveLegacyOfficeRedirect('/login', '')).toBe('/today')
    expect(resolveLegacyOfficeRedirect('/', '?view=dashboard')).toBe('/today')
    expect(resolveLegacyOfficeRedirect('/', '?view=live')).toBe('/live')
    expect(resolveLegacyOfficeRedirect('/', '?view=teams&week=2026-10-19')).toBe('/schedule?week=2026-10-19')
    expect(resolveLegacyOfficeRedirect('/', '?view=staff&week=2026-10-19')).toBe('/schedule?view=staff&week=2026-10-19')
    expect(resolveLegacyOfficeRedirect('/', '?view=payroll&period=2026-10-09')).toBe('/pay?view=payroll&period=2026-10-09')
    expect(resolveLegacyOfficeRedirect('/', '?view=review&period=2026-10-09')).toBe('/pay?period=2026-10-09')
    expect(resolveLegacyOfficeRedirect('/', '?view=invoicing&from=2026-10-16')).toBe('/billing?view=invoicing&from=2026-10-16')
    expect(resolveLegacyOfficeRedirect('/', '?view=feedback')).toBe('/feedback')
    expect(resolveLegacyOfficeRedirect('/', '?view=capacity')).toBe('/schedule?view=capacity')
    expect(resolveLegacyOfficeRedirect('/', '?view=attendance')).toBe('/attendance')
    expect(resolveLegacyOfficeRedirect('/attendance', '')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/admin', '')).toBe('/today')
    expect(resolveLegacyOfficeRedirect('/admin/leads/abc', '')).toBe('/leads/abc')
    expect(resolveLegacyOfficeRedirect('/admin/bookings/bk-1', '')).toBe('/bookings/bk-1')
    expect(resolveLegacyOfficeRedirect('/admin/agreements', '')).toBe('/agreements')
    expect(resolveLegacyOfficeRedirect('/admin/dispatch', '')).toBe('/schedule')
    expect(resolveLegacyOfficeRedirect('/admin/pay-rates', '')).toBe('/pay')
    expect(resolveLegacyOfficeRedirect('/admin', '?tab=pipeline')).toBe('/leads')
    expect(resolveLegacyOfficeRedirect('/admin', '?tab=team')).toBe('/team')
    expect(resolveLegacyOfficeRedirect('/leads', '')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/leads/abc', '')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/staff', '')).toBeNull()
    expect(resolveLegacyOfficeRedirect('/team', '')).toBeNull()
  })
})
