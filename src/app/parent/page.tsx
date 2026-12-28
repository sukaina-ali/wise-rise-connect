import { AutoRefresh } from '@/components/auto-refresh'
import { ChildSwitch } from '@/components/child-switch'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { feeCard } from '@/lib/finance/parent-card'
import type { Fee } from '@/lib/finance/rules'
import { userClient } from '@/lib/supabase/server'
import { FeeCard } from './fee-card'

type Row = { id: string; name: string; class: string; section: string; fees: (Fee & { payment_claims: { id: string }[] })[] }

export default async function ParentHomePage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  await requireRole('parent')
  const supabase = await userClient()
  const { data, error } = await supabase.from('students')
    .select('id,name,class,section,fees(id,month,amount_due,late_fee,due_date,payments(amount,paid_on),payment_claims(id))').order('name').overrideTypes<Row[], { merge: false }>()
  if (error) throw new Error('Could not read the children')
  const { child } = await searchParams
  const selected = data.find((c) => c.id === child)?.id ?? null
  const shown = data.filter((c) => !selected || c.id === selected)
  const card = feeCard(shown.map((c) => ({ name: c.name, fees: c.fees.map((f) => ({ ...f, claimed: f.payment_claims.length > 0 })) })), dayInKarachi(new Date()))
  return (
    <>
      <AutoRefresh seconds={15} />
      <ChildSwitch items={data} selected={selected} path="/parent" />
      <main className="parent-main">
        {data.length === 0 && <div className="parent-card"><b>No children linked yet</b><span>Please ask the school office for help.</span></div>}
        {data.length > 0 && !card && <div className="parent-card"><b>No fee records yet</b><span>Your fees will show here once the school adds them.</span></div>}
        {card && <FeeCard card={card} />}
      </main>
    </>
  )
}
