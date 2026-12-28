import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatWhen } from '@/lib/dates'
import { overdueAccounts } from '@/lib/finance/accounts'
import { pkr } from '@/lib/finance/rules'
import { userClient } from '@/lib/supabase/server'

export default async function DashboardPage() {
  const admin = await requireRole('admin')
  const supabase = await userClient()
  const [accounts, waiting, { data: activity, error }] = await Promise.all([
    overdueAccounts(admin.school_id, dayInKarachi(new Date())),
    supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('audit_log').select('id,text,created_at').order('created_at', { ascending: false }).limit(5),
  ])
  if (error || waiting.error) throw new Error('Could not read the dashboard')
  const cards = [
    { href: '/admin/finance', label: 'Overdue fee accounts', value: accounts.length, note: `${pkr(accounts.reduce((n, a) => n + a.balance, 0))} outstanding`, tone: 'red' },
    { href: '/admin/approvals', label: 'Pending approvals', value: waiting.count ?? 0, note: 'Drafts waiting for you', tone: 'amber' },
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
        </section>
        <section className="card split-420">
          <h2 className="label">Recent activity</h2>
          {activity.length === 0 && <p className="body-text muted">Nothing has happened yet.</p>}
          <ul className="activity">
            {activity.map((a) => <li key={a.id}>{a.text}<time dateTime={a.created_at}>{formatWhen(a.created_at)}</time></li>)}
          </ul>
        </section>
      </div>
    </>
  )
}
