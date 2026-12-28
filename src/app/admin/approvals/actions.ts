'use server'

import { revalidatePath } from 'next/cache'
import { GeminiError } from '@/lib/ai/gemini'
import { requireRole } from '@/lib/auth'
import { CallError, generateCall } from '@/lib/calls/service'
import { serviceClient } from '@/lib/supabase/admin'

export async function decide(id: string, decision: 'approved' | 'rejected'): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  if (decision !== 'approved' && decision !== 'rejected') return { error: 'Choose Approve or Reject.' }
  const { data, error } = await serviceClient().rpc('decide_approval', { p_school: admin.school_id, p_actor: admin.id, p_id: id, p_decision: decision })
  if (error) {
    // A cover is checked once more here. The database says why it can't go ahead.
    if (error.message.startsWith('Not approved: ')) return { error: `${error.message} Reject this draft, then choose someone else.` }
    console.error('[approvals] decision failed:', error.code)
    return { error: 'That did not save. Nothing was changed. Please try again.' }
  }
  revalidatePath('/admin', 'layout')
  return data.changed ? {} : { error: `This was already ${data.status}. Nothing was changed.` }
}

/** Asks Gemini again for the words of one absence call. */
export async function writeAbsence(callId: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { data, error } = await serviceClient().from('calls').select('student_id').eq('id', callId).eq('school_id', admin.school_id).not('attendance_id', 'is', null).maybeSingle()
  if (error || !data) return { error: 'This call was not found.' }
  try {
    await generateCall(admin, data.student_id, 'absent', callId)
  } catch (problem) {
    if (problem instanceof CallError || problem instanceof GeminiError) return { error: problem.message }
    console.error('[call] absence script failed:', (problem as Error).message)
    return { error: 'The words could not be written. Please try again.' }
  }
  revalidatePath('/admin', 'layout')
  return {}
}

export async function markOpened(id: string) {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc('open_message', { p_school: admin.school_id, p_actor: admin.id, p_approval: id })
  if (error) console.error('[approvals] opened mark failed:', error.code)
  revalidatePath('/admin', 'layout')
}
