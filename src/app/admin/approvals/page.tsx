import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { whatsappLink } from '@/lib/finance/messages'
import { userClient } from '@/lib/supabase/server'
import { shownStatus, STATUS_LABEL } from '@/lib/calls/status'
import { ApprovalCard, type ApprovalItem } from './approval-card'
import { CallCard, type CallItem } from './call-card'

const STATUS = { pending: ['amber', 'Pending'], approved: ['green', 'Approved'], rejected: ['red', 'Rejected'] } as const
// Two tries at a script, each with its checks, are over by then.
const WRITING_MS = 90_000

type Row = {
  id: string; department: string; action: string; record_label: string; draft: string; reason: string; status: ApprovalItem['status']; created_at: string; subject_type: string; subject_id: string; payload: { opened_at?: string }
  messages: { opened_at: string | null; body: string; guardians: { phone_e164: string } } | null
  calls: { id: string; script: string | null; status: string; checked_at: string | null; block_reasons: string[]; ringing_at: string | null; answered_at: string | null; keypress: string | null; guardians: { name: string } } | null
}

export default async function ApprovalsPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const columns = 'id,department,action,record_label,draft,reason,status,created_at,subject_type,subject_id,payload,messages(opened_at,body,guardians(phone_e164)),calls(id,script,status,checked_at,block_reasons,ringing_at,answered_at,keypress,guardians(name))'
  const [waiting, decided] = await Promise.all([
    supabase.from('approvals').select(columns).eq('status', 'pending').order('created_at', { ascending: false }).overrideTypes<Row[], { merge: false }>(),
    supabase.from('approvals').select(columns).neq('status', 'pending').order('decided_at', { ascending: false }).limit(20).overrideTypes<Row[], { merge: false }>(),
  ])
  if (waiting.error || decided.error) throw new Error('Could not read the approval queue')
  // A family that only enquired has no guardian record, so its number comes from the enquiry.
  const followUps = decided.data.filter((r) => r.subject_type === 'enquiry' && r.status === 'approved')
  const enquiries = followUps.length ? await supabase.from('enquiries').select('id,phone_e164').in('id', followUps.map((r) => r.subject_id)) : { data: [], error: null }
  if (enquiries.error) throw new Error('Could not read the enquiries')
  const opened = (at?: string | null) => (at ? formatWhen(at) : null)
  const message = (r: Row): ApprovalItem['whatsapp'] => {
    if (r.messages) return { link: whatsappLink(r.messages.guardians.phone_e164, r.messages.body), openedAt: opened(r.messages.opened_at) }
    const phone = followUps.includes(r) && enquiries.data.find((e) => e.id === r.subject_id)?.phone_e164
    return phone ? { link: whatsappLink(phone, r.draft), openedAt: opened(r.payload.opened_at) } : null
  }
  const item = (r: Row): ApprovalItem => ({
    id: r.id, department: r.department, action: r.action, record: r.record_label, draft: r.draft, reason: r.reason, status: r.status, tone: STATUS[r.status][0], label: STATUS[r.status][1], when: formatWhen(r.created_at),
    whatsapp: message(r),
  })
  const now = Date.now()
  const call = (c: NonNullable<Row['calls']>, r: Row): CallItem => {
    const [tone, label] = STATUS_LABEL[shownStatus(c, now)]
    return { id: c.id, to: c.guardians.name, script: c.script, checked: !!c.checked_at, reasons: c.block_reasons, writing: !c.script && now - Date.parse(r.created_at) < WRITING_MS, result: r.status === 'approved' ? { tone, label } : null }
  }
  return (
    <>
      <PageHeader title="Approvals" sub="Everything drafted by AI or staff waits here for you" />
      <p className="notice">Drafts from every department wait here. Decisions are recorded in the audit log. Approving a message does not send it: open it in WhatsApp, then press send there. Approving an absence call rings the parent’s app.</p>
      {waiting.data.length === 0 && <div className="card body-text muted">Nothing waiting for approval.</div>}
      {[...waiting.data, ...decided.data].map((r) => (r.calls ? <CallCard key={r.id} item={item(r)} call={call(r.calls, r)} /> : <ApprovalCard key={r.id} item={item(r)} />))}
    </>
  )
}
