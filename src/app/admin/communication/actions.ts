'use server'

import { revalidatePath } from 'next/cache'
import { extractText, getDocumentProxy } from 'unpdf'
import { GeminiError } from '@/lib/ai/gemini'
import type { Answer } from '@/lib/assistant/answer'
import { addDocument, askSchool } from '@/lib/assistant/service'
import { hasBrokenUrdu } from '@/lib/assistant/split'
import { requireRole } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

const LONGEST = 60_000, BIGGEST_FILE = 4_000_000
const failed = (error: unknown, message: string) => {
  if (error instanceof GeminiError) return { error: error.message }
  console.error('[documents]', (error as Error).name)
  return { error: message }
}

/** A try-out for the admin. Nothing is saved or passed on. */
export async function tryQuestion(question: string): Promise<{ result?: Answer; error?: string }> {
  const admin = await requireRole('admin')
  try { return { result: await askSchool(admin, String(question).slice(0, 500)) } } catch (error) { return failed(error, 'The assistant could not answer just now. Please try again.') }
}

async function readPdf(file: File) {
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()))
  return (await extractText(pdf, { mergePages: false })).text.join('\n\n')
}

export async function uploadDocument(form: FormData): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const title = String(form.get('title') ?? '').trim(), file = form.get('file')
  if (!title || title.length > 120) return { error: 'Please give the document a title of up to 120 letters.' }
  let content = String(form.get('content') ?? '')
  if (file instanceof File && file.size) {
    if (file.size > BIGGEST_FILE) return { error: 'This PDF is too big. The largest size is 4 MB.' }
    try { content = await readPdf(file) } catch { return { error: 'This file could not be read. Please choose a PDF that opens without a password.' } }
    if (!content.trim()) return { error: 'No words were found in this PDF. It may be a scanned picture. Please paste the words instead.' }
    if (hasBrokenUrdu(content)) return { error: 'The Urdu in this PDF can’t be read correctly. Please paste the words instead.' }
  }
  content = content.replace(/\0/g, '').trim()
  if (!content) return { error: 'Please paste the words of the document, or choose a PDF.' }
  if (content.length > LONGEST) return { error: 'This document is too long. Please split it into documents of up to 60,000 letters.' }
  try { await addDocument(admin, title, content) } catch (error) { return failed(error, 'The document could not be saved. Please try again.') }
  revalidatePath('/admin/communication')
  return {}
}

async function change(name: 'archive_document' | 'handle_question', key: 'p_document' | 'p_question', id: string): Promise<{ error?: string }> {
  const admin = await requireRole('admin')
  const { error } = await serviceClient().rpc(name, { p_school: admin.school_id, p_actor: admin.id, [key]: id })
  if (error) { console.error(`[documents] ${name} failed:`, error.code); return { error: 'That did not save. Please try again.' } }
  revalidatePath('/admin', 'layout')
  return {}
}
export async function archiveDocument(id: string) { return change('archive_document', 'p_document', id) }
export async function markHandled(id: string) { return change('handle_question', 'p_question', id) }
