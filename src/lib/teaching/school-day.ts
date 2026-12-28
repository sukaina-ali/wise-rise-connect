import 'server-only'
import { userClient } from '../supabase/server'
import { weekdayOf } from './day'
import type { Absence, CoverSlot, CoverTeacher, SchoolDay } from './cover'

export type Proposal = { absent_id: string; substitute_id: string; period: number; class: string; section: string; status: 'proposed' | 'approved'; teachers: { name: string } }

/** Today's timetable, absences and covers of the admin's own school. */
export async function schoolDay(today: string): Promise<SchoolDay & { proposals: Proposal[] }> {
  const db = await userClient()
  const [teachers, slots, absences, proposals] = await Promise.all([
    db.from('teachers').select('id,name,subject').order('name').overrideTypes<CoverTeacher[], { merge: false }>(),
    db.from('timetable_slots').select('teacher_id,period,class,section,subject').eq('weekday', weekdayOf(today)).overrideTypes<CoverSlot[], { merge: false }>(),
    db.from('teacher_absences').select('teacher_id,period').eq('day', today).order('created_at').overrideTypes<Absence[], { merge: false }>(),
    db.from('cover_proposals').select('absent_id,substitute_id,period,class,section,status,teachers!cover_proposals_substitute_id_fkey(name)').eq('day', today).neq('status', 'rejected').overrideTypes<Proposal[], { merge: false }>(),
  ])
  if (teachers.error || slots.error || absences.error || proposals.error) throw new Error('Could not read today’s timetable')
  return { teachers: teachers.data, slots: slots.data, absences: absences.data, proposals: proposals.data, covers: proposals.data.filter((p) => p.status === 'approved').map((p) => ({ teacher_id: p.substitute_id, period: p.period, class: p.class, section: p.section })) }
}
