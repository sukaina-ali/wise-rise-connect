'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { answerLive, liveStep, startLive } from '@/lib/calls/live-actions'
import { talkTime } from '@/lib/calls/live-status'
import { connectPeer } from '@/lib/calls/peer'
import { startRingtone, unlockSound } from '@/lib/calls/sound'
import { RING_MS } from '@/lib/calls/status'

type Side = 'school' | 'parent'
type Active = { id: string; name: string; starter: boolean; microphone: MediaStream }
export const LIVE_START = 'wr-live-start', LIVE_ENDED = 'wr-live-ended', OFFICE_CALL = 'wr-office-call'
export const CALL_ENDED = 'The call has ended.'
/** Lets a button on any page start a call in the part of the app that stays open between pages. */
export const requestCall = (name: string, guardian?: string) => window.dispatchEvent(new CustomEvent(LIVE_START, { detail: { name, guardian } }))

async function getMicrophone() {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (error) {
    if ((error as Error)?.name === 'NotAllowedError') throw new Error('Please allow the microphone. Tap the icon beside the web address, choose Microphone, then Allow, and try again.')
    throw new Error('No microphone could be used. Check that one is connected and that no other app is using it.')
  }
}

/** One live call at a time, for either side. It asks for the microphone only when a call starts or is accepted. */
export function useLiveCall(side: Side, onEnded: (message: string) => void) {
  const [active, setActive] = useState<Active | null>(null)
  const working = useRef(false)
  const ended = useRef(onEnded)
  useEffect(() => { ended.current = onEnded })
  const begin = useCallback(async (name: string, guardian?: string) => {
    if (working.current) return
    working.current = true
    let microphone: MediaStream | undefined
    try {
      await unlockSound().catch(() => {})
      microphone = await getMicrophone()
      const { id, error } = await startLive(guardian).catch(() => ({ id: undefined, error: 'The call could not be started. Check your internet and try again.' }))
      if (!id) throw new Error(error)
      setActive({ id, name, starter: true, microphone })
    } catch (error) {
      microphone?.getTracks().forEach((track) => track.stop())
      working.current = false
      ended.current((error as Error).message)
    }
  }, [])
  /** Null when the call was accepted. Otherwise why it was not, and whether it still rings. */
  async function accept(id: string, name: string): Promise<{ message: string; stillRinging: boolean } | null> {
    if (working.current) return null
    working.current = true
    let microphone: MediaStream | undefined
    try {
      microphone = await getMicrophone()
      if (await answerLive(id).catch(() => false)) { setActive({ id, name, starter: false, microphone }); return null }
      microphone.getTracks().forEach((track) => track.stop())
      working.current = false
      return { message: 'This call has already ended.', stillRinging: false }
    } catch (error) {
      working.current = false
      return { message: (error as Error).message, stillRinging: true }
    }
  }
  const screen = active && <LiveCall key={active.id} call={active} side={side} onOver={(message) => { working.current = false; setActive(null); ended.current(message) }} />
  return { begin, accept, screen }
}

function LiveCall({ call, side, onOver }: { call: Active; side: Side; onOver: (message: string) => void }) {
  const [state, setState] = useState<'ringing' | 'connecting' | 'talking'>(call.starter ? 'ringing' : 'connecting')
  const [seconds, setSeconds] = useState(0)
  const [muted, setMuted] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const finish = useRef<(reason: 'hang-up' | 'ended' | 'declined' | 'failed' | 'no-answer') => void>(() => {})
  const over = useRef(onOver)
  const shown = useRef(false)
  useEffect(() => { over.current = onOver })

  useEffect(() => {
    shown.current = true
    let done = false, talkingSince = 0, answered = !call.starter
    const stopRing = { now: call.starter ? startRingtone() : () => {} }
    const peer = connectPeer(call.id, side, call.starter, call.microphone, {
      answered: () => { answered = true; stopRing.now(); setState('connecting') },
      talking: () => { talkingSince = Date.now(); setState('talking'); void liveStep(call.id, 'connected').catch(() => {}) },
      sound: (stream) => { if (audio.current) { audio.current.srcObject = stream; void audio.current.play().catch(() => {}) } },
      over: (reason) => finish.current(reason),
    })
    const clock = setInterval(() => { if (talkingSince) setSeconds((Date.now() - talkingSince) / 1000) }, 250)
    // Says "still here". When the database says the call is over, so does this page.
    const alive = setInterval(() => { if (answered) liveStep(call.id, 'seen').then((running) => { if (!running) finish.current('ended') }, () => {}) }, 20_000)
    const noAnswer = setTimeout(() => { if (!answered) finish.current('no-answer') }, RING_MS)
    const leaving = () => { navigator.sendBeacon('/api/live-end', call.id); call.microphone.getTracks().forEach((track) => track.stop()); void peer.close(true) }
    window.addEventListener('pagehide', leaving)
    const tidy = () => { stopRing.now(); clearInterval(clock); clearInterval(alive); clearTimeout(noAnswer); window.removeEventListener('pagehide', leaving) }
    finish.current = async (reason) => {
      if (done) return
      done = true
      tidy()
      call.microphone.getTracks().forEach((track) => track.stop())
      // Every reason is saved by at least one side. The database keeps the first one.
      await Promise.all([peer.close(reason !== 'ended' && reason !== 'declined'), liveStep(call.id, reason === 'failed' ? 'fail' : 'end').catch(() => {})])
      over.current({
        'hang-up': answered ? CALL_ENDED : 'You stopped the call.', ended: talkingSince ? CALL_ENDED : 'The call ended before it connected.',
        declined: side === 'parent' ? 'The school could not take the call just now.' : `${call.name} declined the call.`,
        'no-answer': side === 'parent' ? 'Nobody at the school answered.' : `${call.name} did not answer.`,
        failed: 'The two devices could not connect. Please try again on Wi-Fi.',
      }[reason])
    }
    return () => {
      shown.current = false
      if (done) return
      tidy(); void peer.close(true)
      // While developing, React opens every screen twice in a row. The microphone goes off only if the screen is really gone.
      setTimeout(() => { if (!shown.current) call.microphone.getTracks().forEach((track) => track.stop()) }, 0)
    }
  }, [call, side])

  const mute = () => { call.microphone.getAudioTracks().forEach((track) => { track.enabled = muted }); setMuted(!muted) }
  return (
    <div className={side === 'parent' ? 'call-screen call-open live-call' : 'live-card'} role="dialog" aria-label={`Live call with ${call.name}`}>
      <audio ref={audio} data-live autoPlay />
      {side === 'parent' && <div className="call-logo" aria-hidden="true">WR</div>}
      <div className="call-name">{call.name}</div>
      <div className="call-kind" role={state === 'talking' ? undefined : 'status'}>{state === 'ringing' ? 'Ringing…' : state === 'connecting' ? 'Connecting…' : talkTime(seconds)}</div>
      <p className="live-note">{muted ? 'Your microphone is off.' : 'Live call in the app. It is not recorded.'}</p>
      <div className="live-buttons">
        <button type="button" className="live-mute" onClick={mute}>{muted ? 'Unmute' : 'Mute'}</button>
        <button type="button" className="call-end" onClick={() => finish.current('hang-up')}>Hang up</button>
      </div>
    </div>
  )
}
