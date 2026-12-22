import { describe, expect, it } from 'vitest'
import {
  computeScheduleDrift,
  DEFAULT_WRITE_THROUGH_SETTINGS,
  extractOpenShiftArea,
  resolveEffectiveWriteThroughMode,
  torontoLocalToIso,
} from './writeThrough'

describe('writeThrough domain (P3-E61)', () => {
  it('defaults to off and always forces dry_run on freshnest-dev when live is configured', () => {
    expect(DEFAULT_WRITE_THROUGH_SETTINGS.mode).toBe('off')

    expect(resolveEffectiveWriteThroughMode('live', '(default)')).toEqual({
      configuredMode: 'live',
      effectiveMode: 'live',
      forcedDryRun: false,
    })

    expect(resolveEffectiveWriteThroughMode('live', 'freshnest-dev')).toEqual({
      configuredMode: 'live',
      effectiveMode: 'dry_run',
      forcedDryRun: true,
    })

    expect(resolveEffectiveWriteThroughMode('off', 'freshnest-dev')).toEqual({
      configuredMode: 'off',
      effectiveMode: 'off',
      forcedDryRun: false,
    })
  })

  it('converts Toronto local times to UTC ISO across EST and EDT', () => {
    // January (EST, UTC-5): 09:00 Toronto = 14:00Z
    expect(torontoLocalToIso('2026-01-15', '09:00')).toBe('2026-01-15T14:00:00.000Z')
    // July (EDT, UTC-4): 09:00 Toronto = 13:00Z
    expect(torontoLocalToIso('2026-07-15', '09:00')).toBe('2026-07-15T13:00:00.000Z')
  })

  it('extracts privacy-safe area from full addresses for Open Shifts', () => {
    expect(extractOpenShiftArea('123 Pitt St, Cornwall, ON')).toBe('Cornwall, ON')
    expect(extractOpenShiftArea('45 Island Rd, Akwesasne, ON')).toBe('Akwesasne, ON')
    expect(extractOpenShiftArea('123 Pitt St')).toBeNull()
    expect(extractOpenShiftArea(null)).toBeNull()
  })

  it('computes schedule drift across matched, missing, extra, and mismatched shifts', () => {
    const report = computeScheduleDrift(
      [
        {
          id: 'v1',
          dateYmd: '2026-12-22',
          startTime: '09:00',
          endTime: '11:00',
          status: 'published',
          cameloEmployeeIds: ['emp-1'],
          cameloShiftIds: ['cs-1'],
        },
        {
          id: 'v2',
          dateYmd: '2026-12-22',
          startTime: '12:00',
          endTime: '14:00',
          status: 'published',
          cameloEmployeeIds: ['emp-2'],
          cameloShiftIds: ['cs-2'],
        },
        {
          id: 'v3',
          dateYmd: '2026-12-23',
          startTime: '09:00',
          endTime: '11:00',
          status: 'published',
          cameloEmployeeIds: ['emp-1'],
          cameloShiftIds: [],
        },
        {
          id: 'v-draft',
          dateYmd: '2026-12-23',
          startTime: '13:00',
          endTime: '15:00',
          status: 'draft',
          cameloEmployeeIds: ['emp-1'],
          cameloShiftIds: [],
        },
      ],
      [
        { id: 'cs-1', dateYmd: '2026-12-22', startTime: '09:00', endTime: '11:00', employeeId: 'emp-1' },
        { id: 'cs-2', dateYmd: '2026-12-22', startTime: '12:00', endTime: '15:00', employeeId: 'emp-2' },
        { id: 'cs-extra', dateYmd: '2026-12-24', startTime: '10:00', endTime: '12:00', employeeId: 'emp-3' },
      ],
    )

    expect(report.matchedCount).toBe(1)
    expect(report.timeMismatches).toEqual([
      {
        visitId: 'v2',
        cameloShiftId: 'cs-2',
        dateYmd: '2026-12-22',
        nativeStart: '12:00',
        nativeEnd: '14:00',
        cameloStart: '12:00',
        cameloEnd: '15:00',
      },
    ])
    expect(report.missingInCamelo).toEqual([
      {
        visitId: 'v3',
        dateYmd: '2026-12-23',
        startTime: '09:00',
        endTime: '11:00',
        employeeId: 'emp-1',
      },
    ])
    expect(report.extraInCamelo).toEqual([
      {
        cameloShiftId: 'cs-extra',
        dateYmd: '2026-12-24',
        startTime: '10:00',
        endTime: '12:00',
        employeeId: 'emp-3',
      },
    ])
  })
})
