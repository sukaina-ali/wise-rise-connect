import { AutoRefresh } from '@/components/auto-refresh'
import { ChildSwitch } from '@/components/child-switch'
import { Chip } from '@/components/chip'
import { requireRole } from '@/lib/auth'
import { REASONS, type Reason } from '@/lib/calls/script'
import { keyLabel, shownStatus, STATUS_LABEL, type CallState } from '@/lib/calls/status'
import { liveResult, type LiveRow } from '@/lib/calls/live-status'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'
import { SchoolLine } from './school-line'

type Child = { id: string; name: string; class: string; section: string }
type Row = CallState & LiveRow & { id: string; kind: 'ai' | 'live'; started_by: 'school' | 'parent' | null; reason: Reason; script: string; student_id: string }

export default async function ParentCallsPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole('parent')
  const supabase = await userClient()
  const [children, calls, { child }] = await Promise.all([
    supabase.from('students').select('id,name,class,section').order('name').overrideTypes<Child[], { merge: false }>(),
    supabase.from('calls').select('id,kind,started_by,reason,script,student_id,status,ringing_at,answered_at,connected_at,ended_at,seen_at,error,keypress').not('ringing_at', 'is', null)
      .order('ringing_at', { ascending: false }).limit(50).overrideTypes<Row[], { merge: false }>(),
    searchParams,
  ])
  if (children.error || calls.error) throw new Error('Could not read the calls')
  const selected = children.data.find((c) => c.id === child)?.id ?? null, now = Date.now()
  const shown = calls.data.filter((c) => !selected || c.kind === 'live' || c.student_id === selected)
  return (
    <>
      <AutoRefresh seconds={20} />
      <ChildSwitch items={children.data} selected={selected} path="/parent/calls" />
      <main className="parent-main">
        <p className="small muted">Calls from the school, with what was said.</p>
        <SchoolLine schoolId={parent.school_id} />
        {shown.length === 0 && <div className="parent-card"><b>No calls yet</b><span>When the school calls you here, the words stay on this page.</span></div>}
        {shown.map((c) => {
          if (c.kind === 'live') {
            const { status, note } = liveResult(c, now)
            return (
              <article key={c.id} className="parent-card call-card">
                <div className="card-head"><b>Live call</b><Chip tone={STATUS_LABEL[status][0]}>{status === 'no_answer' && c.started_by === 'school' ? 'Missed' : STATUS_LABEL[status][1]}</Chip></div>
                <small>{c.started_by === 'school' ? 'From the school' : 'You called the school'} · {formatWhen(c.ringing_at!)}</small>
                {note && <p>{note}</p>}
              </article>
            )
          }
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
