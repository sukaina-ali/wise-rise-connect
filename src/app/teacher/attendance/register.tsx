'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { attendanceNote } from '@/lib/teaching/day'
import { submitAttendance } from './actions'

type Props = { students: { id: string; name: string }[]; startAbsent: string[]; submitted: boolean; reopened: boolean }

export function Register({ students, startAbsent, submitted, reopened }: Props) {
  const [absent, setAbsent] = useState(startAbsent)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const toggle = (id: string) => setAbsent((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))
  const submit = () => start(async () => setError((await submitAttendance(absent).catch(() => ({ error: 'That did not reach the school. Check your internet and submit again.' }))).error ?? ''))
  return (
    <>
      {reopened && <p className="notice notice-amber">The office reopened this class. Correct it and submit again.</p>}
      <div className="register">
        {students.map((s) => {
          const away = absent.includes(s.id)
          return (
            <button key={s.id} type="button" className="register-row" aria-pressed={away} disabled={submitted || pending} onClick={() => toggle(s.id)}>
              {s.name}<Chip tone={away ? 'solid-red' : 'green'}>{away ? 'Absent' : 'Present'}</Chip>
            </button>
          )
        })}
      </div>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      <div className="button-row">
        <button type="button" className="btn btn-primary" disabled={submitted || pending} onClick={submit}>{pending ? 'Submitting…' : 'Submit attendance'}</button>
        <span className="register-note" role="status">{attendanceNote({ submitted, absent: absent.length })}</span>
      </div>
    </>
  )
}
