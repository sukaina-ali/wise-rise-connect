import { AutoRefresh } from '@/components/auto-refresh'
import { ChildSwitch } from '@/components/child-switch'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { feeCard } from '@/lib/finance/parent-card'
import type { Fee } from '@/lib/finance/rules'
import { userClient } from '@/lib/supabase/server'
import { FeeCard } from './fee-card'

type Row = { id: string; name: string; class: string; section: string; fees: (Fee & { payment_claims: { closed_at: string | null }[] })[] }

type Notice = { id: string; title: string; body: string; class: string | null; section: string | null; published_at: string }
const NEW_MS = 3 * 86_400_000

export default async function ParentHomePage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  await requireRole('parent')
  const supabase = await userClient()
  const [{ data, error }, notices] = await Promise.all([supabase.from('students')
    .select('id,name,class,section,fees(id,month,amount_due,late_fee,due_date,payments(amount,paid_on),payment_claims(closed_at))').order('name').overrideTypes<Row[], { merge: false }>(),
    // The database shows a parent only approved notices, for the whole school or their own children's classes.
    supabase.from('notices').select('id,title,body,class,section,published_at').order('published_at', { ascending: false }).limit(20).overrideTypes<Notice[], { merge: false }>()])
  if (error || notices.error) throw new Error('Could not read the children and notices')
  const { child } = await searchParams
  const selected = data.find((c) => c.id === child)?.id ?? null
  const shown = data.filter((c) => !selected || c.id === selected)
  const card = feeCard(shown.map((c) => ({ name: c.name, fees: c.fees.map((f) => ({ ...f, claimed: f.payment_claims.some((c) => !c.closed_at) })) })), dayInKarachi(new Date()))
  const now = Date.now(), first = (name: string) => name.split(' ')[0]
  const news = notices.data.flatMap((n) => {
    const kids = shown.filter((c) => c.class === n.class && c.section === n.section)
    if (n.class && !kids.length) return []
    const who = n.class ? `${kids.map((c) => first(c.name)).join(', ')} · Class ${n.class}-${n.section}` : 'Whole school'
    return [{ ...n, tag: now - Date.parse(n.published_at) < NEW_MS ? `${who} · New` : who }]
  })
  return (
    <>
      <AutoRefresh seconds={15} />
      <ChildSwitch items={data} selected={selected} path="/parent" />
      <main className="parent-main">
        {data.length === 0 && <div className="parent-card"><b>No children linked yet</b><span>Please ask the school office for help.</span></div>}
        {data.length > 0 && !card && <div className="parent-card"><b>No fee records yet</b><span>Your fees will show here once the school adds them.</span></div>}
        {card && <FeeCard card={card} />}
        <h2 className="label">Notices</h2>
        {news.length === 0 && <p className="small muted">No notices right now.</p>}
        {news.map((n) => <article key={n.id} className="parent-card news"><small>{n.tag}</small><b>{n.title}</b><span>{n.body}</span></article>)}
      </main>
    </>
  )
}
