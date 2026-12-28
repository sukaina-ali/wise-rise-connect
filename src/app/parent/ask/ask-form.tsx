'use client'

import { useState, useTransition } from 'react'
import { EXAMPLES } from '@/lib/assistant/answer'
import { sendQuestion } from './actions'

export function AskForm({ showExamples }: { showExamples: boolean }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const send = (question: string) => {
    setText(question); setError('')
    start(async () => {
      // The words stay in the box until the school has them.
      const result = await sendQuestion(question).catch(() => ({ error: 'Your question could not be sent. Check your internet and try again.' }))
      if (result.error) setError(result.error)
      else setText('')
    })
  }
  return (
    <>
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(text) }}>
        <label htmlFor="question">Your question</label>
        <textarea id="question" dir="auto" rows={2} minLength={3} maxLength={500} required value={text} readOnly={pending} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary" disabled={pending}>{pending ? 'Looking in the documents…' : 'Send'}</button>
      </form>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {showExamples && EXAMPLES.map((q) => <button key={q} type="button" className="ask-example" disabled={pending} onClick={() => send(q)}>{q}</button>)}
    </>
  )
}
