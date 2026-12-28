import { AutoRefresh } from '@/components/auto-refresh'
import { MeetingCard } from '@/components/meeting-card'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { meetingRequests } from '@/lib/meetings/service'

export default async function TeacherMeetingsPage() {
  await requireRole('teacher')
  const meetings = await meetingRequests({ waitingOnly: false })
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Meetings" sub="Parent requests for you" />
      {meetings.length === 0 && <div className="card body-text muted">No meeting requests.</div>}
      {[...meetings].sort((a, b) => Number(b.status === 'requested') - Number(a.status === 'requested')).map((m) => <MeetingCard key={m.id} m={m} />)}
    </>
  )
}
