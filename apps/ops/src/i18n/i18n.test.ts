import { describe, expect, it } from 'vitest'
import { SUPPORTED_LANGUAGES } from './index'
import en from './locales/en.json'
import fr from './locales/fr.json'

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v as Record<string, unknown>, key))
    } else {
      out[key] = String(v ?? '')
    }
  }
  return out
}

describe('ops i18n (EN/FR only, ADR-024)', () => {
  it('supports EN and FR only (no Arabic or RTL locales)', () => {
    expect([...SUPPORTED_LANGUAGES]).toEqual(['en', 'fr'])
    expect(SUPPORTED_LANGUAGES).not.toContain('ar')
  })

  it('has 100% key parity and non-empty values across en.json and fr.json', () => {
    const enFlat = flattenKeys(en)
    const frFlat = flattenKeys(fr)

    expect(Object.keys(frFlat).sort()).toEqual(Object.keys(enFlat).sort())

    for (const [key, value] of Object.entries(enFlat)) {
      expect(value.trim().length, `empty EN string at ${key}`).toBeGreaterThan(0)
    }
    for (const [key, value] of Object.entries(frFlat)) {
      expect(value.trim().length, `empty FR string at ${key}`).toBeGreaterThan(0)
    }
  })
})
