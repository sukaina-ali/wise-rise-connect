'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { serviceClient } from '@/lib/supabase/admin'

export async function newCode(family: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc('new_family_code', { p_school: admin.school_id, p_actor: admin.id, p_family: family })
  if (error) { console.error('[families] new code failed:', error.code); return { error: 'The code was not changed. Please try again.' } }
  revalidatePath('/admin/families')
  return {}
}

/** Lets the class teacher correct today's attendance. */
export async function reopenAttendance(cls: string, section: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc('reopen_attendance', { p_school: admin.school_id, p_actor: admin.id, p_class: cls, p_section: section, p_day: dayInKarachi(new Date()) })
  if (error) { console.error('[attendance] reopen failed:', error.code); return { error: 'It was not reopened. Please try again.' } }
  revalidatePath('/admin', 'layout')
  return {}
}
