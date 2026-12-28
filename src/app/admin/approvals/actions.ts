'use server'

import { revalidatePath } from 'next/cache'
import { GeminiError } from '@/lib/ai/gemini'
import { requireRole } from '@/lib/auth'
import { CallError, generateCall } from '@/lib/calls/service'
import { dayInKarachi } from '@/lib/dates'
import { overdueAccounts } from '@/lib/finance/accounts'
import { serviceClient } from '@/lib/supabase/admin'

/** A fee draft names an amount, so it may only go out while that is still what the records say. */
async function feeChanged(school: string, id: string) {
  const { data: a, error } = await serviceClient().from('approvals').select('status,subject_type,subject_id,payload').eq('id', id).eq('school_id', school).maybeSingle()
  if (error) throw new Error(`Could not read the draft: ${error.code}`)
  if (a?.status !== 'pending' || a.subject_type !== 'fee_account') return false
  const [account] = await overdueAccounts(school, dayInKarachi(new Date()), a.subject_id)
  return !account || account.balance !== a.payload.balance
}

export async function decide(id: string, decision: 'approved' | 'rejected'): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  if (decision !== 'approved' && decision !== 'rejected') return { error: 'Choose Approve or Reject.' }
  try {
    if (decision === 'approved' && await feeChanged(admin.school_id, id)) return { error: 'Not approved: what this family owes has changed since this was drafted. Reject this draft, then make a new one in Finance if it is still needed.' }
  } catch (problem) {
    console.error('[approvals] balance not checked:', (problem as Error).message)
    return { error: 'The balance could not be checked, so nothing was approved. Please try again.' }
  }
  const { data, error } = await serviceClient().rpc('decide_approval', { p_school: admin.school_id, p_actor: admin.id, p_id: id, p_decision: decision })
  if (error) {
    // A cover is checked once more here. The database says why it can't go ahead.
    if (error.message.startsWith('Not approved: ')) return { error: `${error.message} Reject this draft, then ${error.message.includes('payment') ? 'make a new one in Finance if it is still needed' : 'choose someone else'}.` }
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
