import type { ReactNode } from 'react'
import { StaffShell } from '@/components/staff-shell'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatDay } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'
import { myTeacher } from '@/lib/teaching/service'

export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole('teacher')
  const teacher = await myTeacher()
  const { count } = teacher?.class ? await (await userClient()).from('students').select('id', { count: 'exact', head: true }).eq('class', teacher.class).eq('section', teacher.section!) : { count: null }
  const { count: waiting } = teacher ? await (await userClient()).from('meetings').select('id', { count: 'exact', head: true }).eq('status', 'requested').gt('starts_at', new Date().toISOString()) : { count: null }
  const links = [{ href: '/teacher', label: 'Today' }, ...(teacher?.class ? [{ href: '/teacher/attendance', label: 'Attendance' }] : []), { href: '/teacher/marks', label: 'Marks and comments' }, { href: '/teacher/meetings', label: 'Meetings', badge: waiting ?? 0 }]
  return (
    <StaffShell app="Teacher" groups={[{ heading: profile.full_name, links }]}
      foot={<>{teacher?.class && <div>Class teacher, {teacher.class}-{teacher.section}{count !== null && ` · ${count} students`}</div>}<div>{formatDay(dayInKarachi(new Date()))}</div></>}>
      {children}
    </StaffShell>
  )
}
