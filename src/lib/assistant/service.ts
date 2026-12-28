import 'server-only'
import { embedParts, embedQuestion } from '../ai/embed'
import { limitedAsk } from '../calls/service'
import { serviceClient } from '../supabase/admin'
import { answerQuestion, type Part } from './answer'
import { splitDocument } from './split'

/** Answers from this school's approved documents. Each question counts as two requests in the daily limit. */
export function askSchool(person: { id: string; school_id: string }, question: string) {
  return answerQuestion(question, {
    ask: limitedAsk(person.id),
    search: async (text) => {
      const { data, error } = await serviceClient().rpc('match_chunks', { p_school: person.school_id, p_embedding: await embedQuestion(text), p_count: 6 })
      if (error) throw new Error(`[assistant] search failed: ${error.code}`)
      return data as Part[]
    },
  })
}

export async function addDocument(admin: { id: string; school_id: string }, title: string, content: string) {
  const { error } = await serviceClient().rpc('add_document', {
    p_school: admin.school_id, p_actor: admin.id, p_title: title, p_content: content, p_status: 'approved', p_chunks: await embedParts(title, splitDocument(content)),
  })
  if (error) throw new Error(`[assistant] could not save a document: ${error.code}`)
}
