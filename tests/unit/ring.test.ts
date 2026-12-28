import { describe, expect, it } from 'vitest'
import { applyReply, currentStatus, type Ring } from '@/lib/calls/ring'

const start = Date.parse('2026-12-28T10:00:00+05:00')
const ring: Ring = { id: 'a', ringingAt: start, status: 'ringing' }

describe('a ringing call', () => {
  it('keeps ringing for just under 30 seconds', () => {
    expect(currentStatus(ring, start + 29_999)).toBe('ringing')
  })
  it('becomes no_answer at 30 seconds', () => {
    expect(currentStatus(ring, start + 30_000)).toBe('no_answer')
  })
  it('can be answered or declined', () => {
    expect(applyReply(ring, { id: 'a', reply: 'accept' }, start + 5_000).status).toBe('answered')
    expect(applyReply(ring, { id: 'a', reply: 'decline' }, start + 5_000).status).toBe('declined')
  })
  it('stays answered long after 30 seconds', () => {
    const answered = applyReply(ring, { id: 'a', reply: 'accept' }, start + 5_000)
    expect(currentStatus(answered, start + 90_000)).toBe('answered')
  })
  it('ignores a second reply', () => {
    const answered = applyReply(ring, { id: 'a', reply: 'accept' }, start + 5_000)
    expect(applyReply(answered, { id: 'a', reply: 'decline' }, start + 6_000).status).toBe('answered')
  })
  it('ignores a reply to a different call', () => {
    expect(applyReply(ring, { id: 'b', reply: 'accept' }, start + 5_000)).toEqual(ring)
  })
  it('refuses a reply that comes too late', () => {
    expect(applyReply(ring, { id: 'a', reply: 'accept' }, start + 30_000).status).toBe('no_answer')
  })
})
