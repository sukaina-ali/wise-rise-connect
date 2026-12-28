import type { ReactNode } from 'react'
import { StaffShell } from '@/components/staff-shell'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatDay } from '@/lib/dates'

export default async function TeacherLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole('teacher')
  return (
    <StaffShell app="Teacher" groups={[{ heading: profile.full_name, links: [{ href: '/teacher', label: 'Today' }] }]}
      foot={formatDay(dayInKarachi(new Date()))}>
      {children}
    </StaffShell>
  )
}
