'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Chip, type Tone } from '@/components/chip'
import { approve } from '../calls/actions'
import { decide, writeAbsence } from './actions'
import type { ApprovalItem } from './approval-card'

export type CallItem = { id: string; to: string; joined: boolean; script: string | null; checked: boolean; reasons: string[]; writing: boolean; result: { tone: Tone; label: string } | null }

/** An absence call: Gemini writes it, an admin approves it, and the calling rules are checked again before it rings. */
export function CallCard({ item, call }: { item: ApprovalItem; call: CallItem }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const waiting = item.status === 'pending', writing = waiting && call.writing
  useEffect(() => {
    if (!writing) return
    const timer = setInterval(() => router.refresh(), 5000)
    return () => clearInterval(timer)
  }, [writing, router])
  const run = (work: () => Promise<{ error?: string }>) => start(async () => setError((await work().catch(() => ({ error: 'That did not work. Check your internet and try again.' }))).error ?? ''))
  return (
    <article className="card stack-10">
      <div className="card-head">
        <div className="approval-title"><Chip tone="teal">{item.department}</Chip><b>{item.action}</b><span>· {item.record}</span></div>
        <div className="approval-side"><time>{item.when}</time><Chip tone={item.tone}>{item.label}</Chip></div>
      </div>
      {call.script ? <p className="draft" dir="auto">{call.script}</p>
        : waiting && <p className="small muted" role="status">{writing ? 'Gemini is writing this call. It appears here by itself.' : 'The words of this call are not written yet.'}</p>}
      <p className="small"><b>Absence check</b> · in-app call to {call.to}</p>
      {waiting && !call.joined && <p className="notice">{call.to} has not joined the app yet, so nobody will hear this call. Please contact the family another way.</p>}
      <p className="small"><b>Reason:</b> {item.reason}</p>
      {waiting && call.reasons.length > 0 && <div className="notice notice-red" role="alert">{call.checked ? 'It can’t ring now. ' : 'This script did not pass the checks. '}{call.reasons.join(' ')}</div>}
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {waiting && (
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={pending || !call.checked} onClick={() => run(async () => { const r = await approve(call.id, call.script!); return 'error' in r ? r : {} })}>Approve and call parent</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => run(() => decide(item.id, 'rejected'))}>Reject</button>
          {!call.checked && !writing && <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => run(() => writeAbsence(call.id))}>{pending ? 'Working…' : call.script ? 'Write it again' : 'Write the script'}</button>}
        </div>
      )}
      {call.result && <p className="small">Call: <Chip tone={call.result.tone}>{call.result.label}</Chip></p>}
    </article>
  )
}
