'use client'

import { useRef, useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { ENQUIRY_STATUS, type EnquiryStatus } from '@/lib/admissions/follow-up'
import { addTask, sendFollowUp, setStatus, type Result } from './actions'

export type Enquiry = { id: string; guardian: string; child: string; cls: string; note: string; status: EnquiryStatus; taskDue: string | null; queued: boolean }
type Draft = { text?: string; source?: string; error?: string }
const CHOICES: EnquiryStatus[] = ['new', 'contacted', 'visit', 'closed']

export function EnquiryDesk({ enquiries }: { enquiries: Enquiry[] }) {
  const [openId, setOpenId] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null) // null while Gemini writes
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const latest = useRef(0), card = useRef<HTMLElement>(null)
  const open = enquiries.find((e) => e.id === openId)

  const write = async (id: string) => {
    const mine = ++latest.current
    setOpenId(id); setDraft(null); setError('')
    requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'nearest' }))
    const answer: Draft = await fetch('/api/follow-up', { method: 'POST', body: id }).then((r) => r.json()).catch(() => ({ error: 'The follow-up could not be written. Check your internet and try again.' }))
    if (mine === latest.current) setDraft(answer) // another enquiry may have been opened since
  }
  const run = (action: () => Promise<Result>) => start(async () => setError((await action().catch(() => ({ error: 'That did not work. Check your internet and try again.' }))).error ?? ''))

  return (
    <div className="split-520 stack-12">
      {enquiries.length === 0 ? <div className="card body-text muted">No enquiries yet. Add the first one with the form.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '30%' }}>Guardian</th><th style={{ width: '22%' }}>Child</th><th style={{ width: '22%' }}>Status</th><th style={{ width: '26%' }}>Action</th></tr></thead>
            <tbody>
              {enquiries.map((e) => (
                <tr key={e.id}>
                  <td><b>{e.guardian}</b><small>{e.note}</small></td><td>{e.child} · Class {e.cls}</td>
                  <td><Chip tone={ENQUIRY_STATUS[e.status][0]}>{ENQUIRY_STATUS[e.status][1]}</Chip></td>
                  <td><button type="button" className="btn btn-secondary btn-row" disabled={openId === e.id && !draft} onClick={() => write(e.id)}>Draft follow-up<span className="sr-only"> for {e.guardian}</span></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <section className="card card-open" ref={card} aria-label={`Follow-up for ${open.guardian}`}>
          <div className="card-head"><h2 className="label">Follow-up for {open.guardian}</h2>{draft?.text && <Chip tone="amber">AI draft · needs approval</Chip>}</div>
          {!draft && <p className="draft draft-large muted" role="status">Gemini is writing the follow-up. This usually takes 5 to 15 seconds.</p>}
          {draft?.error && <p className="notice notice-red" role="alert">{draft.error}</p>}
          {draft?.text && <><p className="draft draft-large">{draft.text}</p><p className="hint">Source: {draft.source} · Admission is never promised</p></>}
          <div className="button-row">
            {draft?.text && <button type="button" className="btn btn-primary" disabled={pending || open.queued} onClick={() => run(() => sendFollowUp(open.id))}>{open.queued ? 'In approval queue' : 'Send to approval queue'}</button>}
            {open.status !== 'closed' && <button type="button" className="btn btn-secondary" disabled={pending || !!open.taskDue} onClick={() => run(() => addTask(open.id))}>{open.taskDue ? `Follow-up task due ${open.taskDue}` : 'Create follow-up task'}</button>}
            <label className="field status-field">Status
              <select className="input" value={open.status} disabled={pending} onChange={(e) => { const status = e.target.value; run(() => setStatus(open.id, status)) }}>
                {open.status === 'follow_up' && <option value="follow_up" disabled>{ENQUIRY_STATUS.follow_up[1]}</option>}
                {CHOICES.map((s) => <option key={s} value={s}>{ENQUIRY_STATUS[s][1]}</option>)}
              </select>
            </label>
          </div>
          {error && <p className="notice notice-red" role="alert">{error}</p>}
        </section>
      )}
    </div>
  )
}
