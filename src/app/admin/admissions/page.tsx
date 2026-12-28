import { PageHeader } from '@/components/page-header'
import { shownStatus, type EnquiryStatus } from '@/lib/admissions/follow-up'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, shortDay } from '@/lib/dates'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import { EnquiryDesk } from './enquiry-desk'
import { NewEnquiry } from './new-enquiry'

type Row = { id: string; guardian_name: string; child_name: string; class: string; note: string; status: EnquiryStatus; tasks: { due_on: string; done_at: string | null }[] }

export default async function AdmissionsPage() {
  await requireRole('admin')
  const supabase = await userClient(), today = dayInKarachi(new Date())
  const [rows, waiting] = await Promise.all([
    fetchAll<Row>((from, to) => supabase.from('enquiries').select('id,guardian_name,child_name,class,note,status,tasks(due_on,done_at)').order('created_at', { ascending: false }).order('id').range(from, to).overrideTypes<Row[], { merge: false }>()),
    supabase.from('approvals').select('subject_id').eq('subject_type', 'enquiry').eq('status', 'pending'),
  ])
  if (waiting.error) throw new Error('Could not read the enquiries')
  const queued = new Set(waiting.data.map((w) => w.subject_id))
  const enquiries = rows.map((r) => {
    const due = r.tasks.find((t) => !t.done_at)?.due_on ?? null
    return { id: r.id, guardian: r.guardian_name, child: r.child_name, cls: r.class, note: r.note || 'New enquiry', status: shownStatus(r.status, due, today), taskDue: due && shortDay(due), queued: queued.has(r.id) }
  })
  return (
    <>
      <PageHeader title="Admissions" sub="Enquiries and follow-ups" />
      <div className="split split-top">
        <EnquiryDesk enquiries={enquiries} />
        <NewEnquiry />
      </div>
    </>
  )
}
