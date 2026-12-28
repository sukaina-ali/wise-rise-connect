'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { EXAMPLES, type Answer } from '@/lib/assistant/answer'
import { tryQuestion } from './actions'

const TAG = { answered: ['green', 'Answered from documents'], not_found: ['amber', 'Not in the documents'], sensitive: ['red', 'Sensitive, goes to a person'] } as const

export function TryQuestion() {
  const [question, setQuestion] = useState('')
  const [reply, setReply] = useState<{ result?: Answer; error?: string } | null>(null)
  const [pending, start] = useTransition()
  const ask = (q: string) => {
    setQuestion(q); setReply(null)
    start(async () => setReply(await tryQuestion(q).catch(() => ({ error: 'The assistant could not be reached. Please try again.' }))))
  }
  return (
    <section className="card split-420" aria-labelledby="try">
      <h2 className="label" id="try">Try a parent question</h2>
      <div className="pill-row">{EXAMPLES.map((q) => <button key={q} type="button" className="pill" aria-pressed={q === question} disabled={pending} onClick={() => ask(q)}>{q}</button>)}</div>
      {!question && <p className="body-text muted">Pick a question. Answers come only from approved school documents, with the source shown. Unknown or sensitive questions are escalated, never guessed. Parents ask the same assistant in their app.</p>}
      {question && <div className="bubble-ask">{question}</div>}
      <div role="status">
        {pending && !reply && <p className="small muted">Looking in the documents…</p>}
        {reply?.error && <p className="notice notice-red">{reply.error}</p>}
        {reply?.result && (
          <div className="bubble-answer">
            <Chip tone={TAG[reply.result.outcome][0]}>{TAG[reply.result.outcome][1]}</Chip>
            <p>{reply.result.answer}</p>
            <small>{reply.result.sources.length ? `Source: ${reply.result.sources.join('; ')}` : 'This was only a try-out, so nothing was passed on.'}</small>
          </div>
        )}
      </div>
    </section>
  )
}
