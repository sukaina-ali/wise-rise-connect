'use server'

import { revalidatePath } from 'next/cache'
import { forParent } from '@/lib/assistant/answer'
import { askSchool } from '@/lib/assistant/service'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

// A question is saved even when the AI limit is used up, so it needs a limit of its own.
const MAX_A_DAY = 100

/** Answers a parent and saves the question. The office sees the ones that were not answered, also when the assistant failed. */
export async function sendQuestion(text: string): Promise<{ error?: string }> {
  const parent = await requireRole('parent'), question = String(text).trim()
  if (question.length < 3 || question.length > 500) return { error: 'Please write your question in 3 to 500 letters.' }
  try {
    const db = serviceClient(), guardian = await db.from('guardians').select('id').eq('profile_id', parent.id).single()
    if (guardian.error) throw new Error('[assistant] no guardian for this login')
    const { count, error: uncounted } = await db.from('questions').select('id', { count: 'exact', head: true }).eq('guardian_id', guardian.data.id).gt('created_at', new Date(Date.now() - 86_400_000).toISOString())
    if (uncounted) throw new Error(`[assistant] could not count questions: ${uncounted.code}`)
    if ((count ?? 0) >= MAX_A_DAY) return { error: 'You have sent many questions today. Please phone the school office instead.' }
    const result = await forParent(() => askSchool(parent, question))
    const { error } = await db.rpc('save_question', { p_guardian: guardian.data.id, p_text: question, p_answer: result.answer, p_sources: result.sources, p_outcome: result.outcome })
    if (error) throw new Error(`[assistant] could not save a question: ${error.code}`)
  } catch (error) {
    console.error((error as Error).message)
    return { error: 'Your question could not be sent. Please try again.' }
  }
  revalidatePath('/parent/ask')
  return {}
}
