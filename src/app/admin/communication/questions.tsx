'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { markHandled } from './actions'

export type Question = { id: string; text: string; sensitive: boolean; guardian: string; when: string }

export function Questions({ items }: { items: Question[] }) {
  return (
    <section className="card stack-10" aria-labelledby="escalated">
      <h2 className="label" id="escalated">Questions for the office</h2>
      {items.length === 0 && <p className="body-text muted">No questions are waiting.</p>}
      <ul className="question-list">{items.map((q) => <Item key={q.id} q={q} />)}</ul>
    </section>
  )
}
function Item({ q }: { q: Question }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return (
    <li>
      <div><Chip tone={q.sensitive ? 'red' : 'amber'}>{q.sensitive ? 'Sensitive' : 'Not in the documents'}</Chip><p dir="auto">{q.text}</p><small>{q.guardian} · {q.when}</small>{error && <small role="alert">{error}</small>}</div>
      <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={() => start(async () => setError((await markHandled(q.id).catch(() => ({ error: 'That did not save. Please try again.' }))).error ?? ''))}>{pending ? 'Saving…' : 'Mark handled'}</button>
    </li>
  )
}
