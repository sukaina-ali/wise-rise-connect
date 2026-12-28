import { AutoRefresh } from '@/components/auto-refresh'
import { ChildSwitch } from '@/components/child-switch'
import { Chip } from '@/components/chip'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { MEETING_STATUS, meetingSlots, slotLabel, type MeetingStatus } from '@/lib/meetings/slots'
import { serviceClient } from '@/lib/supabase/admin'
import { userClient } from '@/lib/supabase/server'
import { BookMeeting, type Choice } from './book-meeting'

type Child = { id: string; name: string; class: string; section: string }
type Mine = { id: string; teacher_id: string | null; student_id: string; mode: string; starts_at: string; reason: string; status: MeetingStatus; link: string | null }
type Staff = { id: string; name: string; subject: string; class: string | null; section: string | null; timetable_slots: { class: string | null; section: string | null; subject: string | null }[] }

export default async function ParentMeetingsPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const parent = await requireRole('parent'), supabase = await userClient(), db = serviceClient(), slots = meetingSlots(dayInKarachi(new Date()))
  const [children, mine, staff, taken, { child }] = await Promise.all([
    supabase.from('students').select('id,name,class,section').order('name').overrideTypes<Child[], { merge: false }>(),
    supabase.from('meetings').select('id,teacher_id,student_id,mode,starts_at,reason,status,link').order('created_at', { ascending: false }).limit(20).overrideTypes<Mine[], { merge: false }>(),
    // A parent sees only names, and which slots are gone. Never who took them.
    db.from('teachers').select('id,name,subject,class,section,timetable_slots(class,section,subject)').eq('school_id', parent.school_id).order('name').overrideTypes<Staff[], { merge: false }>(),
    db.from('meetings').select('teacher_id,starts_at').eq('school_id', parent.school_id).neq('status', 'declined').in('starts_at', slots),
    searchParams,
  ])
  if (children.error || mine.error || staff.error || taken.error) throw new Error('Could not read the meetings')
  const selected = children.data.find((c) => c.id === child)?.id ?? null, family = children.data.filter((c) => !selected || c.id === selected)
  const free = (teacher: string | null) => slots.filter((s) => !taken.data.some((t) => t.teacher_id === teacher && Date.parse(t.starts_at) === Date.parse(s))).map((s) => ({ value: s, label: slotLabel(s) }))
  const first = (c: Child) => c.name.split(' ')[0]
  const choices: Choice[] = family.flatMap((c) => {
    const at = (x: { class: string | null; section: string | null }) => x.class === c.class && x.section === c.section
    const own = staff.data.filter(at), others = staff.data.filter((t) => !at(t) && t.timetable_slots.some(at))
    return [...own.map((t) => ({ t, role: 'class' })), ...others.map((t) => ({ t, role: t.timetable_slots.find(at)!.subject }))].map(({ t, role }) => ({ key: `${t.id}|${c.id}`, teacher: t.id, student: c.id, label: `${t.name} · ${first(c)}’s ${role} teacher`, slots: free(t.id) }))
  })
  if (family[0]) choices.push({ key: 'office', teacher: null, student: family[0].id, label: 'School office · fees and admin', slots: free(null) })
  return (
    <>
      <AutoRefresh seconds={20} />
      <ChildSwitch items={children.data} selected={selected} path="/parent/meetings" />
      <main className="parent-main">
        {mine.data.filter((m) => !selected || !m.teacher_id || m.student_id === selected).map((m) => (
          <article key={m.id} className="parent-card my-meeting">
            <div>
              <b>{staff.data.find((t) => t.id === m.teacher_id)?.name ?? 'School office'}</b>
              <small>{slotLabel(m.starts_at)} · {m.mode === 'online' ? 'Online' : 'In person'}</small><small>{m.reason}</small>
              {m.link && <a href={m.link} target="_blank" rel="noopener noreferrer">Open the meeting link</a>}
            </div>
            <Chip tone={MEETING_STATUS[m.status][0]}>{MEETING_STATUS[m.status][1]}</Chip>
          </article>
        ))}
        {choices.length > 0 && <BookMeeting key={selected ?? 'all'} choices={choices} />}
      </main>
    </>
  )
}
