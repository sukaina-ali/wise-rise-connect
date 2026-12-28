import { describe, expect, it } from 'vitest'
import { schoolDocuments } from '@/lib/demo/documents'
import { longDay } from '@/lib/dates'
import { BREAKS, cleanLink, meetingSlots, slotLabel } from '@/lib/meetings/slots'

describe('meeting slots', () => {
  it('starts with the first school day after the winter break, as in the design', () => {
    const slots = meetingSlots('2026-12-29')
    expect(slots.slice(0, 3).map(slotLabel)).toEqual(['Mon 4 Jan, 3:30 pm', 'Mon 4 Jan, 4:00 pm', 'Tue 5 Jan, 3:30 pm'])
    expect(slots).toHaveLength(10)
  })
  it('never offers today, a weekend or a day in a break', () => {
    expect(meetingSlots('2027-01-07').map(slotLabel).slice(0, 4)).toEqual(['Fri 8 Jan, 3:30 pm', 'Fri 8 Jan, 4:00 pm', 'Mon 11 Jan, 3:30 pm', 'Mon 11 Jan, 4:00 pm'])
    expect(meetingSlots('2027-05-31').map(slotLabel)[0]).toBe('Mon 2 Aug, 3:30 pm')
  })
  it('uses the same breaks as the term calendar', () => {
    const calendar = schoolDocuments('2026-12-29').find((d) => d.title.startsWith('Term calendar'))!.content
    for (const [first, open] of BREAKS) for (const day of [first, open]) expect(calendar).toContain(`${longDay(day)} ${day.slice(0, 4)}`)
  })
})
describe('the link for an online meeting', () => {
  it('must be a safe web address', () => {
    expect(cleanLink(' https://meet.google.com/abc-defg-hij ')).toBe('https://meet.google.com/abc-defg-hij')
    for (const bad of ['', 'meet.google.com/abc', 'http://meet.google.com/abc', 'javascript:alert(1)', 'https://user:pass@meet.google.com/x', `https://a.com/${'x'.repeat(400)}`]) expect(cleanLink(bad)).toBeNull()
  })
})
