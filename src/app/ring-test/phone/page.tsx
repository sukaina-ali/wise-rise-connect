'use client'

import type { RealtimeChannel } from '@supabase/supabase-js'
import { useEffect, useRef, useState } from 'react'
import { IncomingCall } from '@/components/incoming-call'
import { RING_MS } from '@/lib/calls/ring'
import { startRingtone, unlockSound } from '@/lib/calls/ringtone'
import { roomChannel } from '../room'

export default function RingPhonePage() {
  const [state, setState] = useState<'off' | 'connecting' | 'ready' | 'lost'>('off')
  const [callId, setCallId] = useState<string | null>(null)
  const [last, setLast] = useState('')
  const channel = useRef<RealtimeChannel | null>(null)

  useEffect(() => () => void channel.current?.unsubscribe(), [])

  useEffect(() => {
    if (!callId) return
    const stop = startRingtone()
    const timer = setTimeout(() => {
      setCallId(null)
      setLast('You missed a call')
    }, RING_MS)
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [callId])

  async function turnOn() {
    setState('connecting')
    await unlockSound()
    await channel.current?.unsubscribe()
    const room = roomChannel('phone')
    channel.current = room
    room
      .on('broadcast', { event: 'ring' }, ({ payload }) => setCallId(String(payload.id)))
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await room.track({ ready: true })
          setState('ready')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setState('lost')
      })
  }

  async function reply(answer: 'accept' | 'decline') {
    await channel.current?.send({ type: 'broadcast', event: 'reply', payload: { id: callId, reply: answer } })
    setLast(answer === 'accept' ? 'You accepted the call' : 'You declined the call')
    setCallId(null)
  }

  if (callId) return <IncomingCall onAccept={() => reply('accept')} onDecline={() => reply('decline')} />

  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-logo" aria-hidden="true">WR</div>
        <h1>Ring test: phone</h1>
        {state === 'ready' ? (
          <p className="ok" role="status">{last || 'Calls are on.'} Keep this page open.</p>
        ) : (
          <>
            {state === 'lost' && <p className="bad" role="status">Connection lost. Turn calls on again.</p>}
            <button type="button" className="b1" onClick={turnOn} disabled={state === 'connecting'}>
              {state === 'connecting' ? 'Connecting…' : 'Turn on calls'}
            </button>
          </>
        )}
      </div>
    </main>
  )
}
