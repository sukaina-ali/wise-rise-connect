'use client'

import type { RealtimeChannel } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { IncomingCall } from '@/components/incoming-call'
import type { Reason } from '@/lib/calls/script'
import { playMessage, startRingtone, unlockSound } from '@/lib/calls/sound'
import { keyLabel } from '@/lib/calls/status'
import { browserClient } from '@/lib/supabase/browser'
import { acceptCall, declineCall, endCall, pressKey, reportSilence, ringingCall } from './call-actions'

type Key = '1' | '2' | '9'
type Answered = { id: string; script: string; reason: Reason; sound: 'loading' | 'playing' | 'finished' | 'failed' }

/** Lives in the parent layout, so a call can ring on every tab of the app. */
export function CallCenter({ guardianId }: { guardianId: string }) {
  const router = useRouter()
  const [line, setLine] = useState<'off' | 'connecting' | 'on' | 'lost'>('off')
  const [incoming, setIncoming] = useState<{ id: string; ringsFor: number } | null>(null)
  const [call, setCall] = useState<Answered | null>(null)
  const [pressed, setPressed] = useState<Key | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const channel = useRef<RealtimeChannel | null>(null)
  const stopSound = useRef<() => void>(() => {})
  const onCall = useRef(false)

  const look = useCallback(async () => {
    if (onCall.current) return
    const found = await ringingCall().catch(() => null)
    if (!onCall.current) setIncoming((now) => (now && found && now.id === found.id ? now : found))
  }, [])

  // Ring until it is answered, or until the 30 seconds are over.
  const ringId = incoming?.id
  useEffect(() => {
    if (!incoming) return
    const stop = startRingtone()
    const timer = setTimeout(() => { setIncoming(null); setNote('You missed a call from the school.'); router.refresh() }, incoming.ringsFor)
    return () => { stop(); clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringId])

  useEffect(() => {
    if (line === 'off') return
    const back = () => { if (document.visibilityState === 'visible') void look() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [line, look])
  useEffect(() => () => { stopSound.current(); if (channel.current) void browserClient().removeChannel(channel.current) }, [])

  async function turnOn() {
    setLine('connecting')
    try {
      await unlockSound()
      // Keeps the screen awake where the phone allows it, because a sleeping page can't ring.
      void navigator.wakeLock?.request('screen').catch(() => {})
      const supabase = browserClient()
      if (channel.current) await supabase.removeChannel(channel.current)
      await supabase.realtime.setAuth()
      const mine = supabase.channel(`guardian:${guardianId}`, { config: { private: true } })
      channel.current = mine
      mine.on('broadcast', { event: 'call' }, ({ payload }) => {
        if (payload.status === 'ringing') void look()
        else setIncoming((now) => (now?.id === payload.id ? null : now))
      }).subscribe(async (status) => {
        if (channel.current !== mine) return
        if (status === 'SUBSCRIBED') { await mine.track({ on: true }); setLine('on'); void look() }
        else if (status !== 'CLOSED') setLine('lost')
      })
    } catch {
      setLine('lost')
    }
  }

  async function accept() {
    const id = incoming!.id
    onCall.current = true
    setIncoming(null); setNote(''); setPressed(null)
    setCall({ id, script: '', reason: 'fee', sound: 'loading' })
    const answer = await acceptCall(id).catch(() => null)
    if (!answer) { onCall.current = false; setCall(null); setNote('This call has already ended.'); return }
    const show = (sound: Answered['sound']) => setCall((now) => (now?.id === id ? { id, script: answer.script, reason: answer.reason, sound } : now))
    show('loading')
    if (!answer.audio) return show('failed')
    try {
      const stop = await playMessage(answer.audio, () => show('finished'))
      if (!onCall.current) return stop()
      stopSound.current = stop
      show('playing')
    } catch {
      show('failed')
      void reportSilence(id).catch(() => {})
    }
  }
  async function decline() {
    const id = incoming!.id
    setIncoming(null); setNote('You declined the call.')
    await declineCall(id).catch(() => setNote('We could not tell the school. The call will stop by itself.'))
    router.refresh()
  }
  async function press(key: Key) {
    if (!call) return
    setBusy(true); setNote('')
    const counted = await pressKey(call.id, key).catch(() => false)
    setBusy(false)
    if (counted) setPressed(key)
    else setNote('That did not go through. Please press it again.')
  }
  async function hangUp() {
    const id = call!.id
    stopSound.current(); stopSound.current = () => {}
    onCall.current = false
    setCall(null); setNote('')
    await endCall(id).catch(() => {})
    router.refresh()
  }

  if (incoming) return <IncomingCall onAccept={accept} onDecline={decline} />
  if (call) return (
    <div className="call-screen call-open" role="dialog" aria-modal="true" aria-label="Call from Wise and Rise School">
      <div className="call-name">Wise and Rise School</div>
      <div className="call-kind" role="status">{call.sound === 'loading' ? 'Connecting…' : call.sound === 'playing' ? 'AI voice message playing' : call.sound === 'finished' ? 'AI voice message finished' : 'The message could not play. Please read it here.'}</div>
      {call.script && <p className="call-words" dir="auto">{call.script}</p>}
      {call.sound !== 'failed' && call.script && (
        <div className="keypad">
          {(['1', '2', '9'] as const).map((key) => (
            <button key={key} type="button" disabled={busy || !!pressed} aria-pressed={pressed === key} onClick={() => press(key)}><b>{key}</b><span>{keyLabel(call.reason, key)}</span></button>
          ))}
        </div>
      )}
      <div className="call-note" role="status">{pressed ? `You pressed ${pressed}. The school can see it.` : note}</div>
      <button type="button" className="call-end" onClick={hangUp}>{call.sound === 'failed' ? 'Close' : 'End call'}</button>
    </div>
  )
  return (
    <div className="call-bar">
      {line === 'on' ? <p role="status"><b>Calls are on.</b> {note || 'Keep this page open so the school can reach you.'}</p> : (
        <>
          <p role="status">{line === 'lost' ? 'The connection was lost. Turn calls on again.' : note || 'Let the school ring you in this page.'}</p>
          <button type="button" className="btn btn-primary btn-small" disabled={line === 'connecting'} onClick={turnOn}>{line === 'connecting' ? 'Connecting…' : 'Turn on calls'}</button>
        </>
      )}
    </div>
  )
}
