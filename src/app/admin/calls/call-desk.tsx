'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { REASONS, type Reason } from '@/lib/calls/script'
import type { CallDraft } from '@/lib/calls/service'
import { STATUS_LABEL, type CallStatus } from '@/lib/calls/status'
import { browserClient } from '@/lib/supabase/browser'
import { approve, checkEdit, generate, type DraftResult } from './actions'

export type CallStudent = { id: string; name: string; class: string; section: string; guardian: string; guardianId: string; hasLogin: boolean; optedOut: boolean; overdue: boolean }

type LiveCall = { id: string; status: CallStatus; note: string }

/** Whether this parent has the app open with calls turned on. */
function useOnline(guardianId: string | undefined) {
  const [state, setState] = useState<{ id: string; online: boolean } | null>(null)
  useEffect(() => {
    if (!guardianId) return
    const supabase = browserClient(), channel = supabase.channel(`guardian:${guardianId}`, { config: { private: true } })
    channel.on('presence', { event: 'sync' }, () => setState({ id: guardianId, online: Object.keys(channel.presenceState()).length > 0 }))
    void supabase.realtime.setAuth().then(() => channel.subscribe())
    return () => void supabase.removeChannel(channel)
  }, [guardianId])
  return state?.id === guardianId ? state?.online : undefined
}

export function CallDesk({ students, live, startStudent, startReason }: { students: CallStudent[]; live: LiveCall[]; startStudent?: string; startReason?: Reason }) {
  const start = students.find((s) => s.id === startStudent)
  const [cls, setCls] = useState(start?.class ?? '5')
  const [section, setSection] = useState(start?.section ?? 'B')
  const [search, setSearch] = useState('')
  const [studentId, setStudentId] = useState(start?.id)
  const [reason, setReason] = useState<Reason | undefined>(startReason)
  const [draft, setDraft] = useState<CallDraft | null>(null)
  const [text, setText] = useState('')
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState('')
  const [work, setWork] = useState<'writing' | 'checking' | 'approving' | null>(null)
  const [, startWork] = useTransition()
  // An answer that arrives after the admin moved to another student or reason is dropped.
  const turn = useRef(0)

  const student = students.find((s) => s.id === studentId)
  const shown = students.filter((s) => s.class === cls && s.section === section && s.name.toLowerCase().includes(search.trim().toLowerCase()))
  const online = useOnline(student?.hasLogin ? student.guardianId : undefined)
  const call = approved ? live.find((c) => c.id === draft?.id) : undefined
  const edited = !!draft && text.trim() !== draft.script
  const stopped = student?.optedOut ? `${student.guardian} opted out of automated calls, so the school can’t call them this way.`
    : reason === 'fee' && student && !student.overdue ? `${student.name} has no overdue fees, so there is nothing to remind the parent about.` : ''

  const clear = () => { turn.current++; setDraft(null); setText(''); setApproved(false); setError(''); setWork(null) }
  const run = (kind: 'writing' | 'checking', ask: () => Promise<DraftResult>) => {
    const mine = ++turn.current
    setWork(kind); setError(''); setApproved(false)
    startWork(async () => {
      const result = await ask().catch((): DraftResult => ({ error: 'The connection dropped. Please try again.' }))
      if (turn.current !== mine) return
      setWork(null)
      if ('error' in result) return setError(result.error)
      setDraft(result.draft); setText(result.draft.script)
    })
  }
  const onApprove = () => {
    if (!draft) return
    const mine = ++turn.current
    setWork('approving'); setError('')
    startWork(async () => {
      const result = await approve(draft.id, draft.script).catch(() => ({ error: 'The connection dropped. Please try again.' }))
      if (turn.current !== mine) return
      setWork(null)
      if ('error' in result) setError(result.error)
      else if (result.blocked.length) setError(`This call was blocked. ${result.blocked.join(' ')}`)
      else setApproved(true)
    })
  }

  const status = !student ? 'Pick a student first' : !reason ? 'Choose a reason first' : stopped ? 'This call can’t be made'
    : work === 'writing' ? 'Gemini is writing and checking the script…' : work === 'checking' ? 'Checking your edit…' : work === 'approving' ? 'Approving…'
    : !draft ? 'Generate the script first' : edited ? 'You changed the words. Check them again before approving.' : !draft.ok ? 'Change the words or regenerate the script'
    : approved ? (!call || call.status === 'approved' ? 'Approved. Recording the voice, then the call rings…' : call.status === 'ringing' ? `Ringing ${student.guardian}…`
      : call.status === 'answered' ? 'Answered · message playing' : `${STATUS_LABEL[call.status][1]}${call.note ? ` · ${call.note}` : ''}`)
    : `Ready to call ${student.guardian}`

  return (
    <div className="call-desk">
      <div className="call-steps">
        <section className="card stack-12">
          <h2 className="label">1. Choose the student</h2>
          <div className="call-find">
            <select className="input" aria-label="Class" value={cls} onChange={(e) => { setCls(e.target.value); setStudentId(undefined); clear() }}>
              {['3', '4', '5', '6', '7', '8'].map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
            <select className="input" aria-label="Section" value={section} onChange={(e) => { setSection(e.target.value); setStudentId(undefined); clear() }}>
              {['A', 'B', 'C'].map((s) => <option key={s} value={s}>Section {s}</option>)}
            </select>
            <input className="input" type="search" aria-label="Search this section" placeholder="Search this section" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {shown.length === 0 ? <p className="body-text muted">{search ? 'No student with this name in this section.' : 'No students in this section.'}</p> : (
            <div className="pick-grid">
              {shown.map((s) => (
                <button key={s.id} type="button" className="pick" aria-pressed={s.id === studentId} onClick={() => { setStudentId(s.id); clear() }}>{s.name}<small>{s.guardian}</small></button>
              ))}
            </div>
          )}
        </section>

        <section className="card stack-12">
          <h2 className="label">2. Reason for the call</h2>
          <div className="pill-row">
            {(Object.keys(REASONS) as Reason[]).map((r) => (
              <button key={r} type="button" className="pill" aria-pressed={r === reason} onClick={() => { setReason(r); clear() }}>{REASONS[r].label}</button>
            ))}
          </div>
          {reason && <p className="small">{REASONS[reason].note}</p>}
          {stopped && <p className="notice notice-amber">{stopped}</p>}
        </section>

        <section className="card stack-12" aria-busy={!!work}>
          <div className="card-head">
            <h2 className="label">3. Script, written by Gemini in real time</h2>
            <button type="button" className="btn btn-secondary btn-row" disabled={!student || !reason || !!stopped || !!work} onClick={() => run('writing', () => generate(student!.id, reason!, approved ? null : draft?.id ?? null))}>
              {work === 'writing' ? 'Writing…' : draft ? 'Regenerate' : 'Generate script'}
            </button>
          </div>
          {draft ? (
            <>
              <textarea className="script-box" aria-label="Call script" dir="auto" value={text} readOnly={!!work || approved} onChange={(e) => setText(e.target.value)} />
              <p className="hint">You can edit the script. The Gemini voice reads exactly this text, and the call opens by saying it is automated.</p>
            </>
          ) : work === 'writing' ? <div className="skeleton script-wait" /> : <p className="body-text muted">Pick a student and a reason, then generate the script.</p>}
          {draft && !edited && !work && draft.ok && <p className="checks-ok">Both checks passed: the school’s rules and the tone.</p>}
          {draft && !edited && !work && !draft.ok && <div className="notice notice-red" role="alert"><b>This script is blocked.</b><ul>{draft.reasons.map((r) => <li key={r}>{r}</li>)}</ul></div>}
          {error && <p className="notice notice-red" role="alert">{error}</p>}
          <div className="button-row">
            <button type="button" className="btn btn-call" disabled={!draft?.ok || edited || approved || !!work || !!stopped} onClick={onApprove}>{work === 'approving' ? 'Approving…' : 'Approve and call parent'}</button>
            {edited && <button type="button" className="btn btn-secondary" disabled={!!work || !text.trim()} onClick={() => run('checking', () => checkEdit(draft!.id, text))}>Check this edit</button>}
            <span className="small" role="status">{status}</span>
          </div>
          {draft?.ok && !approved && student && online !== true && <p className="small">{student.hasLogin ? `${student.guardian} is not online, so the call will ring but nobody will hear it.` : `${student.guardian} has not joined the app yet, so nobody will hear this call.`}</p>}
        </section>
      </div>

      <aside className="call-preview" aria-label="Parent’s phone, preview">
        <div className="phone-frame">
          {call?.status === 'ringing' ? (
            <div className="phone-screen phone-call">
              <span>Incoming call</span><div className="call-logo" aria-hidden="true">WR</div><strong>Wise and Rise School</strong><span>In-app call</span>
              <div className="phone-rings">Ringing on the parent’s phone</div>
            </div>
          ) : call?.status === 'answered' ? (
            <div className="phone-screen phone-call">
              <strong>Wise and Rise School</strong><span>AI voice message playing</span><p className="call-words" dir="auto">{draft!.script}</p>
            </div>
          ) : (
            <div className="phone-screen">
              <strong>{student?.guardian ?? 'No parent chosen'}</strong>
              {student && <span className={online ? 'is-online' : undefined}>{!student.hasLogin ? 'Not in the app yet' : online === undefined ? 'Checking…' : online ? 'Online now' : 'Not online'}</span>}
              <p>{!student ? 'Pick a student to see who the school will call.' : call ? `Last call: ${STATUS_LABEL[call.status][1]}` : 'The call rings in this parent’s Wise and Rise page. It is not a telephone call.'}</p>
            </div>
          )}
        </div>
        <span className="small">Parent’s phone · preview</span>
      </aside>
    </div>
  )
}
