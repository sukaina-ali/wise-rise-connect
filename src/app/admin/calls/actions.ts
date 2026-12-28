'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { GeminiError } from '@/lib/ai/gemini'
import { requireRole } from '@/lib/auth'
import { InAppProvider } from '@/lib/calls/provider'
import { REASONS, type Reason } from '@/lib/calls/script'
import { approveCall, CallError, editCall, generateCall, type CallDraft } from '@/lib/calls/service'

export type DraftResult = { draft: CallDraft } | { error: string }

/** Known problems are shown in plain words. Anything else is logged and shown as "try again". */
function explain(error: unknown) {
  if (error instanceof CallError || error instanceof GeminiError) return error.message
  console.error('[call]', (error as Error).message)
  return 'Something went wrong. Nothing was sent. Please try again.'
}

export async function generate(studentId: string, reason: Reason, callId: string | null): Promise<DraftResult> {
  const admin = await requireRole('admin')
  if (!(reason in REASONS)) return { error: 'Choose a reason for the call.' }
  try {
    const draft = await generateCall(admin, studentId, reason, callId)
    revalidatePath('/admin', 'layout')
    return { draft }
  } catch (error) {
    return { error: explain(error) }
  }
}

export async function checkEdit(callId: string, script: string): Promise<DraftResult> {
  const admin = await requireRole('admin')
  if (script.length > 2000) return { error: 'This script is far too long.' }
  try {
    const draft = await editCall(admin, callId, script.trim())
    revalidatePath('/admin', 'layout')
    return { draft }
  } catch (error) {
    return { error: explain(error) }
  }
}

export async function approve(callId: string, script: string): Promise<{ blocked: string[] } | { error: string }> {
  const admin = await requireRole('admin')
  try {
    const result = await approveCall(admin, callId, script)
    // Recording takes a few seconds. It carries on even if the admin closes this page.
    if (!result.blocked.length) after(() => InAppProvider.startCall({ callId }))
    revalidatePath('/admin', 'layout')
    return result
  } catch (error) {
    return { error: explain(error) }
  }
}
