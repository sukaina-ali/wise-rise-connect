'use server'

import { revalidatePath } from 'next/cache'
import { countRequest } from '@/lib/ai/limit'
import { requireRole } from '@/lib/auth'
import { DEMO_SCHOOL_ID } from '@/lib/demo/accounts'
import { resetDemo } from '@/lib/demo/reset'
import { serviceClient } from '@/lib/supabase/admin'

export async function resetDemoData(): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  if (admin.school_id !== DEMO_SCHOOL_ID) return { error: 'Only the demo school can be reset.' }
  const db = serviceClient()
  try {
    await resetDemo(db, () => countRequest(admin.id))
    const { error } = await db.from('audit_log').insert({ school_id: admin.school_id, actor_id: admin.id, department: 'Records', text: 'Demo data reset by administrator' })
    if (error) throw new Error('Could not write the audit log')
  } catch (error) {
    console.error('[demo] reset failed:', (error as Error).message)
    return { error: 'The reset did not finish. Please try again.' }
  }
  revalidatePath('/', 'layout')
  return {}
}
