'use client'

import { useState, useTransition } from 'react'
import { joinFamily } from './actions'

export function JoinForm({ hasLogin }: { hasLogin: boolean }) {
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  return (
    <form className="stack-16" onSubmit={(e) => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      setError('')
      start(async () => {
        const result = await joinFamily(form).catch((reason) => { if (String(reason?.digest).startsWith('NEXT_REDIRECT')) throw reason; return { error: 'We could not reach the school. Check your internet and try again.' } })
        if (result?.error) setError(result.error)
      })
    }}>
      <label className="field">Family code<input className="input" name="code" required maxLength={40} autoCapitalize="characters" autoComplete="off" placeholder="WR-F-…" /></label>
      <label className="field">Phone number<input className="input" name="phone" type="tel" required maxLength={20} autoComplete="tel" placeholder="0300 1234567" /></label>
      <p className="small muted">Use the number the school already has for you.</p>
      {!hasLogin && (
        <>
          <label className="field">Email<input className="input" name="email" type="email" required maxLength={200} autoComplete="email" /></label>
          <label className="field">Password<input className="input" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
        </>
      )}
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? 'Joining…' : 'Join'}</button>
    </form>
  )
}
