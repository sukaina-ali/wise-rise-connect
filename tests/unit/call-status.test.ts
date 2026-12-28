import { describe, expect, it } from 'vitest'
import { callStats, keyMeaning, RING_MS, shownStatus } from '../../src/lib/calls/status'

const start = Date.parse('2026-12-28T10:00:00+05:00')
const iso = (ms: number) => new Date(start + ms).toISOString()
const call = (change = {}) => ({ status: 'ringing', ringing_at: iso(0), answered_at: null as string | null, keypress: null as string | null, ...change })

describe('the status people see', () => {
  it('rings for 30 seconds, then shows no answer without any background job', () => {
    expect(RING_MS).toBe(30_000)
    expect(shownStatus(call(), start + 29_999)).toBe('ringing')
    expect(shownStatus(call(), start + 30_000)).toBe('no_answer')
  })
  it('keeps an answered call answered, and closes it if the parent just shut the page', () => {
    const answered = call({ status: 'answered', answered_at: iso(5_000) })
    expect(shownStatus(answered, start + 90_000)).toBe('answered')
    expect(shownStatus(answered, start + 11 * 60_000)).toBe('completed')
  })
  it('leaves finished calls alone', () => {
    for (const status of ['completed', 'declined', 'failed', 'blocked', 'approved']) expect(shownStatus(call({ status }), start + 1e9)).toBe(status)
  })
})

describe('what a key means', () => {
  it('depends on the reason for 1, and never for 2 and 9', () => {
    expect(keyMeaning('fee', '1')).toBe('Will pay this week')
    expect(keyMeaning('absent', '1')).toBe('Knows about it')
    for (const reason of ['result', 'ptm', 'sports'] as const) expect(keyMeaning(reason, '1')).toBe('Will attend')
    for (const reason of ['fee', 'absent', 'result', 'meet'] as const) {
      expect(keyMeaning(reason, '2')).toBe('Wants a callback')
      expect(keyMeaning(reason, '9')).toBe('No more automated calls')
    }
  })
})

describe('call results', () => {
  it('counts each result once', () => {
    const done = (keypress: string | null) => call({ status: 'completed', answered_at: iso(4_000), keypress })
    expect(callStats([done('1'), done('1'), done('2'), done('9'), done(null), call({ status: 'declined' }), call(), call({ status: 'failed', answered_at: iso(1) }),
      call({ status: 'failed', ringing_at: null }), call({ status: 'blocked', ringing_at: null }), call({ status: 'approved', ringing_at: null })], start + 60_000))
      .toEqual({ placed: 8, answered: 6, answeredPercent: 75, one: 2, two: 1, nine: 1, failed: 2, blocked: 1 })
  })
  it('does not divide by zero', () => expect(callStats([], start)).toMatchObject({ placed: 0, answeredPercent: null }))
})
