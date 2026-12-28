import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { whatsappLink } from '@/lib/finance/messages'
import { userClient } from '@/lib/supabase/server'
import { ApprovalCard, type ApprovalItem } from './approval-card'

type Row = {
  id: string; department: string; action: string; record_label: string; draft: string; reason: string; status: ApprovalItem['status']; created_at: string
  messages: { opened_at: string | null; body: string; guardians: { phone_e164: string } } | null
}

export default async function ApprovalsPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const columns = 'id,department,action,record_label,draft,reason,status,created_at,messages(opened_at,body,guardians(phone_e164))'
  const [waiting, decided] = await Promise.all([
    supabase.from('approvals').select(columns).eq('status', 'pending').order('created_at', { ascending: false }).overrideTypes<Row[], { merge: false }>(),
    supabase.from('approvals').select(columns).neq('status', 'pending').order('decided_at', { ascending: false }).limit(20).overrideTypes<Row[], { merge: false }>(),
  ])
  if (waiting.error || decided.error) throw new Error('Could not read the approval queue')
  const item = (r: Row): ApprovalItem => ({
    id: r.id, department: r.department, action: r.action, record: r.record_label, draft: r.draft, reason: r.reason, status: r.status, when: formatWhen(r.created_at),
    whatsapp: r.messages && { link: whatsappLink(r.messages.guardians.phone_e164, r.messages.body), openedAt: r.messages.opened_at && formatWhen(r.messages.opened_at) },
  })
  return (
    <>
      <PageHeader title="Approvals" sub="Everything drafted by AI or staff waits here for you" />
      <p className="notice">Drafts from every department wait here. Decisions are recorded in the audit log. Approving does not send a message: open it in WhatsApp, then press send there.</p>
      {waiting.data.length === 0 && <div className="card body-text muted">Nothing waiting for approval.</div>}
      {[...waiting.data, ...decided.data].map((r) => <ApprovalCard key={r.id} item={item(r)} />)}
    </>
  )
}
