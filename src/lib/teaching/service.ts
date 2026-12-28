import 'server-only'
import { cache } from 'react'
import { generateCall } from '../calls/service'
import { userClient } from '../supabase/server'

export type Teacher = { id: string; name: string; subject: string; class: string | null; section: string | null }

/** The signed-in teacher's own record, or null when the office has not linked this login. */
export const myTeacher = cache(async (): Promise<Teacher | null> => {
  const { data, error } = await (await userClient()).from('teachers').select('id,name,subject,class,section').maybeSingle()
  if (error) throw new Error('Could not read the teacher')
  return data
})

export type AttendanceRow = { student_id: string; absent: boolean; locked: boolean; submitted_at: string }
export async function classToday(cls: string, section: string, day: string) {
  const supabase = await userClient()
  const [students, rows] = await Promise.all([
    supabase.from('students').select('id,name').eq('class', cls).eq('section', section).order('roll_no').order('id'),
    supabase.from('attendance').select('student_id,absent,locked,submitted_at').eq('class', cls).eq('section', section).eq('day', day).overrideTypes<AttendanceRow[], { merge: false }>(),
  ])
  if (students.error || rows.error) throw new Error('Could not read the class')
  return { students: students.data as { id: string; name: string }[], rows: rows.data }
}

/** Asks Gemini for each script, three at a time. One that fails stays in Approvals, where the office can try again. */
export async function writeAbsenceCalls(person: { id: string; school_id: string }, calls: { call: string; student: string }[]) {
  const waiting = [...calls]
  const work = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      try { await generateCall(person, next.student, 'absent', next.call) } catch (error) { console.error('[call] absence script not written:', (error as Error).name) }
    }
  }
  await Promise.all([work(), work(), work()])
}
