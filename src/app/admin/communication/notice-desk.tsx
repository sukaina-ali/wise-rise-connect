'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { sendNotice, writeNotice, type NoticeDraft } from './notice-actions'

export function NoticeDesk({ rooms }: { rooms: string[] }) {
  const [topic, setTopic] = useState(''), [room, setRoom] = useState('')
  const [draft, setDraft] = useState<NoticeDraft | null>(null), [message, setMessage] = useState<{ error?: string; note?: string }>({})
  const [busy, setBusy] = useState(''), [pending, start] = useTransition()
  const write = () => {
    setDraft(null); setMessage({}); setBusy('write')
    start(async () => {
      const { draft: made, error } = await writeNotice(topic, room).catch(() => ({ draft: undefined, error: 'The notice could not be drafted. Check your internet and try again.' }))
      setDraft(made ?? null); setMessage({ error }); setBusy('')
    })
  }
  const send = (id: string) => {
    setBusy('send')
    start(async () => {
      const { error } = await sendNotice(id).catch(() => ({ error: 'That did not save. Check your internet and try again.' }))
      setBusy('')
      if (error) return setMessage({ error })
      setDraft(null); setTopic(''); setMessage({ note: 'The notice waits in Approvals. Parents see it on their Home page after you approve it.' })
    })
  }
  return (
    <section className="card stack-10" aria-labelledby="notice">
      <h2 className="label" id="notice">Draft a notice</h2>
      <p className="small muted">AI drafts it from the approved school documents only. Parents see nothing until it is approved.</p>
      <form className="filters notice-form" onSubmit={(e) => { e.preventDefault(); write() }}>
        <label className="label">Topic<input className="input" value={topic} maxLength={120} placeholder="e.g. winter break dates" onChange={(e) => setTopic(e.target.value)} /></label>
        <label className="label">For<select className="input" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">Whole school</option>{rooms.map((r) => <option key={r} value={r}>Class {r}</option>)}</select></label>
        <button type="submit" className="btn btn-primary" disabled={pending || topic.trim().length < 3}>{busy === 'write' ? 'Drafting…' : 'Draft notice'}</button>
      </form>
      {message.error && <p className="notice notice-red" role="alert">{message.error}</p>}
      {message.note && <p className="notice" role="status">{message.note}</p>}
      {draft && (
        <>
          <div className="draft"><div className="card-head"><b>{draft.title}</b><Chip tone="amber">AI draft · needs approval</Chip></div>{draft.body}</div>
          <p className="hint">Source: {draft.source}</p>
          <div className="button-row"><button type="button" className="btn btn-secondary" disabled={pending} onClick={() => send(draft.id)}>{busy === 'send' ? 'Sending…' : 'Send notice to approval queue'}</button></div>
        </>
      )}
    </section>
  )
}
