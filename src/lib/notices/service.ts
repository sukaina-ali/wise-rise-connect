import 'server-only'
import { embedQuestion } from '../ai/embed'
import type { Part } from '../assistant/answer'
import { limitedAsk } from '../calls/service'
import { serviceClient } from '../supabase/admin'
import { draftNotice } from './draft'

export type Audience = { class: string; section: string } | null

/** Drafts from this school's approved documents, and keeps the draft on the server until it is sent to Approvals. */
export async function newNotice(admin: { id: string; school_id: string }, topic: string, audience: Audience) {
  const db = serviceClient()
  const { data, error } = await db.rpc('match_chunks', { p_school: admin.school_id, p_embedding: await embedQuestion(topic), p_count: 6 })
  if (error) throw new Error(`Search failed: ${error.code}`)
  const notice = await draftNotice(topic, data as Part[], limitedAsk(admin.id))
  const saved = await db.rpc('save_notice_draft', { p_school: admin.school_id, p_actor: admin.id, p_title: notice.title, p_body: notice.body, p_source: notice.source, p_class: audience?.class ?? null, p_section: audience?.section ?? null })
  if (saved.error) throw new Error(`Draft not saved: ${saved.error.code}`)
  return { id: saved.data as string, ...notice }
}
