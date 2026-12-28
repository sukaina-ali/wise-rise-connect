'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { serviceClient } from '@/lib/supabase/admin'
import { myTeacher, writeAbsenceCalls } from '@/lib/teaching/service'

export async function submitAttendance(absent: string[]): Promise<{ error?: string }> {
  const profile = await requireRole('teacher'), teacher = await myTeacher()
  if (!teacher?.class) return { error: 'You are not a class teacher, so there is no class to mark.' }
  const { data, error } = await serviceClient().rpc('submit_attendance', {
    p_school: profile.school_id, p_actor: profile.id, p_class: teacher.class, p_section: teacher.section, p_day: dayInKarachi(new Date()), p_absent: absent,
  })
  if (error) {
    console.error('[attendance] submit failed:', error.code)
    return { error: 'The attendance was not saved. Please submit it again.' }
  }
  // Gemini takes a few seconds for each call. It carries on even if the teacher closes the page.
  if (data.calls.length) after(() => writeAbsenceCalls(profile, data.calls))
  revalidatePath('/teacher', 'layout')
  return data.result === 'locked' ? { error: 'This class was already submitted. Ask the office to reopen it if something is wrong.' } : {}
}
