import { Chip, type Tone } from '@/components/chip'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { REASONS, type Reason } from '@/lib/calls/script'
import { hoursOverride } from '@/lib/calls/service'
import { dayInKarachi, formatWhen } from '@/lib/dates'
import { mainGuardian, overdueAccounts } from '@/lib/finance/accounts'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import { CallDesk, type CallStudent } from './call-desk'

// Writing and checking a script can take three Gemini requests.
export const maxDuration = 120

type StudentRow = { id: string; name: string; class: string; section: string; families: { guardians: { name: string; phone_e164: string; opted_out: boolean; profile_id: string | null }[] } }
type CallRow = { id: string; reason: Reason; status: string; block_reasons: string[]; created_at: string; guardians: { name: string }; students: { name: string; class: string; section: string } | null }
const STATUS: Record<string, [Tone, string]> = { blocked: ['red', 'Blocked'], approved: ['teal', 'Approved'] }

export default async function CallsPage({ searchParams }: { searchParams: Promise<{ student?: string; reason?: string }> }) {
  const admin = await requireRole('admin')
  const supabase = await userClient()
  const [students, overdue, calls, query] = await Promise.all([
    fetchAll<StudentRow>((from, to) => supabase.from('students').select('id,name,class,section,families(guardians(name,phone_e164,opted_out,profile_id))').order('roll_no').order('id').range(from, to).overrideTypes<StudentRow[], { merge: false }>()),
    overdueAccounts(admin.school_id, dayInKarachi(new Date())),
    supabase.from('calls').select('id,reason,status,block_reasons,created_at,guardians(name),students(name,class,section)').eq('kind', 'ai').neq('status', 'draft').order('created_at', { ascending: false }).limit(30).overrideTypes<CallRow[], { merge: false }>(),
    searchParams,
  ])
  if (calls.error) throw new Error('Could not read the call log')
  const owing = new Set(overdue.map((a) => a.id))
  const list = students.flatMap((s): CallStudent[] => {
    const guardian = mainGuardian(s.families.guardians)
    return guardian ? [{ id: s.id, name: s.name, class: s.class, section: s.section, guardian: guardian.name, optedOut: guardian.opted_out, overdue: owing.has(s.id) }] : []
  })
  return (
    <>
      <PageHeader title="AI calls" sub="Gemini writes each call; you approve it before it rings" />
      {hoursOverride() && <p className="notice notice-amber">Calling hours are switched off for testing. Normally calls are allowed only from 9 am to 9 pm.</p>}
      <CallDesk students={list} startStudent={query.student} startReason={query.reason && query.reason in REASONS ? (query.reason as Reason) : undefined} />
      <h2 className="label">Call log</h2>
      {calls.data.length === 0 ? <div className="card body-text muted">No calls yet.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '30%' }}>Parent · student</th><th style={{ width: '26%' }}>Reason</th><th style={{ width: '22%' }}>Status</th><th style={{ width: '22%' }}>When</th></tr></thead>
            <tbody>
              {calls.data.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.guardians.name}</b>{c.students && <small>{c.students.name}, {c.students.class}-{c.students.section}</small>}</td>
                  <td>{REASONS[c.reason].label}</td>
                  <td><Chip tone={STATUS[c.status]?.[0] ?? 'grey'}>{STATUS[c.status]?.[1] ?? c.status}</Chip>{c.block_reasons.length > 0 && <small>{c.block_reasons.join(' ')}</small>}</td>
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
