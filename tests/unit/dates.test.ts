import { describe, expect, it } from 'vitest'
import { addDays, dayInKarachi, formatDay, formatWhen, latestDueMonth } from '@/lib/dates'

describe('dates in Karachi', () => {
  it('is already tomorrow in Karachi late in the UTC evening', () => {
    expect(dayInKarachi(new Date('2026-12-28T18:59:00Z'))).toBe('2026-12-28')
    expect(dayInKarachi(new Date('2026-12-28T19:00:00Z'))).toBe('2026-12-29')
  })
  it('formats a day and a moment', () => {
    expect(formatDay('2026-12-17')).toBe('Thu 17 Dec 2026')
    expect(formatWhen('2026-12-17T03:40:00Z')).toBe('17 Dec, 8:40 am')
  })
  it('adds days across a year end', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
  it('knows the newest month whose 5th has passed', () => {
    expect(latestDueMonth('2026-12-06')).toBe('2026-12-01')
    expect(latestDueMonth('2026-12-05')).toBe('2026-11-01')
    expect(latestDueMonth('2027-01-03')).toBe('2026-12-01')
  })
})
