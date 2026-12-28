export const RING_MS = 30_000

export type RingStatus = 'ringing' | 'answered' | 'declined' | 'no_answer'
export type Ring = { id: string; ringingAt: number; status: RingStatus }
export type RingReply = { id: string; reply: 'accept' | 'decline' }

/** Worked out from the start time, so it never depends on a background job or an open page. */
export function currentStatus(ring: Ring, now: number): RingStatus {
  return ring.status === 'ringing' && now - ring.ringingAt >= RING_MS ? 'no_answer' : ring.status
}

/** Only the first reply, to this call, while it is still ringing, counts. */
export function applyReply(ring: Ring, { id, reply }: RingReply, now: number): Ring {
  if (id !== ring.id) return ring
  const status = currentStatus(ring, now)
  if (status !== 'ringing') return { ...ring, status }
  return { ...ring, status: reply === 'accept' ? 'answered' : 'declined' }
}
