import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'

export default async function DashboardPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const { data: activity, error } = await supabase.from('audit_log').select('id,text,created_at').order('created_at', { ascending: false }).limit(5)
  if (error) throw new Error('Could not read the audit log')
  return (
    <>
      <PageHeader title="Dashboard" sub="What needs your attention today" />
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
