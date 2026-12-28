'use client'

import { useState, useTransition } from 'react'
import { CallButton } from '@/components/call-button'
import { newCode } from './actions'
import { AttendanceBar, type ClassDay } from './attendance-bar'

export type RosterRow = { id: string; name: string; roll: string; class: string; section: string; familyId: string; family: string; children: number; code: string; guardians: { id: string; name: string; phone: string; joined: boolean }[] }

export function Roster({ rows, days }: { rows: RosterRow[]; days: ClassDay[] }) {
  const [cls, setCls] = useState('5'), [section, setSection] = useState('B')
  const [asking, setAsking] = useState(''), [error, setError] = useState('')
  const [pending, start] = useTransition()
  const shown = rows.filter((r) => r.class === cls && r.section === section)
  const replace = (family: string) => start(async () => {
    setError((await newCode(family).catch(() => ({ error: 'The code was not changed. Check your internet and try again.' }))).error ?? '')
    setAsking('')
  })
  return (
    <>
      <div className="filters">
        <label className="label">Class
          <select className="input" value={cls} onChange={(e) => { setCls(e.target.value); setAsking('') }}>{['3', '4', '5', '6', '7', '8'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select>
        </label>
        <label className="label">Section
          <select className="input" value={section} onChange={(e) => { setSection(e.target.value); setAsking('') }}>{['A', 'B', 'C'].map((s) => <option key={s} value={s}>Section {s}</option>)}</select>
        </label>
        <p className="filters-note">One family code links all siblings to a parent account. Up to 2 guardians per family. Regenerate a code if it leaks.</p>
      </div>
      {shown.length > 0 && <AttendanceBar key={cls + section} cls={cls} section={section} day={days.find((d) => d.class === cls && d.section === section)} />}
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {shown.length === 0 ? <div className="card body-text muted">No students in Class {cls}-{section} yet. Upload a fee list on the Finance page to add them.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '20%' }}>Student</th><th style={{ width: '9%' }}>Roll no.</th><th style={{ width: '20%' }}>Family</th><th style={{ width: '15%' }}>Family code</th><th style={{ width: '18%' }}>Guardians</th><th style={{ width: '18%' }}>Action</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.name}</b></td>
                  <td data-label="Roll no.">{r.roll}</td>
                  <td>{r.family}{r.children > 1 && ` · ${r.children} children`}</td>
                  <td className="mono">{r.code}</td>
                  <td className="cell-wide" data-label="Guardians">{r.guardians.length} of 2{r.guardians.map((g) => <small key={g.phone}>{g.name} · <span className="nowrap">{g.phone}</span>{g.joined && ' · in the app'}</small>)}</td>
                  <td className="cell-wide">
                    {asking === r.id ? (
                      <div className="row-actions">
                        <small>The old code stops working at once.</small>
                        <button type="button" className="btn btn-primary btn-row" disabled={pending} onClick={() => replace(r.familyId)}>{pending ? 'Replacing…' : 'Yes, replace it'}</button>
                        <button type="button" className="btn-link" disabled={pending} onClick={() => setAsking('')}>Cancel</button>
                      </div>
                    ) : (
                      <div className="row-actions">
                        <button type="button" className="btn btn-secondary btn-row" disabled={pending} onClick={() => setAsking(r.id)}>New code</button>
                        {r.guardians.filter((g) => g.joined).map((g) => <CallButton key={g.id} guardian={g.id} name={g.name} />)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">{shown.length} {shown.length === 1 ? 'student' : 'students'} in Class {cls}-{section}.</p>
    </>
  )
}
