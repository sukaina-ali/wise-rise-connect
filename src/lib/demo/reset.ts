import type { SupabaseClient } from '@supabase/supabase-js'
import { dayInKarachi } from '../dates.ts'
import { DEMO_ACCOUNTS, DEMO_SCHOOL_ID } from './accounts.ts'
import { demoDocuments } from './documents.ts'
import { buildDemoData, demoId } from './seed.ts'

/** Puts the demo school's records back to the starting point. It can't touch another school, and it keeps every login. */
export async function resetDemo(db: SupabaseClient, beforeGemini?: () => Promise<void>) {
  const today = dayInKarachi(new Date())
  const [admin, parent, teacher, saved] = await Promise.all([
    db.rpc('demo_login', { p_email: DEMO_ACCOUNTS.admin.email }), db.rpc('demo_login', { p_email: DEMO_ACCOUNTS.parent.email }),
    db.rpc('demo_login', { p_email: DEMO_ACCOUNTS.teacher.email }),
    db.from('documents').select('title,content,doc_chunks(chunk,embedding)').eq('school_id', DEMO_SCHOOL_ID),
  ])
  if (admin.error || parent.error || teacher.error || !admin.data || !parent.data || !teacher.data || saved.error) throw new Error('Could not read what the reset needs')
  const data = { ...buildDemoData({ today, ids: { admin: admin.data, parent: parent.data, teacher: teacher.data } }), ...await demoDocuments(today, demoId, saved.data, beforeGemini) }
  const { error } = await db.rpc('load_demo_data', { p_data: data })
  if (error) throw new Error(`Could not load the demo data: ${error.message}`)
  return data
}
