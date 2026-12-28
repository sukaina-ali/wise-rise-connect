import { AutoRefresh } from '@/components/auto-refresh'
import { ChildSwitch } from '@/components/child-switch'
import { Chip } from '@/components/chip'
import { requireRole } from '@/lib/auth'
import { REASONS, type Reason } from '@/lib/calls/script'
import { keyLabel, shownStatus, STATUS_LABEL, type CallState } from '@/lib/calls/status'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'

type Child = { id: string; name: string; class: string; section: string }
type Row = CallState & { id: string; reason: Reason; script: string; student_id: string; ringing_at: string | null }

export default async function ParentCallsPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  await requireRole('parent')
  const supabase = await userClient()
  const [children, calls, { child }] = await Promise.all([
    supabase.from('students').select('id,name,class,section').order('name').overrideTypes<Child[], { merge: false }>(),
    supabase.from('calls').select('id,reason,script,student_id,status,ringing_at,answered_at,keypress').eq('kind', 'ai').not('ringing_at', 'is', null)
      .order('ringing_at', { ascending: false }).limit(50).overrideTypes<Row[], { merge: false }>(),
    searchParams,
  ])
  if (children.error || calls.error) throw new Error('Could not read the calls')
  const selected = children.data.find((c) => c.id === child)?.id ?? null, now = Date.now()
  const shown = calls.data.filter((c) => !selected || c.student_id === selected)
  return (
    <>
      <AutoRefresh seconds={20} />
      <ChildSwitch items={children.data} selected={selected} path="/parent/calls" />
      <main className="parent-main">
        <p className="small muted">Calls from the school, with what was said.</p>
        {shown.length === 0 && <div className="parent-card"><b>No calls yet</b><span>When the school calls you here, the words stay on this page.</span></div>}
        {shown.map((c) => {
          const status = shownStatus(c, now), student = children.data.find((s) => s.id === c.student_id)
          return (
            <article key={c.id} className="parent-card call-card">
              <div className="card-head"><b>{REASONS[c.reason].label}</b><Chip tone={STATUS_LABEL[status][0]}>{status === 'no_answer' ? 'Missed' : STATUS_LABEL[status][1]}</Chip></div>
              <small>{student ? `${student.name}, ${student.class}-${student.section} · ` : ''}{formatWhen(c.ringing_at!)}</small>
              <p dir="auto">{c.script}</p>
              {c.keypress && <small><b>You pressed {c.keypress}</b> · {keyLabel(c.reason, c.keypress)}</small>}
            </article>
          )
        })}
      </main>
    </>
  )
}
