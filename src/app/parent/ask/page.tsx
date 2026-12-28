import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'
import { AskForm } from './ask-form'

type Row = { id: string; text: string; answer: string; source_titles: string[]; outcome: 'answered' | 'not_found' | 'sensitive'; handled_at: string | null; created_at: string }

export default async function AskPage() {
  await requireRole('parent')
  const { data, error } = await (await userClient()).from('questions').select('id,text,answer,source_titles,outcome,handled_at,created_at')
    .order('created_at', { ascending: false }).limit(20).overrideTypes<Row[], { merge: false }>()
  if (error) throw new Error('Could not read the questions')
  return (
    <main className="parent-main parent-first">
      <p className="small muted">Ask the school. Answers come only from the school’s documents.</p>
      <AskForm showExamples={data.length === 0} />
      {data.map((q) => (
        <article key={q.id} className="parent-card answer-card">
          <b dir="auto">{q.text}</b>
          <p dir="auto">{q.answer}</p>
          <small>{q.outcome === 'answered' ? `Source: ${q.source_titles.join('; ')}` : q.handled_at ? 'Handled by the office' : 'Waiting for the office'} · {formatWhen(q.created_at)}</small>
        </article>
      ))}
    </main>
  )
}
