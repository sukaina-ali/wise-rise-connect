import { Suspense } from 'react'
import { ChildSwitch } from '@/components/child-switch'
import { requireRole } from '@/lib/auth'
import { LAST_TERM, SUBJECTS, TERM, type SubjectMark } from '@/lib/results/marks'
import { resultSummary } from '@/lib/results/service'
import { userClient } from '@/lib/supabase/server'

export const maxDuration = 60
type Row = { id: string; name: string; class: string; section: string; marks: { subject: string; term: string; score: number }[]; comments: { body: string; comment_sets: { subject: string; term: string } }[] }

export default async function ParentResultsPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole('parent')
  const [{ data, error }, { child }] = await Promise.all([
    // The database gives a parent only their own children, and only comments that were approved.
    (await userClient()).from('students').select('id,name,class,section,marks(subject,term,score),comments(body,comment_sets(subject,term))').order('name').overrideTypes<Row[], { merge: false }>(),
    searchParams,
  ])
  if (error) throw new Error('Could not read the results')
  const selected = data.find((c) => c.id === child)?.id ?? null
  return (
    <>
      <ChildSwitch items={data} selected={selected} path="/parent/results" />
      <main className="parent-main">
        {data.filter((c) => !selected || c.id === selected).map((c) => {
          const score = (subject: string, term: string) => c.marks.find((m) => m.subject === subject && m.term === term)?.score ?? null
          const marks = SUBJECTS.flatMap((subject): SubjectMark[] => { const now = score(subject, TERM); return now === null ? [] : [{ subject, now, before: score(subject, LAST_TERM) }] })
          const comments = c.comments.filter((x) => x.comment_sets.term === TERM)
          return (
            <article key={c.id} className="parent-card result-card">
              <b>{c.name} · {TERM}</b>
              {marks.length === 0 ? <span>No marks for this term yet. They show here once the teacher saves them.</span> : (
                <>
                  <p className="result-marks">{marks.map((m) => `${m.subject} ${m.now}`).join(' · ')}</p>
                  <div className="result-summary"><Suspense fallback="Writing a short summary…"><Summary parent={parent.id} child={{ id: c.id, name: c.name }} marks={marks} /></Suspense></div>
                  {comments.length === 0 && <p className="result-comment">Teacher comment: not published yet</p>}
                  {comments.map((x) => <p key={x.comment_sets.subject} className="result-comment">{comments.length > 1 ? `${x.comment_sets.subject} teacher` : 'Teacher'} comment: {x.body}</p>)}
                </>
              )}
            </article>
          )
        })}
        {data.length === 0 && <div className="parent-card"><b>No children linked yet</b><span>Please ask the school office for help.</span></div>}
      </main>
    </>
  )
}

async function Summary({ parent, child, marks }: { parent: string; child: { id: string; name: string }; marks: SubjectMark[] }) {
  const text = await resultSummary(parent, child, marks)
  return text ? `AI summary: ${text}` : 'The AI summary is not available right now. The marks above are complete.'
}
