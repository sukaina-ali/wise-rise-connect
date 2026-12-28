'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

export async function newCode(family: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc('new_family_code', { p_school: admin.school_id, p_actor: admin.id, p_family: family })
  if (error) { console.error('[families] new code failed:', error.code); return { error: 'The code was not changed. Please try again.' } }
  revalidatePath('/admin/families')
  return {}
}
