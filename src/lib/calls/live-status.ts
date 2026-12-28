import { RING_MS, type CallStatus } from './status'

const GONE_MS = 60_000
export type LiveRow = { status: string; ringing_at: string | null; answered_at: string | null; connected_at: string | null; ended_at: string | null; seen_at: string | null; error: string | null }

/** 1:05 */
export const talkTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** What the log shows. A call whose pages both went away ends at their last sign of life. */
export function liveResult(call: LiveRow, now: number): { status: CallStatus; note: string } {
  const at = (time: string | null) => (time ? Date.parse(time) : 0)
  if (call.status === 'ringing' && now - at(call.ringing_at) >= RING_MS) return { status: 'no_answer', note: '' }
  const gone = call.status === 'answered' && now - at(call.seen_at) >= GONE_MS
  const status = (gone ? (call.connected_at ? 'completed' : 'failed') : call.status) as CallStatus
  if (status === 'failed') return { status, note: call.error ?? 'The call ended before it connected.' }
  if (status !== 'completed' || !call.connected_at) return { status, note: '' }
  return { status, note: `Talked for ${talkTime(Math.max(0, (at(call.ended_at ?? call.seen_at) - at(call.connected_at)) / 1000))}` }
}
