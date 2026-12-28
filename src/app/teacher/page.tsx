import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatTime, longDay } from '@/lib/dates'
import { meetingRequests } from '@/lib/meetings/service'
import { lessonMarks, myLessons } from '@/lib/results/service'
import { userClient } from '@/lib/supabase/server'
import { dayPlan, weekdayOf } from '@/lib/teaching/day'
import { classToday, myTeacher } from '@/lib/teaching/service'

export default async function TeacherTodayPage() {
  await requireRole('teacher')
  const today = dayInKarachi(new Date()), teacher = await myTeacher()
  if (!teacher) return (
    <>
      <PageHeader title="Today" sub={longDay(today)} />
      <div className="card body-text muted">This login is not linked to a teacher’s timetable yet. Please ask the school office to link it.</div>
    </>
  )
  const [slots, room, covers, [lesson], requests] = await Promise.all([
    (await userClient()).from('timetable_slots').select('period,class,section,subject').eq('teacher_id', teacher.id).eq('weekday', weekdayOf(today)),
    teacher.class ? classToday(teacher.class, teacher.section!, today) : null,
    // The database shows a teacher only the covers that were approved for them.
    (await userClient()).from('cover_proposals').select('period,class,section,subject').eq('day', today),
    myLessons(teacher), meetingRequests({ waitingOnly: true }),
  ])
  const results = lesson && await lessonMarks(lesson)
  const comments = !results ? '' : results.status === 'published' ? 'Published' : results.status === 'sent' ? 'With admin' : results.students.some((s) => s.comment) ? 'Drafted' : 'To do'
  if (slots.error || covers.error) throw new Error('Could not read the timetable')
  const plan = dayPlan(slots.data.map((s) => { const c = covers.data.find((x) => x.period === s.period); return c ? { ...c, subject: `${c.subject} · cover` } : s })), locked = room?.rows.find((r) => r.locked)
  return (
    <>
      <PageHeader title="Today" sub={`${longDay(today)}${teacher.class ? ` · class teacher, ${teacher.class}-${teacher.section}` : ''}`} />
      <div className="stat-grid stat-grid-3">
        {room && (
          <Link href="/teacher/attendance" className="card stat stat-24">
            <span>Attendance, Class {teacher.class}-{teacher.section}</span>
            <strong className={locked ? 'stat-green' : 'stat-red'}>{locked ? 'Submitted' : 'Not yet'}</strong>
            <small>{locked ? `At ${formatTime(locked.submitted_at)}` : 'Due by 8:30 am'}</small>
          </Link>
        )}
        {lesson && <Link href="/teacher/marks" className="card stat stat-24"><span>Mid-term comments</span><strong>{comments}</strong><small>{lesson.subject} · Class {lesson.class}-{lesson.section}</small></Link>}
        <Link href="/teacher/meetings" className="card stat stat-24"><span>Meeting requests</span><strong className="stat-amber">{requests.length}</strong><small>{requests.length ? 'Waiting for your reply' : 'Nothing is waiting'}</small></Link>
      </div>
      <div className="label" id="timetable">Your timetable today</div>
      {plan.length === 0 ? <div className="card body-text muted">No timetable is recorded for you today.</div> : (
        <div className="table-wrap">
          <table className="table table-day" aria-labelledby="timetable">
            <thead><tr><th style={{ width: '20%' }}>Period</th><th style={{ width: '20%' }}>Time</th><th style={{ width: '30%' }}>Class</th><th style={{ width: '30%' }}>Subject</th></tr></thead>
            <tbody>{plan.map((p) => <tr key={p.period}><td>{p.period}</td><td>{p.time}</td><td>{p.where}</td><td>{p.subject}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  )
}
