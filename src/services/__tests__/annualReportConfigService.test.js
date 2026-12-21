import { describe, it, expect } from 'vitest'
import {
  normalizeAnnualReportConfig,
  isAnnualReportEnabled,
  getAnnualReportAllowedYears
} from '../annualReportConfigService'

describe('annualReportConfigService', () => {
  it('defaults to disabled when unconfigured or invalid (only explicit enabled: true enables)', () => {
    const now = new Date(2026, 11, 21)
    for (const raw of [null, undefined, '', 0, 'bad', {}, { enabled: 1 }, { enabled: 'true' }, { enabled: false }]) {
      expect(isAnnualReportEnabled(raw)).toBe(false)
      expect(normalizeAnnualReportConfig(raw).enabled).toBe(false)
      expect(getAnnualReportAllowedYears(raw, now)).toEqual([2026])
    }
  })

  it('enables only when cloud config explicitly sets enabled: true', () => {
    expect(isAnnualReportEnabled({ enabled: true })).toBe(true)
    expect(isAnnualReportEnabled({ enabled: true, years: [2025, 2026] })).toBe(true)
    expect(isAnnualReportEnabled({ enabled: false, years: [2025, 2026] })).toBe(false)
  })

  it('normalizes configured years: filters invalid values, dedupes and sorts descending', () => {
    const normalized = normalizeAnnualReportConfig({ enabled: true, years: ['2025', 2026, 2025, 'abc', 1999, 2200, 2024.5, 2024] })
    expect(normalized).toEqual({ enabled: true, years: [2026, 2025, 2024] })
    expect(getAnnualReportAllowedYears({ enabled: true, years: ['2025', 2026] }, new Date(2026, 0, 1))).toEqual([2026, 2025])
  })

  it('falls back to the current year when enabled but configured years are missing or invalid', () => {
    const now = new Date(2027, 2, 1)
    expect(getAnnualReportAllowedYears({ enabled: true, years: [] }, now)).toEqual([2027])
    expect(getAnnualReportAllowedYears({ enabled: true, years: ['x', null, 0] }, now)).toEqual([2027])
    expect(normalizeAnnualReportConfig({ enabled: true, years: ['x'] })).toEqual({ enabled: true, years: null })
  })
})
