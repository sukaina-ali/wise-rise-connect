import 'server-only'
import { serviceClient } from '../supabase/admin'
import { userClient } from '../supabase/server'
import { slotLabel, type MeetingStatus } from './slots'

export type MeetingItem = { id: string; parent: string; child: string; with: string; when: string; online: boolean; reason: string; status: MeetingStatus }

/** The requests this person may answer: a teacher's own, or the whole school's for the office. The database decides which rows they see. */
export async function meetingRequests({ waitingOnly }: { waitingOnly: boolean }): Promise<MeetingItem[]> {
  const mine = (await userClient()).from('meetings').select('id')
  const { data, error } = await (waitingOnly ? mine.eq('status', 'requested').gt('starts_at', new Date().toISOString()).order('starts_at') : mine.order('starts_at', { ascending: false })).limit(100)
  if (error) throw new Error('Could not read the meetings')
  if (!data.length) return []
  // A teacher can't read guardians, so the names for exactly these rows are read here.
  const rows = await serviceClient().from('meetings').select('id,mode,starts_at,reason,status,guardians(name),students(name,class,section),teachers(name)').in('id', data.map((m) => m.id)).order('starts_at')
    .overrideTypes<{ id: string; mode: string; starts_at: string; reason: string; status: MeetingStatus; guardians: { name: string }; students: { name: string; class: string; section: string }; teachers: { name: string } | null }[], { merge: false }>()
  if (rows.error) throw new Error('Could not read the meetings')
  return rows.data.map((m) => ({ id: m.id, parent: m.guardians.name, child: `${m.students.name} (${m.students.class}-${m.students.section})`, with: m.teachers?.name ?? 'School office', when: slotLabel(m.starts_at), online: m.mode === 'online', reason: m.reason, status: m.status }))
}
