import { MeetingCard } from '@/components/meeting-card'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { meetingRequests } from '@/lib/meetings/service'
import { userClient } from '@/lib/supabase/server'
import { Documents, type Doc } from './documents'
import { NoticeDesk } from './notice-desk'
import { Questions } from './questions'
import { TryQuestion } from './try-question'

type Row = { id: string; text: string; outcome: string; created_at: string; guardians: { name: string } }

// A notice is searched for, then written.
export const maxDuration = 60
const ROOMS = ['3', '4', '5', '6', '7', '8'].flatMap((c) => ['A', 'B', 'C'].map((s) => `${c}-${s}`))

export default async function CommunicationPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const [docs, questions, meetings] = await Promise.all([
    supabase.from('documents').select('id,title,status,is_test').order('created_at').order('title').overrideTypes<Doc[], { merge: false }>(),
    supabase.from('questions').select('id,text,outcome,created_at,guardians(name)').neq('outcome', 'answered').is('handled_at', null).order('created_at', { ascending: false }).limit(100).overrideTypes<Row[], { merge: false }>(),
    meetingRequests({ waitingOnly: true }),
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
      <NoticeDesk rooms={ROOMS} />
      <section className="stack-12" aria-labelledby="meetings">
        <h2 className="label" id="meetings">Meeting requests</h2>
        {meetings.length === 0 && <div className="card body-text muted">No meeting requests are waiting.</div>}
        {meetings.map((m) => <MeetingCard key={m.id} m={m} showWith />)}
      </section>
    </>
  )
}
