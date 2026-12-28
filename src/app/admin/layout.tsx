import type { ReactNode } from 'react'
import { LiveOffice } from '@/components/live-office'
import { OfficeLine } from '@/components/office-line'
import { StaffShell } from '@/components/staff-shell'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatDay } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireRole('admin')
  const supabase = await userClient()
  const [{ count }, { count: waiting }] = await Promise.all([
    supabase.from('students').select('id', { count: 'exact', head: true }),
    supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  const groups = [
    { heading: 'Overview', links: [{ href: '/admin', label: 'Dashboard' }, { href: '/admin/approvals', label: 'Approvals', badge: waiting ?? 0 }] },
    { heading: 'Departments', links: [{ href: '/admin/finance', label: 'Finance' }, { href: '/admin/communication', label: 'Parent communication' }, { href: '/admin/calls', label: 'AI calls' }, { href: '/admin/absence', label: 'Absence and substitutes' }, { href: '/admin/admissions', label: 'Admissions' }] },
    { heading: 'Records', links: [{ href: '/admin/families', label: 'Students and families' }, { href: '/admin/audit', label: 'Audit log' }] },
  ]
  return (
    <StaffShell app="Operations" groups={groups}
      foot={<>{count !== null && <div>{count.toLocaleString('en-US')} students · Classes 3–8</div>}<div>{formatDay(dayInKarachi(new Date()))}</div></>}>
      <LiveOffice schoolId={admin.school_id} />
      <OfficeLine />
      {children}
    </StaffShell>
  )
}
