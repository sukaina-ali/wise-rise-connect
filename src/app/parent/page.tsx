import { ChildSwitch, type Child } from '@/components/child-switch'
import { requireRole } from '@/lib/auth'
import { userClient } from '@/lib/supabase/server'

export default async function ParentHomePage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  await requireRole('parent')
  const supabase = await userClient()
  const { data, error } = await supabase.from('students').select('id,name,class,section').order('name')
  if (error) throw new Error('Could not read the children')
  const children: Child[] = data
  const { child } = await searchParams
  const selected = children.find((c) => c.id === child)?.id ?? null
  return (
    <>
      <ChildSwitch items={children} selected={selected} path="/parent" />
      <main className="parent-main">
        {children.filter((c) => !selected || c.id === selected).map((c) => (
          <div key={c.id} className="parent-card"><b>{c.name}</b><span>Class {c.class}-{c.section}</span></div>
        ))}
        {children.length === 0 && <div className="parent-card"><b>No children linked yet</b><span>Please ask the school office for help.</span></div>}
      </main>
    </>
  )
}
