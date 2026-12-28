'use server'

import { revalidatePath } from 'next/cache'
import { GeminiError } from '@/lib/ai/gemini'
import { askSchool } from '@/lib/assistant/service'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

/** Answers a parent and saves the question. The office sees the ones that were not answered. */
export async function sendQuestion(text: string): Promise<{ error?: string }> {
  const parent = await requireRole('parent'), question = String(text).trim()
  if (question.length < 3 || question.length > 500) return { error: 'Please write your question in 3 to 500 letters.' }
  try {
    const db = serviceClient(), guardian = await db.from('guardians').select('id').eq('profile_id', parent.id).single()
    if (guardian.error) throw new Error('[assistant] no guardian for this login')
    const result = await askSchool(parent, question)
    const { error } = await db.rpc('save_question', { p_guardian: guardian.data.id, p_text: question, p_answer: result.answer, p_sources: result.sources, p_outcome: result.outcome })
    if (error) throw new Error(`[assistant] could not save a question: ${error.code}`)
  } catch (error) {
    if (!(error instanceof GeminiError)) console.error((error as Error).message)
    return { error: `Your question could not be sent. ${error instanceof GeminiError ? error.message.replace(/^Gemini/, 'The assistant') : 'Please try again.'}` }
  }
  revalidatePath('/parent/ask')
  return {}
}
