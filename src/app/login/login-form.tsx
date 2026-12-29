'use client'

import Link from 'next/link'
import { startTransition, useActionState, useState, type FormEvent } from 'react'
import { DEMO_PASSWORD } from '@/lib/demo/accounts'
import { signIn, type LoginState } from './actions'

const roles = [
  { value: 'admin', label: 'School administrator', who: 'Office dashboards, approvals and AI calls' },
  { value: 'teacher', label: 'Teacher', who: 'Mrs. Hina Aslam · class teacher, 5-B' },
  { value: 'parent', label: 'Parent', who: 'Mr. Imran Raza · father of Ali (5-B) and Sara (3-A)' },
]

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {})
  const [role, setRole] = useState('admin')
  const [password, setPassword] = useState('')
  const [own, setOwn] = useState(false)

  // Submitting this way stops React from clearing the form, so a wrong password keeps the chosen role.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => action(form))
  }

  return (
    <form action={action} onSubmit={submit} className="stack-16">
      {own ? (
        <label className="field">Email<input className="input" type="email" name="email" autoComplete="email" required /><input type="hidden" name="role" value="own" /></label>
      ) : (
        <fieldset className="role-list">
          <legend className="label">Sign in as</legend>
          {roles.map((r) => (
            <label key={r.value} className="role-card">
              <input type="radio" name="role" value={r.value} aria-label={r.label} checked={role === r.value} onChange={() => setRole(r.value)} />
              {r.label}
              <span>{r.who}</span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="field">
        Password
        <input className="input" type="password" name="password" autoComplete="current-password" required
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {!own && <p className="notice">Demo password for all three roles: <strong className="select-all">{DEMO_PASSWORD}</strong></p>}
      {state.error && <p className="notice notice-red" role="alert">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending || !password}>{pending ? 'Signing in…' : 'Sign in'}</button>
      <div className="login-links">
        <button type="button" className="btn-link" onClick={() => setOwn(!own)}>{own ? 'Use a demo login' : 'Use my own email'}</button>
        <Link className="btn-link" href="/join">Join with a family code</Link>
      </div>
    </form>
  )
}
