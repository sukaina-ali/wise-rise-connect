'use server'

import { revalidatePath } from 'next/cache'
import { GeminiError } from '@/lib/ai/gemini'
import { requireRole } from '@/lib/auth'
import { NoticeError } from '@/lib/notices/draft'
import { newNotice } from '@/lib/notices/service'
import { serviceClient } from '@/lib/supabase/admin'

export type NoticeDraft = { id: string; title: string; body: string; source: string }

export async function writeNotice(topic: string, room: string): Promise<{ draft?: NoticeDraft; error?: string }> {
  const admin = await requireRole('admin')
  const text = String(topic ?? '').replace(/\s+/g, ' ').trim(), match = /^([3-8])-([A-Z])$/.exec(room)
  if (text.length < 3 || text.length > 120) return { error: 'Write the topic in 3 to 120 letters.' }
  if (room && !match) return { error: 'Choose who the notice is for.' }
  try {
    return { draft: await newNotice(admin, text, match && { class: match[1], section: match[2] }) }
  } catch (problem) {
    if (problem instanceof NoticeError || problem instanceof GeminiError) return { error: problem.message }
    console.error('[notices] not drafted:', (problem as Error).message)
    return { error: 'The notice could not be drafted. Please try again.' }
  }
}

export async function sendNotice(id: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { data, error } = await serviceClient().rpc('send_notice', { p_school: admin.school_id, p_actor: admin.id, p_notice: id })
  if (error) { console.error('[notices] not sent:', error.code); return { error: 'That did not save. Please try again.' } }
  revalidatePath('/admin', 'layout')
  return data ? {} : { error: 'This draft was replaced or already sent. Please draft it again.' }
}
