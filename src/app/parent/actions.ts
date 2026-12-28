'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

/** The database only accepts fees that belong to this parent's own family. */
export async function sayPaid(feeIds: string[]): Promise<{ error?: string }> {
  const parent = await requireRole('parent')
  const db = serviceClient()
  const guardian = await db.from('guardians').select('id').eq('profile_id', parent.id).maybeSingle()
  const { error } = guardian.data
    ? await db.rpc('claim_payment', { p_guardian: guardian.data.id, p_fees: feeIds.slice(0, 50) })
    : { error: guardian.error ?? { code: 'no guardian' } }
  if (error) {
    console.error('[parent] claim failed:', error.code)
    return { error: 'We could not tell the school just now. Please try again.' }
  }
  revalidatePath('/parent')
  return {}
}
