import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatDay } from '@/lib/dates'

export default async function TeacherTodayPage() {
  await requireRole('teacher')
  return (
    <>
      <PageHeader title="Today" sub={formatDay(dayInKarachi(new Date()))} />
      <div className="card body-text muted">Nothing is waiting for you today.</div>
    </>
  )
}
