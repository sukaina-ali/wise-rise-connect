'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { meetingSlots } from '@/lib/meetings/slots'
import { serviceClient } from '@/lib/supabase/admin'
import { userClient } from '@/lib/supabase/server'

export type Request = { teacher: string | null; student: string; mode: 'in_person' | 'online'; slot: string; reason: string }

export async function requestMeeting(r: Request): Promise<{ error?: string }> {
  const parent = await requireRole('parent')
  const reason = String(r.reason ?? '').replace(/\s+/g, ' ').trim()
  if (!reason || reason.length > 200) return { error: 'Write a reason, up to 200 letters.' }
  if (r.mode !== 'in_person' && r.mode !== 'online') return { error: 'Choose how you want to meet.' }
  if (!meetingSlots(dayInKarachi(new Date())).includes(r.slot)) return { error: 'This time is no longer offered. Please choose another one.' }
  const { data: guardian } = await (await userClient()).from('guardians').select('id').eq('profile_id', parent.id).maybeSingle()
  if (!guardian) return { error: 'Your login is not linked to a family now.' }
  const { error } = await serviceClient().rpc('request_meeting', { p_guardian: guardian.id, p_student: r.student, p_teacher: r.teacher, p_mode: r.mode, p_starts: r.slot, p_reason: reason })
  revalidatePath('/parent/meetings')
  if (!error) return {}
  if (error.code === '23505') return { error: 'Somebody just booked this time. Please choose another one.' }
  if (error.message.includes('Too many')) return { error: 'You have 5 requests waiting. Please wait for an answer first.' }
  console.error('[meetings] not requested:', error.code)
  return { error: 'The request was not sent. Please try again.' }
}
