'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { answerMeeting } from '@/lib/meetings/actions'
import type { MeetingItem } from '@/lib/meetings/service'
import { MEETING_STATUS } from '@/lib/meetings/slots'

export function MeetingCard({ m, showWith = false }: { m: MeetingItem; showWith?: boolean }) {
  const [link, setLink] = useState(''), [error, setError] = useState('')
  const [pending, start] = useTransition()
  const answer = (decision: 'approved' | 'declined') => start(async () => setError((await answerMeeting(m.id, decision, m.online, link).catch(() => ({ error: 'That did not save. Check your internet and try again.' }))).error ?? ''))
  return (
    <article className="card meeting">
      <div><b>{m.parent} · about {m.child}</b><small>{showWith ? `With ${m.with} · ` : ''}{m.when} · {m.online ? 'Online' : 'In person'} · “{m.reason}”</small></div>
      {m.status === 'requested' ? (
        <div className="button-row">
          {m.online && <input className="input" type="url" aria-label="Meeting link" placeholder="Paste the meeting link" value={link} onChange={(e) => { setLink(e.target.value); setError('') }} />}
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => answer('declined')}>Decline</button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => answer('approved')}>Approve</button>
        </div>
      ) : <div className="meeting-done"><Chip tone={MEETING_STATUS[m.status][0]}>{MEETING_STATUS[m.status][1]}</Chip>{m.status === 'approved' && m.online && <small>The parent can open the link</small>}</div>}
      {error && <p className="notice notice-red" role="alert">{error}</p>}
    </article>
  )
}
