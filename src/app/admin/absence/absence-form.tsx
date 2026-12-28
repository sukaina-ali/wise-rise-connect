'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition, type ReactNode } from 'react'
import { PERIOD_TIMES } from '@/lib/teaching/day'
import { recordAbsence } from './actions'

type Props = { teachers: { id: string; name: string; subject: string }[]; teacher: string; period: number; today: string; children: ReactNode }

/** The result below belongs to the chosen teacher and period, so it goes away when another one is chosen. */
export function AbsenceForm({ teachers, teacher, period, today, children }: Props) {
  const router = useRouter()
  const [who, setWho] = useState(teacher), [when, setWhen] = useState(period)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const record = () => start(async () => {
    const problem = (await recordAbsence(who, when).catch(() => ({ error: 'The absence was not saved. Check your internet and try again.' }))).error ?? ''
    setError(problem)
    if (!problem) router.push(`/admin/absence?teacher=${who}&period=${when}`)
  })
  return (
    <>
      <div className="card absence-form">
        <label className="label">Absent teacher
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.subject}</option>)}</select>
        </label>
        <label className="label">Period
          <select className="input" value={when} onChange={(e) => setWhen(Number(e.target.value))}>{PERIOD_TIMES.map((time, i) => <option key={time} value={i + 1}>Period {i + 1} · {time}</option>)}</select>
        </label>
        <span className="absence-day">Today, {today}</span>
        <button type="button" className="btn btn-primary" disabled={pending} onClick={record}>{pending ? 'Saving…' : 'Record absence and find cover'}</button>
      </div>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {who === teacher && when === period && children}
    </>
  )
}
