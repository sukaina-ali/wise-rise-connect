import { Chip } from '@/components/chip'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { REASONS, type Reason } from '@/lib/calls/script'
import { keyMeaning, shownStatus, STATUS_LABEL, type CallState } from '@/lib/calls/status'
import { liveResult, type LiveRow } from '@/lib/calls/live-status'
import { dayInKarachi, formatWhen } from '@/lib/dates'
import { mainGuardian, overdueAccounts } from '@/lib/finance/accounts'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import { CallDesk, type CallStudent } from './call-desk'

// Writing and checking a script can take three Gemini requests.
export const maxDuration = 120

type StudentRow = { id: string; name: string; class: string; section: string; families: { guardians: { id: string; name: string; phone_e164: string; opted_out: boolean; profile_id: string | null }[] } }
type CallRow = CallState & LiveRow & { kind: 'ai' | 'live'; started_by: 'school' | 'parent' | null; id: string; reason: Reason; error: string | null; block_reasons: string[]; created_at: string; guardians: { name: string }; students: { name: string; class: string; section: string } | null }

export default async function CallsPage({ searchParams }: { searchParams: Promise<{ student?: string; reason?: string }> }) {
  const admin = await requireRole('admin')
  const supabase = await userClient()
  const [students, overdue, calls, query] = await Promise.all([
    fetchAll<StudentRow>((from, to) => supabase.from('students').select('id,name,class,section,families(guardians(id,name,phone_e164,opted_out,profile_id))').order('roll_no').order('id').range(from, to).overrideTypes<StudentRow[], { merge: false }>()),
    overdueAccounts(admin.school_id, dayInKarachi(new Date())),
    supabase.from('calls').select('id,kind,started_by,reason,status,block_reasons,error,ringing_at,answered_at,connected_at,ended_at,seen_at,keypress,created_at,guardians(name),students(name,class,section)').neq('status', 'draft').or('kind.eq.ai,ringing_at.not.is.null').order('created_at', { ascending: false }).limit(30).overrideTypes<CallRow[], { merge: false }>(),
    searchParams,
  ])
  if (calls.error) throw new Error('Could not read the call log')
  const now = Date.now()
  const log = calls.data.map((c) => (c.kind === 'live' ? { ...c, ...(({ status, note }) => ({ shown: status, note }))(liveResult(c, now)) } : { ...c, shown: shownStatus(c, now), note: c.error ?? (c.keypress ? keyMeaning(c.reason, c.keypress) : c.block_reasons.join(' ')) }))
  const owing = new Set(overdue.map((a) => a.id))
  const list = students.flatMap((s): CallStudent[] => {
    const guardian = mainGuardian(s.families.guardians)
    return guardian ? [{ id: s.id, name: s.name, class: s.class, section: s.section, guardian: guardian.name, guardianId: guardian.id, hasLogin: !!guardian.profile_id, optedOut: guardian.opted_out, overdue: owing.has(s.id) }] : []
  })
  return (
    <>
      <PageHeader title="AI calls" sub="Gemini writes each call; you approve it before it rings" />
      <CallDesk live={log.map((c) => ({ id: c.id, status: c.shown, note: c.note }))} students={list} startStudent={query.student} startReason={query.reason && query.reason in REASONS ? (query.reason as Reason) : undefined} />
      <h2 className="label">Call log</h2>
      {log.length === 0 ? <div className="card body-text muted">No calls yet.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '30%' }}>Parent · student</th><th style={{ width: '26%' }}>Reason</th><th style={{ width: '22%' }}>Status</th><th style={{ width: '22%' }}>When</th></tr></thead>
            <tbody>
              {log.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.guardians.name}</b>{c.students && <small>{c.students.name}, {c.students.class}-{c.students.section}</small>}</td>
                  <td>{c.kind === 'live' ? (c.started_by === 'school' ? 'Live call to the parent' : 'Live call from the parent') : REASONS[c.reason].label}</td>
                  <td><Chip tone={STATUS_LABEL[c.shown][0]}>{STATUS_LABEL[c.shown][1]}</Chip>{c.note && <small>{c.note}</small>}</td>
                  <td className="muted">{formatWhen(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
