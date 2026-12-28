import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { userClient } from '@/lib/supabase/server'
import { Roster } from './roster'

type Row = { id: string; name: string; roll_no: string; class: string; section: string; families: { id: string; name: string; family_code: string; guardians: { id: string; name: string; phone_e164: string; profile_id: string | null }[]; students: { id: string }[] } }

export default async function FamiliesPage() {
  await requireRole('admin')
  const supabase = await userClient()
  const students = await fetchAll<Row>((from, to) => supabase.from('students').select('id,name,roll_no,class,section,families(id,name,family_code,guardians(id,name,phone_e164,profile_id),students(id))')
    .order('roll_no').order('id').range(from, to).overrideTypes<Row[], { merge: false }>())
  return (
    <>
      <PageHeader title="Students and families" sub="Classes, sections and family codes" />
      <Roster rows={students.map((s) => ({
        id: s.id, name: s.name, roll: s.roll_no, class: s.class, section: s.section, familyId: s.families.id, family: s.families.name, children: s.families.students.length, code: s.families.family_code,
        guardians: s.families.guardians.map((g) => ({ id: g.id, name: g.name, phone: g.phone_e164.replace('+92', '0'), joined: !!g.profile_id })),
      }))} />
    </>
  )
}
