'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { RING_MS } from '@/lib/calls/status'
import { browserClient } from '@/lib/supabase/browser'
import { OFFICE_CALL } from './live-call'

/** Refreshes the office pages the moment a call or a record changes. */
export function LiveOffice({ schoolId }: { schoolId: string }) {
  const router = useRouter()
  useEffect(() => {
    const supabase = browserClient(), timers = new Set<ReturnType<typeof setTimeout>>()
    let soon: ReturnType<typeof setTimeout> | undefined
    const refresh = () => { clearTimeout(soon); soon = setTimeout(() => router.refresh(), 250) }
    const channel = supabase.channel(`school:${schoolId}`, { config: { private: true } })
    channel.on('broadcast', { event: 'change' }, refresh).on('broadcast', { event: 'call' }, ({ payload }) => {
      refresh()
      if (payload.kind === 'live') window.dispatchEvent(new CustomEvent(OFFICE_CALL, { detail: payload }))
      // Nobody tells us when a ring runs out, so look again just after its 30 seconds.
      if (payload.status === 'ringing') timers.add(setTimeout(refresh, RING_MS + 500))
    })
    void supabase.realtime.setAuth().then(() => channel.subscribe((status) => { if (status === 'SUBSCRIBED') refresh() }))
    // A slow second way, in case the live connection drops.
    const back = () => { if (document.visibilityState === 'visible') refresh() }
    const slow = setInterval(back, 20_000)
    document.addEventListener('visibilitychange', back)
    return () => {
      clearTimeout(soon); clearInterval(slow); timers.forEach(clearTimeout)
      document.removeEventListener('visibilitychange', back)
      void supabase.removeChannel(channel)
    }
  }, [router, schoolId])
  return null
}
