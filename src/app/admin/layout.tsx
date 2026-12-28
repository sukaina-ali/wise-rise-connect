import type { ReactNode } from 'react'
import { StaffShell } from '@/components/staff-shell'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatDay } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireRole('admin')
  const supabase = await userClient()
  const { count } = await supabase.from('students').select('id', { count: 'exact', head: true })
  return (
    <StaffShell app="Operations" groups={[{ heading: 'Overview', links: [{ href: '/admin', label: 'Dashboard' }] }]}
      foot={<>{count !== null && <div>{count.toLocaleString('en-US')} students · Classes 3–8</div>}<div>{formatDay(dayInKarachi(new Date()))}</div></>}>
      {children}
    </StaffShell>
  )
}
