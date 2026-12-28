'use client'

import type { RealtimeChannel } from '@supabase/supabase-js'
import { useEffect, useRef, useState } from 'react'
import { applyReply, currentStatus, type Ring, type RingReply } from '@/lib/calls/ring'
import { roomChannel } from './room'

const words = { ringing: 'Ringing', answered: 'Answered', declined: 'Declined', no_answer: 'No answer' }

export default function RingOfficePage() {
  const [online, setOnline] = useState(false)
  const [lost, setLost] = useState(false)
  const [ring, setRing] = useState<Ring | null>(null)
  const channel = useRef<RealtimeChannel | null>(null)

  useEffect(() => {
    const room = roomChannel('office')
    channel.current = room
    room
      .on('presence', { event: 'sync' }, () => setOnline('phone' in room.presenceState()))
      .on('broadcast', { event: 'reply' }, ({ payload }) =>
        setRing((now) => now && applyReply(now, payload as RingReply, Date.now())))
      .subscribe((status) => setLost(status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'))
    return () => void room.unsubscribe()
  }, [])

  useEffect(() => {
    if (ring?.status !== 'ringing') return
    const timer = setInterval(
      () => setRing((now) => now && { ...now, status: currentStatus(now, Date.now()) }), 500)
    return () => clearInterval(timer)
  }, [ring?.status])

  async function start() {
    const next: Ring = { id: crypto.randomUUID(), ringingAt: Date.now(), status: 'ringing' }
    setRing(next)
    await channel.current?.send({ type: 'broadcast', event: 'ring', payload: { id: next.id } })
  }

  const status = lost ? 'Connection lost. Reload the page.'
    : ring ? words[ring.status]
    : online ? 'Phone is ready' : 'Phone is not connected'

  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-logo" aria-hidden="true">WR</div>
        <h1>Ring test</h1>
        <div className="ring-help">
          On your phone, open this address with <b>/phone</b> added to the end, then tap <b>Turn on calls</b>.
        </div>
        <p className={lost || ring?.status === 'declined' || ring?.status === 'no_answer' ? 'bad' : online ? 'ok' : 'wait'} role="status">{status}</p>
        <button type="button" className="b3" onClick={start} disabled={!online || lost || ring?.status === 'ringing'}>
          Ring the phone
        </button>
      </div>
    </main>
  )
}
