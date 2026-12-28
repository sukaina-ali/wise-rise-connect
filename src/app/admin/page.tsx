import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { CallButton } from '@/components/call-button'
import { Chip } from '@/components/chip'
import { DEMO_SCHOOL_ID } from '@/lib/demo/accounts'
import { requireRole } from '@/lib/auth'
import { REASONS, type Reason } from '@/lib/calls/script'
import { callStats, shownStatus, type CallState } from '@/lib/calls/status'
import { dayInKarachi, formatWhen } from '@/lib/dates'
import { overdueAccounts } from '@/lib/finance/accounts'
import { pkr } from '@/lib/finance/rules'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import { lessonsNeedingCover } from '@/lib/teaching/cover'
import { schoolDay } from '@/lib/teaching/school-day'
import { ResetDemo } from './reset-demo'

type Call = CallState & { id: string; kind: 'ai' | 'live'; reason: Reason; error: string | null; created_at: string; guardians: { id: string; name: string; profile_id: string | null }; students: { name: string; class: string; section: string } | null }

export default async function DashboardPage() {
  const admin = await requireRole('admin')
  const supabase = await userClient()
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const [accounts, waiting, { data: activity, error }, everyCall, day, enquiries] = await Promise.all([
    overdueAccounts(admin.school_id, dayInKarachi(new Date())),
    supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('audit_log').select('id,text,created_at').order('created_at', { ascending: false }).limit(5),
    fetchAll<Call>((from, to) => supabase.from('calls').select('id,kind,reason,status,error,ringing_at,answered_at,keypress,created_at,guardians(id,name,profile_id),students(name,class,section)')
      .neq('status', 'draft').gte('created_at', monthAgo).order('created_at', { ascending: false }).order('id').range(from, to).overrideTypes<Call[], { merge: false }>()),
    schoolDay(dayInKarachi(new Date())),
    supabase.from('enquiries').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ])
  if (error || waiting.error || enquiries.error) throw new Error('Could not read the dashboard')
  // The results are about automated calls. The callback list also holds parents who asked in the app.
  const calls = everyCall.filter((c) => c.kind === 'ai')
  const now = Date.now(), stats = callStats(calls, now)
  const failed = calls.filter((c) => shownStatus(c, now) === 'failed').slice(0, 3), callbacks = everyCall.filter((c) => c.keypress === '2')
  const who = (c: Call) => c.students ? `${c.students.name}, ${c.students.class}-${c.students.section}` : ''
  const needCover = lessonsNeedingCover(day)
  const cards = [
    { href: '/admin/finance', label: 'Overdue fee accounts', value: accounts.length, note: `${pkr(accounts.reduce((n, a) => n + a.balance, 0))} outstanding`, tone: 'red' },
    { href: '/admin/approvals', label: 'Pending approvals', value: waiting.count ?? 0, note: 'Drafts waiting for you', tone: 'amber' },
    { href: '/admin/absence', label: 'Absences needing cover', value: needCover.length, note: day.proposals.some((p) => p.status === 'proposed') ? 'Cover proposed, awaiting approval' : 'Record one in Absence', tone: 'teal' },
    { href: '/admin/admissions', label: 'New enquiries', value: enquiries.count ?? 0, note: 'Admissions', tone: 'teal' },
  ]
  return (
    <>
      <PageHeader title="Dashboard" sub="What needs your attention today" />
      <div className="stat-grid">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="card stat">
            <span>{c.label}</span><strong className={`stat-${c.tone}`}>{c.value}</strong><small>{c.note}</small>
          </Link>
        ))}
      </div>
      <div className="split">
        <section className="card split-340">
          <h2 className="label">How it works</h2>
          <p className="body-text">
            Department agents share one school database. Each AI drafts or recommends; money, payment status and teacher
            availability always come from records, not the AI. Anything that leaves the school goes to <b>Approvals</b> first,
            and every AI call is approved before it rings.
          </p>
          <div className="chip-row"><Chip tone="teal">Finance</Chip><Chip tone="teal">Parent communication</Chip><Chip tone="teal">AI calls</Chip><Chip tone="teal">Absence and substitutes</Chip><Chip tone="teal">Admissions</Chip></div>
        </section>
        <section className="card split-420">
          <h2 className="label">Recent activity</h2>
          {activity.length === 0 && <p className="body-text muted">Nothing has happened yet.</p>}
          <ul className="activity">
            {activity.map((a) => <li key={a.id}>{a.text}<time dateTime={a.created_at}>{formatWhen(a.created_at)}</time></li>)}
          </ul>
        </section>
      </div>
      <div className="split">
        <section className="card split-340" aria-labelledby="call-results">
          <div className="card-head"><h2 className="label" id="call-results">Call results</h2><span className="hint">Last 30 days</span></div>
          <dl className="results">
            {[['Placed', stats.placed], ['Answered', stats.answeredPercent === null ? '–' : `${stats.answeredPercent}%`], ['Pressed 1', stats.one], ['Pressed 2', stats.two], ['Pressed 9', stats.nine], ['Failed', stats.failed], ['Blocked', stats.blocked]]
              .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {failed.length > 0 && <ul className="activity">{failed.map((c) => <li key={c.id}>{c.guardians.name}: {c.error}<time dateTime={c.created_at}>{formatWhen(c.created_at)}</time></li>)}</ul>}
        </section>
        <section className="card split-420" aria-labelledby="callbacks">
          <h2 className="label" id="callbacks">Callback list</h2>
          {callbacks.length === 0 && <p className="body-text muted">No parent has asked for a callback.</p>}
          <ul className="activity">
            {callbacks.map((c) => <li key={c.id}><span><b>{c.guardians.name}</b>{c.kind === 'live' ? ' · asked in the app' : ` · ${who(c)} · ${REASONS[c.reason].label}`}</span><span className="callback-side"><time dateTime={c.answered_at ?? c.created_at}>{formatWhen(c.answered_at ?? c.created_at)}</time>{c.guardians.profile_id ? <CallButton guardian={c.guardians.id} name={c.guardians.name} /> : <small>Not in the app</small>}</span></li>)}
          </ul>
        </section>
      </div>
      {admin.school_id === DEMO_SCHOOL_ID && <ResetDemo />}
    </>
  )
}
