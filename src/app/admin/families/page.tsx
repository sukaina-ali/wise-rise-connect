import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, formatTime } from '@/lib/dates'
import { mainGuardian } from '@/lib/finance/accounts'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import type { ClassDay } from './attendance-bar'
import { Roster } from './roster'

type Row = { id: string; name: string; roll_no: string; class: string; section: string; families: { id: string; name: string; family_code: string; guardians: { id: string; name: string; phone_e164: string; profile_id: string | null; opted_out: boolean }[]; students: { id: string }[] } }

export default async function FamiliesPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const [students, attendance] = await Promise.all([fetchAll<Row>((from, to) => supabase.from('students').select('id,name,roll_no,class,section,families(id,name,family_code,guardians(id,name,phone_e164,profile_id,opted_out),students(id))')
    .order('roll_no').order('id').range(from, to).overrideTypes<Row[], { merge: false }>()),
    fetchAll<{ student_id: string; class: string; section: string; absent: boolean; locked: boolean; submitted_at: string }>((from, to) => supabase.from('attendance').select('student_id,class,section,absent,locked,submitted_at').eq('day', dayInKarachi(new Date())).order('id').range(from, to)),
  ])
  const byId = new Map(students.map((s) => [s.id, s])), days = new Map<string, ClassDay>()
  for (const a of attendance) {
    const key = a.class + a.section, day = days.get(key) ?? { class: a.class, section: a.section, locked: a.locked, at: formatTime(a.submitted_at), absent: [] }
    const student = byId.get(a.student_id)
    if (a.absent && student) day.absent.push({ name: student.name, noCall: mainGuardian(student.families.guardians)?.opted_out ?? true })
    days.set(key, day)
  }
  return (
    <>
      <PageHeader title="Students and families" sub="Classes, sections and family codes" />
      <Roster days={[...days.values()]} rows={students.map((s) => ({
        id: s.id, name: s.name, roll: s.roll_no, class: s.class, section: s.section, familyId: s.families.id, family: s.families.name, children: s.families.students.length, code: s.families.family_code,
        guardians: s.families.guardians.map((g) => ({ id: g.id, name: g.name, phone: g.phone_e164.replace('+92', '0'), joined: !!g.profile_id })),
      }))} />
    </>
  )
}
