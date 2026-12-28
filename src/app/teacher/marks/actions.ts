'use server'

import { revalidatePath } from 'next/cache'
import { GeminiError } from '@/lib/ai/gemini'
import { requireRole } from '@/lib/auth'
import { limitedAsk } from '@/lib/calls/service'
import { draftComments, goodMark, TERM } from '@/lib/results/marks'
import { lessonMarks, myLessons, type Lesson } from '@/lib/results/service'
import { serviceClient } from '@/lib/supabase/admin'
import { myTeacher } from '@/lib/teaching/service'

export type Result = { error?: string; note?: string }
const TRY_AGAIN = 'That did not save. Nothing was changed. Please try again.'

async function mine(lesson: Lesson) {
  const profile = await requireRole('teacher'), teacher = await myTeacher()
  const own = teacher && (await myLessons(teacher)).find((l) => l.class === lesson.class && l.section === lesson.section && l.subject === lesson.subject)
  if (!own) throw new Error('Not this teacher’s class')
  return { profile, own, args: { p_school: profile.school_id, p_teacher: teacher.id, p_class: own.class, p_section: own.section, p_subject: own.subject, p_term: TERM } }
}
/** The database says why in plain words when the set is locked or a comment is missing. */
function explain(error: { code?: string; message: string }): Result {
  if (error.message.includes('waiting for approval') || error.message.includes('are published') || error.message.includes('needs a comment')) return { error: `${error.message}.` }
  console.error('[results] not saved:', error.code)
  return { error: TRY_AGAIN }
}

export async function saveMarks(lesson: Lesson, marks: Record<string, string>): Promise<Result> {
  const { profile, args } = await mine(lesson)
  const filled = Object.entries(marks).filter(([, text]) => text.trim())
  if (filled.some(([, text]) => !goodMark(text))) return { error: 'Every mark must be a whole number from 0 to 100.' }
  const { data, error } = await serviceClient().rpc('save_marks', { ...args, p_actor: profile.id, p_rows: Object.fromEntries(filled.map(([id, text]) => [id, Number(text)])) })
  if (error) return explain(error)
  revalidatePath('/teacher', 'layout')
  return { note: data ? `${data} ${data === 1 ? 'mark' : 'marks'} saved. Parents can see the marks now.` : 'No mark was changed.' }
}

/** Writes only the comments that are missing, so nothing the teacher typed is lost. */
export async function draftMissing(lesson: Lesson): Promise<Result> {
  const { profile, own, args } = await mine(lesson)
  const missing = (await lessonMarks(own)).students.filter((s) => s.now !== null && !s.comment)
  if (!missing.length) return { note: 'Every child with a mark already has a comment.' }
  try {
    const drafts = await draftComments(own.subject, missing, limitedAsk(profile.id)), left = missing.length - Object.keys(drafts).length
    const { error } = await serviceClient().rpc('save_comments', { ...args, p_rows: drafts })
    if (error) return explain(error)
    revalidatePath('/teacher', 'layout')
    return left ? { error: `${left} ${left === 1 ? 'comment' : 'comments'} did not pass the checks. Please write ${left === 1 ? 'it' : 'them'} yourself, or draft again.` } : { note: 'Drafted. Please read and edit every comment before you send them.' }
  } catch (problem) {
    if (problem instanceof GeminiError) return { error: problem.message }
    console.error('[results] comments not drafted:', (problem as Error).message)
    return { error: 'The comments could not be drafted. Please try again.' }
  }
}

export async function saveComments(lesson: Lesson, comments: Record<string, string>, send: boolean): Promise<Result> {
  const { profile, args } = await mine(lesson)
  if (Object.values(comments).some((text) => text.trim().length > 400)) return { error: 'A comment can have up to 400 letters.' }
  const db = serviceClient(), saved = await db.rpc('save_comments', { ...args, p_rows: comments })
  if (saved.error) return explain(saved.error)
  if (send) {
    const { error } = await db.rpc('send_comments', { ...args, p_actor: profile.id })
    if (error) return explain(error)
    revalidatePath('/teacher', 'layout')
  }
  return {}
}

export async function takeBack(lesson: Lesson): Promise<Result> {
  const { profile, args } = await mine(lesson)
  const { error } = await serviceClient().rpc('take_back_comments', { ...args, p_actor: profile.id })
  if (error) return explain(error)
  revalidatePath('/teacher', 'layout')
  return { note: 'Parents can’t see these comments now. Correct them, then send them again.' }
}
