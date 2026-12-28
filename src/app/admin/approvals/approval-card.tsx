'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { decide, markOpened } from './actions'

export type ApprovalItem = {
  id: string; department: string; action: string; record: string; draft: string; reason: string; when: string
  status: 'pending' | 'approved' | 'rejected'; tone: 'amber' | 'green' | 'red'; label: string; whatsapp: { link: string; openedAt: string | null } | null; outdated: boolean
}

export function ApprovalCard({ item }: { item: ApprovalItem }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const choose = (decision: 'approved' | 'rejected') => start(async () => setError((await decide(item.id, decision)).error ?? ''))
  return (
    <article className="card stack-10">
      <div className="card-head">
        <div className="approval-title"><Chip tone="teal">{item.department}</Chip><b>{item.action}</b><span>· {item.record}</span></div>
        <div className="approval-side"><time>{item.when}</time><Chip tone={item.tone}>{item.label}</Chip></div>
      </div>
      <p className="draft" dir="auto">{item.draft}</p>
      <p className="small"><b>Reason:</b> {item.reason}</p>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {item.status === 'pending' && (
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => choose('approved')}>Approve</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => choose('rejected')}>Reject</button>
        </div>
      )}
      {item.outdated && <p className="notice">A payment was recorded after this was drafted, so it can’t be sent. Make a new one in Finance if it is still needed.</p>}
      {item.whatsapp && (
        <div className="button-row">
          <a className="btn btn-primary" href={item.whatsapp.link} target="_blank" rel="noreferrer" onClick={() => start(() => markOpened(item.id))}>Open in WhatsApp</a>
          <span className="small">{item.whatsapp.openedAt ? `Opened ${item.whatsapp.openedAt}. The app can’t tell whether it was sent.` : 'Not opened yet'}</span>
        </div>
      )}
    </article>
  )
}
