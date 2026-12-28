'use server'

import { revalidatePath } from 'next/cache'
import { currentProfile } from '../auth'
import { serviceClient } from '../supabase/admin'
import { myTeacher } from '../teaching/service'
import { cleanLink } from './slots'

/** For the teacher the meeting is with, or anyone in the office. */
export async function answerMeeting(id: string, decision: 'approved' | 'declined', online: boolean, link: string): Promise<{ error?: string }> {
  const profile = await currentProfile(), teacher = profile?.role === 'teacher' ? await myTeacher() : null
  if (!profile || (profile.role !== 'admin' && !teacher)) return { error: 'Please sign in again.' }
  const clean = decision === 'approved' && online ? cleanLink(link) : null
  if (decision === 'approved' && online && !clean) return { error: 'Paste the meeting link first. It must start with https://' }
  const { data, error } = await serviceClient().rpc('decide_meeting', { p_school: profile.school_id, p_teacher: teacher?.id ?? null, p_actor: profile.id, p_id: id, p_decision: decision, p_link: clean })
  revalidatePath('/', 'layout')
  if (error) {
    if (error.message.includes('has passed')) return { error: 'This time has passed. You can only decline it.' }
    console.error('[meetings] not decided:', error.code)
    return { error: 'That did not save. Please try again.' }
  }
  return data ? {} : { error: 'Somebody already answered this request.' }
}
