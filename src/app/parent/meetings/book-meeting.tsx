'use client'

import { useState, useTransition } from 'react'
import { requestMeeting } from './actions'

export type Choice = { key: string; teacher: string | null; student: string; label: string; slots: { value: string; label: string }[] }

export function BookMeeting({ choices }: { choices: Choice[] }) {
  const [key, setKey] = useState(choices[0].key), [mode, setMode] = useState<'in_person' | 'online'>('in_person')
  const [slot, setSlot] = useState(''), [reason, setReason] = useState(''), [error, setError] = useState('')
  const [pending, start] = useTransition()
  const choice = choices.find((c) => c.key === key) ?? choices[0]
  const chosen = choice.slots.find((s) => s.value === slot) ?? choice.slots[0]
  const send = () => start(async () => {
    const problem = (await requestMeeting({ teacher: choice.teacher, student: choice.student, mode, slot: chosen.value, reason }).catch(() => ({ error: 'The request was not sent. Check your internet and try again.' }))).error ?? ''
    setError(problem)
    if (!problem) { setReason(''); setSlot('') }
  })
  return (
    <form className="parent-card book" onSubmit={(e) => { e.preventDefault(); send() }}>
      <b>Book a meeting</b>
      <label className="field">With<select className="input" value={choice.key} onChange={(e) => setKey(e.target.value)}>{choices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
      <label className="field">How<select className="input" value={mode} onChange={(e) => setMode(e.target.value as 'in_person')}><option value="in_person">In person</option><option value="online">Online</option></select></label>
      {chosen ? <label className="field">Slot<select className="input" value={chosen.value} onChange={(e) => setSlot(e.target.value)}>{choice.slots.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        : <p className="small">Every time in the next days is taken. Please look again tomorrow.</p>}
      <label className="field">Reason<input className="input" value={reason} maxLength={200} placeholder="e.g. English marks dropped" onChange={(e) => { setReason(e.target.value); setError('') }} /></label>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending || !chosen || !reason.trim()}>{pending ? 'Sending…' : 'Request meeting'}</button>
    </form>
  )
}
