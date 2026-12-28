import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, longDay } from '@/lib/dates'
import { classToday, myTeacher } from '@/lib/teaching/service'
import { Register } from './register'

// Writing the absence calls carries on for a while after the teacher has submitted.
export const maxDuration = 120

export default async function AttendancePage() {
  await requireRole('teacher')
  const today = dayInKarachi(new Date()), teacher = await myTeacher()
  if (!teacher?.class) return (
    <>
      <PageHeader title="Attendance" sub={longDay(today)} />
      <div className="card body-text muted">You are not a class teacher, so there is no class to mark.</div>
    </>
  )
  const { students, rows } = await classToday(teacher.class, teacher.section!, today)
  const submitted = rows.some((r) => r.locked), absent = rows.filter((r) => r.absent).map((r) => r.student_id)
  return (
    <>
      <PageHeader title="Attendance" sub={`Class ${teacher.class}-${teacher.section} · ${longDay(today)}`} />
      <p className="notice">Tap a student to mark them absent. When you submit, the school office gets AI absence calls to approve, so parents hear the same morning.</p>
      {students.length === 0 ? <div className="card body-text muted">There are no students in this class yet.</div>
        : <Register key={`${submitted}${rows[0]?.submitted_at}`} students={students} startAbsent={absent} submitted={submitted} reopened={rows.length > 0 && !submitted} />}
    </>
  )
}
