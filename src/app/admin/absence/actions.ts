'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { serviceClient } from '@/lib/supabase/admin'
import { coverOptions } from '@/lib/teaching/cover'
import { PERIOD_TIMES } from '@/lib/teaching/day'
import { schoolDay } from '@/lib/teaching/school-day'

export async function recordAbsence(teacher: string, period: number): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  if (!PERIOD_TIMES[period - 1]) return { error: 'Choose a period.' }
  const { error } = await serviceClient().rpc('record_absence', { p_school: admin.school_id, p_actor: admin.id, p_teacher: teacher, p_day: dayInKarachi(new Date()), p_period: period })
  if (error) { console.error('[absence] not recorded:', error.code); return { error: 'The absence was not saved. Please try again.' } }
  revalidatePath('/admin', 'layout')
  return {}
}

/** The reason is worked out here again, so the browser can't send a made-up one. */
export async function proposeCover(teacher: string, period: number, substitute: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin'), today = dayInKarachi(new Date())
  const option = coverOptions(await schoolDay(today), teacher, period).options.find((o) => o.id === substitute)
  if (!option) return { error: 'This teacher was not found. Please reload the page.' }
  if (option.result === 'Excluded') return { error: `${option.name} can’t take this lesson. ${option.why}.` }
  const { data, error } = await serviceClient().rpc('propose_cover', { p_school: admin.school_id, p_actor: admin.id, p_teacher: teacher, p_day: today, p_period: period, p_substitute: substitute, p_time: PERIOD_TIMES[period - 1], p_why: `${option.why}.` })
  revalidatePath('/admin', 'layout')
  if (error) { console.error('[absence] not proposed:', error.code); return { error: 'The timetable changed. Nothing was sent. Please look at the list again.' } }
  return data === 'waiting' ? { error: 'Someone is already proposed for this lesson. Decide that draft in Approvals first.' } : {}
}
