'use client'

import { useState, useTransition } from 'react'
import { reopenAttendance } from './actions'

export type ClassDay = { class: string; section: string; locked: boolean; at: string; absent: { name: string; noCall: boolean }[] }

export function AttendanceBar({ cls, section, day }: { cls: string; section: string; day?: ClassDay }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const reopen = () => start(async () => setError((await reopenAttendance(cls, section).catch(() => ({ error: 'It was not reopened. Check your internet and try again.' }))).error ?? ''))
  const names = day?.absent.map((a) => a.name).join(', '), silent = day?.absent.filter((a) => a.noCall) ?? []
  return (
    <section className="card attendance-bar" aria-label="Attendance today">
      <div>
        <b>Attendance today</b>
        <p>{!day ? 'Not submitted yet.' : !day.locked ? 'Reopened. Waiting for the class teacher to submit it again.' : `Submitted at ${day.at} · ${day.absent.length ? `${day.absent.length} absent: ${names}` : 'everyone present'}`}</p>
        {day?.locked && silent.length > 0 && <p className="stat-amber">{silent.map((a) => a.name).join(', ')}: no automated call, because the guardian opted out. Please contact them another way.</p>}
        {error && <p className="stat-red" role="alert">{error}</p>}
      </div>
      {day?.locked && <button type="button" className="btn btn-secondary btn-small" disabled={pending} onClick={reopen}>{pending ? 'Reopening…' : 'Reopen'}</button>}
    </section>
  )
}
