'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

export async function decide(id: string, decision: 'approved' | 'rejected'): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  if (decision !== 'approved' && decision !== 'rejected') return { error: 'Choose Approve or Reject.' }
  const { data, error } = await serviceClient().rpc('decide_approval', { p_school: admin.school_id, p_actor: admin.id, p_id: id, p_decision: decision })
  if (error) {
    console.error('[approvals] decision failed:', error.code)
    return { error: 'That did not save. Nothing was changed. Please try again.' }
  }
  revalidatePath('/admin', 'layout')
  return data.changed ? {} : { error: `This was already ${data.status}. Nothing was changed.` }
}

export async function markOpened(id: string) {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc('open_message', { p_school: admin.school_id, p_actor: admin.id, p_approval: id })
  if (error) console.error('[approvals] opened mark failed:', error.code)
  revalidatePath('/admin', 'layout')
}
