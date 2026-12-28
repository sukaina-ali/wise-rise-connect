import 'server-only'
import { limitedAsk } from '../calls/service'
import { serviceClient } from '../supabase/admin'
import { userClient } from '../supabase/server'
import type { Teacher } from '../teaching/service'
import { LAST_TERM, TERM, writeSummary, type SubjectMark } from './marks'

export type Lesson = { class: string; section: string; subject: string }
export type SetStatus = 'draft' | 'sent' | 'published'
export type StudentMarks = { id: string; name: string; before: number | null; now: number | null; comment: string }

/** The classes this teacher takes, their own class first. */
export async function myLessons(teacher: Teacher): Promise<Lesson[]> {
  const { data, error } = await (await userClient()).from('timetable_slots').select('class,section,subject').eq('teacher_id', teacher.id).not('class', 'is', null).overrideTypes<Lesson[], { merge: false }>()
  if (error) throw new Error('Could not read the timetable')
  const own = (l: Lesson) => (l.class === teacher.class && l.section === teacher.section ? 0 : 1)
  return [...new Map(data.map((l) => [`${l.class}${l.section}${l.subject}`, l])).values()].sort((a, b) => own(a) - own(b) || `${a.class}${a.section}`.localeCompare(`${b.class}${b.section}`))
}

export async function lessonMarks({ class: cls, section, subject }: Lesson): Promise<{ status: SetStatus; students: StudentMarks[] }> {
  const supabase = await userClient()
  const [students, set] = await Promise.all([
    supabase.from('students').select('id,name,marks(term,score)').eq('class', cls).eq('section', section).eq('marks.subject', subject).in('marks.term', [TERM, LAST_TERM]).order('roll_no').order('id')
      .overrideTypes<{ id: string; name: string; marks: { term: string; score: number }[] }[], { merge: false }>(),
    supabase.from('comment_sets').select('status,comments(student_id,body)').eq('class', cls).eq('section', section).eq('subject', subject).eq('term', TERM).maybeSingle()
      .overrideTypes<{ status: SetStatus; comments: { student_id: string; body: string }[] }, { merge: false }>(),
  ])
  if (students.error || set.error) throw new Error('Could not read the marks')
  const score = (marks: { term: string; score: number }[], term: string) => marks.find((m) => m.term === term)?.score ?? null
  return {
    status: set.data?.status ?? 'draft',
    students: students.data.map((s) => ({ id: s.id, name: s.name, before: score(s.marks, LAST_TERM), now: score(s.marks, TERM), comment: set.data?.comments.find((c) => c.student_id === s.id)?.body ?? '' })),
  }
}

/** The summary of one child's marks. It is written once and kept until a mark changes. Null when none could be written now. */
export async function resultSummary(parentId: string, child: { id: string; name: string }, marks: SubjectMark[]): Promise<string | null> {
  const key = marks.map((m) => `${m.subject}:${m.before ?? '-'}>${m.now}`).join('|')
  try {
    const { data, error } = await (await userClient()).from('result_summaries').select('marks_key,body').eq('student_id', child.id).eq('term', TERM).maybeSingle()
    if (error) throw new Error(error.code)
    if (data?.marks_key === key) return data.body
    const body = await writeSummary(child.name, marks, limitedAsk(parentId))
    if (!body) return null
    const saved = await serviceClient().from('result_summaries').upsert({ student_id: child.id, term: TERM, marks_key: key, body })
    if (saved.error) console.error('[results] summary not kept:', saved.error.code)
    return body
  } catch (problem) {
    console.error('[results] summary not written:', (problem as Error).message)
    return null
  }
}
