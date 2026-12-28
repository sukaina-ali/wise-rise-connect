import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'
import { Documents, type Doc } from './documents'
import { Questions } from './questions'
import { TryQuestion } from './try-question'

type Row = { id: string; text: string; outcome: string; created_at: string; guardians: { name: string } }

export default async function CommunicationPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const [docs, questions] = await Promise.all([
    supabase.from('documents').select('id,title,status,is_test').order('created_at').order('title').overrideTypes<Doc[], { merge: false }>(),
    supabase.from('questions').select('id,text,outcome,created_at,guardians(name)').neq('outcome', 'answered').is('handled_at', null).order('created_at', { ascending: false }).limit(100).overrideTypes<Row[], { merge: false }>(),
  ])
  if (docs.error || questions.error) throw new Error('Could not read the documents and questions')
  const order = (d: Doc) => (d.is_test ? 2 : d.status === 'archived' ? 1 : 0)
  // Sensitive questions come first.
  const items = questions.data.map((q) => ({ id: q.id, text: q.text, sensitive: q.outcome === 'sensitive', guardian: q.guardians.name, when: formatWhen(q.created_at) })).sort((a, b) => Number(b.sensitive) - Number(a.sensitive))
  return (
    <>
      <PageHeader title="Parent communication" sub="Answers from approved school documents only" />
      <div className="split split-top"><TryQuestion /><Documents docs={[...docs.data].sort((a, b) => order(a) - order(b))} /></div>
      <Questions items={items} />
    </>
  )
}
