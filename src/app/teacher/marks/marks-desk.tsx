'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { change, readMarks, signed } from '@/lib/results/marks'
import type { Lesson, SetStatus, StudentMarks } from '@/lib/results/service'
import { draftMissing, saveComments, saveMarks, takeBack, type Result } from './actions'

const OFFLINE = 'That did not save. Check your internet and try again. Your words are still here.'
const savedWords = (students: StudentMarks[]) => Object.fromEntries(students.map((s) => [s.id, s.comment]))

export function MarksDesk({ lesson, status, students }: { lesson: Lesson; status: SetStatus; students: StudentMarks[] }) {
  const [marks, setMarks] = useState<Record<string, string> | null>(null) // open only while marks are edited
  const [words, setWords] = useState(() => savedWords(students))
  const [skipped, setSkipped] = useState<string[]>([])
  const [message, setMessage] = useState<Result>({})
  const [busy, setBusy] = useState(''), [pending, start] = useTransition()
  const file = useRef<HTMLInputElement>(null), known = useRef(savedWords(students))
  const open = status === 'draft', withMark = students.filter((s) => s.now !== null), missing = withMark.filter((s) => !words[s.id]?.trim())

  // Takes over what the server changed, such as new drafts, and keeps anything typed since.
  useEffect(() => {
    const before = known.current
    known.current = savedWords(students)
    setWords((now) => Object.fromEntries(students.map((s) => [s.id, now[s.id] === undefined || now[s.id] === before[s.id] ? s.comment : now[s.id]])))
  }, [students])

  const run = (name: string, action: () => Promise<Result>, done?: () => void) => {
    setMessage({}); setBusy(name)
    start(async () => {
      const result = await action().catch(() => ({ error: OFFLINE }))
      // In a transition of its own, so the message appears together with the new records and not before them.
      start(() => {
        setMessage(result); setBusy('')
        if (!result.error) done?.()
      })
    })
  }
  const load = async (chosen?: File) => {
    if (!chosen || !marks) return
    setMessage({}); setSkipped([])
    try {
      if (chosen.size > 200_000) throw new Error('This file is too big for one class.')
      const read = readMarks(await chosen.text(), students)
      setMarks({ ...marks, ...read.marks }); setSkipped(read.skipped)
      setMessage({ note: `${Object.keys(read.marks).length} marks loaded from the file. Check them, then save.` })
    } catch (problem) { setMessage({ error: (problem as Error).message }) }
    if (file.current) file.current.value = ''
  }
  const close = () => { setMarks(null); setSkipped([]) }
  const keep = (id: string) => { if (words[id] !== known.current[id]) saveComments(lesson, { [id]: words[id] }, false).then((r) => (r.error ? setMessage(r) : (known.current = { ...known.current, [id]: words[id] })), () => setMessage({ error: OFFLINE })) }

  return (
    <>
      {marks ? (
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run('marks', () => saveMarks(lesson, marks), close)}>{busy === 'marks' ? 'Saving…' : 'Save marks'}</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => { close(); setMessage({}) }}>Cancel</button>
          <label className="btn btn-secondary file-pick">Load marks from a file<input ref={file} type="file" accept=".csv,text/csv" disabled={pending} onChange={(e) => load(e.target.files?.[0])} /></label>
          <span className="small muted">A CSV file with the headings student_name and marks. Parents see marks as soon as you save.</span>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={pending || !open || !missing.length} onClick={() => run('draft', () => draftMissing(lesson))}>{busy === 'draft' ? 'Drafting…' : 'Draft comments with AI'}</button>
          <button type="button" className="btn btn-secondary" disabled={pending || !open || !withMark.length || missing.length > 0} onClick={() => run('send', () => saveComments(lesson, Object.fromEntries(withMark.map((s) => [s.id, words[s.id]])), true))}>
            {status === 'sent' ? 'Sent to admin' : status === 'published' ? 'Published' : busy === 'send' ? 'Sending…' : 'Send to admin for publishing'}
          </button>
          {open && <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => { setMessage({}); setMarks(Object.fromEntries(students.map((s) => [s.id, s.now === null ? '' : String(s.now)]))) }}>Edit marks</button>}
          {status === 'published' && <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => run('back', () => takeBack(lesson))}>Take back to correct</button>}
          <span className="small muted">{status === 'sent' ? 'The admin is reading these. Marks and comments are locked until then.' : 'The AI drafts from each student’s marks; you edit before they reach parents.'}</span>
        </div>
      )}
      {message.error && <p className="notice notice-red" role="alert">{message.error}</p>}
      {message.note && <p className="notice" role="status">{message.note}</p>}
      {skipped.length > 0 && <ul className="notice skipped">{skipped.map((s) => <li key={s}>{s}</li>)}</ul>}
      {students.length === 0 ? <div className="card body-text muted">No students are recorded in this class yet.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '20%' }}>Student</th><th style={{ width: '12%' }}>Last term</th><th style={{ width: '12%' }}>Mid-term</th><th style={{ width: '56%' }}>Report card comment</th></tr></thead>
            <tbody>
              {students.map((s) => {
                const d = change(s.before, s.now)
                return (
                  <tr key={s.id}>
                    <td><b>{s.name}</b></td><td data-label="Last term">{s.before ?? '–'}</td>
                    <td data-label="Mid-term">{marks
                      ? <input className="input mark-input" inputMode="numeric" maxLength={3} aria-label={`Mark for ${s.name}`} value={marks[s.id]} onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })} />
                      : <><b>{s.now ?? '–'}</b>{d !== null && <span className={d < 0 ? 'delta stat-red' : 'delta stat-green'}> {signed(d)}</span>}</>}</td>
                    <td className="ink-2 cell-wide">{s.now === null ? 'No mark yet' : open && !marks
                      ? <textarea className="comment-box" rows={2} maxLength={400} aria-label={`Comment for ${s.name}`} placeholder="Not drafted yet" disabled={busy === 'draft' || busy === 'send'} value={words[s.id] ?? ''} onChange={(e) => setWords({ ...words, [s.id]: e.target.value })} onBlur={() => keep(s.id)} />
                      : s.comment || 'Not drafted yet'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
