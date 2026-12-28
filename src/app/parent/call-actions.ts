'use server'

import { revalidatePath } from 'next/cache'
import { voiceLink } from '@/lib/ai/voice'
import { requireRole } from '@/lib/auth'
import type { Reason } from '@/lib/calls/script'
import { RING_MS } from '@/lib/calls/status'
import { serviceClient } from '@/lib/supabase/admin'

/** The guardian behind this login. Every step below also checks in the database that the call is theirs. */
async function myGuardian() {
  const parent = await requireRole('parent')
  const { data, error } = await serviceClient().from('guardians').select('id').eq('profile_id', parent.id).maybeSingle()
  if (error || !data) throw new Error('No guardian for this login')
  return data.id as string
}
async function step(name: 'answer_call' | 'decline_call' | 'end_call', id: string) {
  const { data, error } = await serviceClient().rpc(name, { p_guardian: await myGuardian(), p_call: id })
  if (error) throw new Error(`[call] ${name} failed`)
  return data as boolean
}

/** The call ringing for this parent now, and how long it still rings. */
export async function ringingCall(): Promise<{ id: string; ringsFor: number; live: boolean } | null> {
  const { data, error } = await serviceClient().from('calls').select('id,ringing_at,kind').eq('guardian_id', await myGuardian()).or('kind.eq.ai,started_by.eq.school').eq('status', 'ringing')
    .order('ringing_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error('[call] could not look for a call')
  const ringsFor = data ? RING_MS - (Date.now() - Date.parse(data.ringing_at)) : 0
  return data && ringsFor > 0 ? { id: data.id, ringsFor, live: data.kind === 'live' } : null
}

/** Null when it is too late, or the call was already answered on another page. */
export async function acceptCall(id: string): Promise<{ script: string; reason: Reason; audio: string | null } | null> {
  if (!await step('answer_call', id)) return null
  const { data, error } = await serviceClient().from('calls').select('script,reason,audio_path').eq('id', id).single()
  if (error) throw new Error('[call] could not read the call')
  const audio = await voiceLink(data.audio_path)
  if (!audio) await fail(id, 'The audio is missing.')
  return { script: data.script, reason: data.reason, audio }
}
async function fail(id: string, reason: string) {
  await serviceClient().rpc('fail_call', { p_call: id, p_error: reason })
}

export async function declineCall(id: string) { await step('decline_call', id) }

export async function pressKey(id: string, key: '1' | '2' | '9') {
  const { data, error } = await serviceClient().rpc('press_key', { p_guardian: await myGuardian(), p_call: id, p_key: key })
  if (error) throw new Error('[call] key failed')
  return data as boolean
}

export async function endCall(id: string) {
  await step('end_call', id)
  revalidatePath('/parent', 'layout')
}

/** The parent's own phone could not play the recording. */
export async function reportSilence(id: string) {
  const { data } = await serviceClient().from('calls').select('id').eq('id', id).eq('guardian_id', await myGuardian()).eq('status', 'answered').maybeSingle()
  if (data) await fail(id, 'The audio would not play on the parent’s phone.')
}
