'use client'

import { useEffect, useState } from 'react'
import { CALL_ENDED, LIVE_ENDED, requestCall } from '@/components/live-call'
import { askCallback } from '@/lib/calls/live-actions'
import { browserClient } from '@/lib/supabase/browser'

/** Calls the school when an admin has the app open. Otherwise the parent can ask to be called back. */
export function SchoolLine({ schoolId }: { schoolId: string }) {
  const [online, setOnline] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const [asked, setAsked] = useState<'no' | 'asking' | 'yes' | 'failed'>('no')
  useEffect(() => {
    const supabase = browserClient(), desk = supabase.channel(`desk:${schoolId}`, { config: { private: true } })
    let gone = false, again: ReturnType<typeof setTimeout> | undefined
    const ask = (sure = false) => void fetch('/api/desk').then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(({ online: now }: { online: boolean }) => {
      if (gone) return
      clearTimeout(again)
      // An office page that reloads is away for a moment, so ask once more before saying that nobody is there.
      setOnline((before) => (now || sure || !before ? now : before))
      if (!now && !sure) again = setTimeout(() => ask(true), 3000)
    }).catch(() => { if (!gone) setOnline((before) => before ?? false) })
    ask()
    // Our database says when the office opens or closes. The timer covers a lost message.
    desk.on('broadcast', { event: 'desk' }, () => ask())
    void supabase.realtime.setAuth().then(() => { if (!gone) desk.subscribe() })
    const timer = setInterval(() => { if (document.visibilityState === 'visible') ask() }, 15_000)
    const ended = (event: Event) => { setMessage((event as CustomEvent).detail); setAsked('no') }
    window.addEventListener(LIVE_ENDED, ended)
    return () => { gone = true; clearInterval(timer); clearTimeout(again); window.removeEventListener(LIVE_ENDED, ended); void supabase.removeChannel(desk) }
  }, [schoolId])
  const ask = async () => { setAsked('asking'); setAsked(await askCallback().catch(() => false) ? 'yes' : 'failed') }
  const offerCallback = online === false || (!!message && message !== CALL_ENDED)
  return (
    <section className="parent-card school-line" aria-label="Call the school">
      <b>Talk to the school</b>
      <p role="status">{asked === 'yes' ? 'The school will call you back.' : asked === 'failed' ? 'That did not reach the school. Please try again.' : message || (online === null ? 'Checking whether someone is there…' : online ? 'Someone is in the office now.' : 'Nobody from the school is online now.')}</p>
      <div className="button-row">
        {online && <button type="button" className="btn btn-primary btn-small" onClick={() => { setMessage(''); requestCall('Wise and Rise School') }}>Call the school</button>}
        {offerCallback && asked !== 'yes' && <button type="button" className="btn btn-secondary btn-small" disabled={asked === 'asking'} onClick={ask}>{asked === 'asking' ? 'Asking…' : 'Ask for a callback'}</button>}
      </div>
    </section>
  )
}
