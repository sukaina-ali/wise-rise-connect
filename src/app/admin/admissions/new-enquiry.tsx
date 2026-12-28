'use client'

import { useState, useTransition } from 'react'
import { addEnquiry, type EnquiryForm } from './actions'

const EMPTY: EnquiryForm = { guardian: '', phone: '', child: '', cls: '3', note: '' }

export function NewEnquiry() {
  const [form, setForm] = useState(EMPTY), [message, setMessage] = useState<{ tone: 'red' | 'ok'; text: string } | null>(null)
  const [pending, start] = useTransition()
  const set = (key: keyof EnquiryForm) => (e: { target: { value: string } }) => { setForm({ ...form, [key]: e.target.value }); setMessage(null) }
  const save = () => start(async () => {
    const { error } = await addEnquiry(form).catch(() => ({ error: 'The enquiry was not saved. Check your internet and try again.' }))
    setMessage(error ? { tone: 'red', text: error } : { tone: 'ok', text: `Saved. ${form.guardian.trim()} is in the list.` })
    if (!error) setForm(EMPTY)
  })
  return (
    <form className="card split-280" onSubmit={(e) => { e.preventDefault(); save() }}>
      <h2 className="label">New enquiry</h2>
      <label className="field">Guardian name<input className="input" value={form.guardian} onChange={set('guardian')} maxLength={80} autoComplete="off" /></label>
      <label className="field">Phone<input className="input" value={form.phone} onChange={set('phone')} maxLength={20} type="tel" placeholder="03XX XXXXXXX" autoComplete="off" /></label>
      <label className="field">Child’s name<input className="input" value={form.child} onChange={set('child')} maxLength={80} autoComplete="off" /></label>
      <label className="field">Class wanted<select className="input" value={form.cls} onChange={set('cls')}>{['3', '4', '5', '6', '7', '8'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select></label>
      <label className="field">Notes<input className="input" value={form.note} onChange={set('note')} maxLength={300} autoComplete="off" /></label>
      {message && <p className={message.tone === 'red' ? 'notice notice-red' : 'notice'} role={message.tone === 'red' ? 'alert' : 'status'}>{message.text}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending || !form.guardian.trim() || !form.child.trim() || !form.phone.trim()}>{pending ? 'Saving…' : 'Save enquiry'}</button>
    </form>
  )
}
