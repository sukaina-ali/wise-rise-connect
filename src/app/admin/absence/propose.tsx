'use client'

import { useState, useTransition } from 'react'
import { proposeCover } from './actions'

type Props = { teacher: string; period: number; substitute: string; name: string; state: 'open' | 'proposed' | 'closed' }

export function Propose({ teacher, period, substitute, name, state }: Props) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const send = () => start(async () => setError((await proposeCover(teacher, period, substitute).catch(() => ({ error: 'That did not work. Check your internet and try again.' }))).error ?? ''))
  if (state === 'closed') return null
  return (
    <>
      <button type="button" className="btn btn-secondary btn-row" disabled={pending || state === 'proposed'} onClick={send}>{state === 'proposed' ? 'Proposed' : pending ? 'Sending…' : 'Propose'}<span className="sr-only"> {name}</span></button>
      {error && <small className="stat-red" role="alert">{error}</small>}
    </>
  )
}
