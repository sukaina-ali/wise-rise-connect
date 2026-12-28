import type { Reason } from './script'

export const RING_MS = 30_000
const FORGOTTEN_MS = 10 * 60_000

export type CallStatus = 'draft' | 'blocked' | 'approved' | 'ringing' | 'answered' | 'completed' | 'declined' | 'no_answer' | 'failed'
export type CallState = { status: string; ringing_at: string | null; answered_at: string | null; keypress: string | null }

export const STATUS_LABEL: Record<CallStatus, [tone: 'green' | 'amber' | 'red' | 'grey' | 'teal', label: string]> = {
  draft: ['grey', 'Draft'], blocked: ['red', 'Blocked'], approved: ['teal', 'Approved'], ringing: ['amber', 'Ringing'], answered: ['teal', 'Answered'],
  completed: ['green', 'Completed'], declined: ['red', 'Declined'], no_answer: ['grey', 'No answer'], failed: ['red', 'Failed'],
}

/** Worked out from the times, so it never waits for a background job or an open page. */
export function shownStatus(call: CallState, now: number): CallStatus {
  if (call.status === 'ringing' && now - Date.parse(call.ringing_at!) >= RING_MS) return 'no_answer'
  if (call.status === 'answered' && now - Date.parse(call.answered_at!) >= FORGOTTEN_MS) return 'completed'
  return call.status as CallStatus
}

export function keyMeaning(reason: Reason, key: string) {
  if (key === '2') return 'Wants a callback'
  if (key === '9') return 'No more automated calls'
  return reason === 'fee' ? 'Will pay this week' : reason === 'absent' ? 'Knows about it' : reason === 'meet' ? 'Will meet the teacher' : 'Will attend'
}

/** The same three keys, in the parent's own words. */
export function keyLabel(reason: Reason, key: string) {
  if (key === '2') return 'Call me back'
  if (key === '9') return 'Stop automated calls'
  return reason === 'fee' ? 'I will pay this week' : reason === 'absent' ? 'I know about it' : reason === 'meet' ? 'I will come' : 'I will attend'
}

export function callStats(calls: CallState[], now: number) {
  const placed = calls.filter((c) => c.ringing_at), answered = placed.filter((c) => c.answered_at)
  const count = (test: (c: CallState) => boolean) => calls.filter(test).length
  return {
    placed: placed.length, answered: answered.length, answeredPercent: placed.length ? Math.round((answered.length / placed.length) * 100) : null,
    one: count((c) => c.keypress === '1'), two: count((c) => c.keypress === '2'), nine: count((c) => c.keypress === '9'),
    failed: count((c) => shownStatus(c, now) === 'failed'), blocked: count((c) => c.status === 'blocked'),
  }
}
