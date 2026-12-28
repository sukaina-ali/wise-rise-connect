'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { callAtTheOffice, liveStep } from '@/lib/calls/live-actions'
import { startRingtone } from '@/lib/calls/sound'
import { IncomingCall } from './incoming-call'
import { LIVE_START, OFFICE_CALL, useLiveCall } from './live-call'

type Incoming = { id: string; name: string; ringsFor: number }

/** Tells the school's records that this office window is open, so parents know somebody is there. */
function useDesk() {
  useEffect(() => {
    let id = crypto.randomUUID()
    const here = () => void fetch('/api/desk', { method: 'POST', body: `here:${id}` }).catch(() => {})
    const left = () => { navigator.sendBeacon('/api/desk', `left:${id}`) }
    // The browser can bring back a page it had put away. It then counts as a new window.
    const back = (event: PageTransitionEvent) => { if (event.persisted) { id = crypto.randomUUID(); here() } }
    here()
    const timer = setInterval(here, 25_000)
    window.addEventListener('pagehide', left); window.addEventListener('pageshow', back)
    return () => { clearInterval(timer); left(); window.removeEventListener('pagehide', left); window.removeEventListener('pageshow', back) }
  }, [])
}

/** The office end of live calls. It is on every admin page. */
export function OfficeLine() {
  useDesk()
  const router = useRouter()
  const [incoming, setIncoming] = useState<Incoming | null>(null)
  const [note, setNote] = useState('')
  const live = useLiveCall('school', (message) => { setNote(message); router.refresh() })
  const { begin } = live

  const look = useCallback(() => void callAtTheOffice().then((found) => { setNote(''); setIncoming((now) => (now && found?.id === now.id ? now : found)) }, () => {}), [])
  useEffect(() => {
    const start = (event: Event) => { const { name, guardian } = (event as CustomEvent).detail; setNote(''); void begin(name, guardian) }
    const changed = (event: Event) => {
      const { id, status, by } = (event as CustomEvent).detail
      if (status === 'ringing' && by === 'parent') look()
      else setIncoming((now) => (now?.id === id ? null : now))
    }
    window.addEventListener(LIVE_START, start); window.addEventListener(OFFICE_CALL, changed)
    return () => { window.removeEventListener(LIVE_START, start); window.removeEventListener(OFFICE_CALL, changed) }
  }, [begin, look])

  const ringId = incoming?.id
  useEffect(() => {
    if (!incoming) return
    // Silent if the admin has not started any sound on this page yet. The card shows either way.
    const stop = startRingtone(), timer = setTimeout(() => setIncoming(null), incoming.ringsFor)
    return () => { stop(); clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringId])

  async function accept() {
    const result = await live.accept(incoming!.id, incoming!.name)
    if (!result?.stillRinging) setIncoming(null)
    setNote(result?.message ?? '')
  }
  if (live.screen) return live.screen
  if (incoming) return <IncomingCall from={incoming.name} line="A parent, calling in the app" note={note} small onAccept={accept} onDecline={() => { void liveStep(incoming.id, 'decline').catch(() => {}); setIncoming(null) }} />
  return note ? <div className="live-toast" role="status"><span>{note}</span><button type="button" className="btn-link" onClick={() => setNote('')}>Close</button></div> : null
}
