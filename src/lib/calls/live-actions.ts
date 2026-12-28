'use server'

import { currentProfile, type Profile } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'
import { callingRules } from './rules'
import { hoursOverride } from './service'
import { RING_MS } from './status'

const FAILED = 'The call could not be started. Please try again.'

/** Who is asking, in the form the database checks. An admin acts for their school, a parent only for themself. */
async function whoAsks() {
  const profile = await currentProfile()
  if (profile?.role === 'admin') return { profile, side: 'school' as const, who: { p_guardian: null, p_school: profile.school_id, p_staff: profile.id } }
  if (profile?.role !== 'parent') throw new Error('[call] not signed in')
  const { data } = await serviceClient().from('guardians').select('id').eq('profile_id', profile.id).maybeSingle()
  if (!data) throw new Error('[call] no guardian for this login')
  return { profile: profile as Profile, side: 'parent' as const, who: { p_guardian: data.id as string, p_school: null, p_staff: null } }
}

/** Starts ringing the other side. An admin names the guardian. A parent always calls their own school. */
export async function startLive(guardian?: string): Promise<{ id?: string; error?: string }> {
  try {
    const { profile, side, who } = await whoAsks(), db = serviceClient()
    if (side === 'school') {
      const [blocked] = callingRules({ now: new Date(), optedOut: false, rangAt: [], hoursOverride: hoursOverride() })
      if (blocked) return { error: blocked }
    }
    const { data, error } = await db.rpc('start_live', { p_school: profile.school_id, p_guardian: who.p_guardian ?? guardian, p_by: side, p_staff: who.p_staff })
    if (error) throw new Error(`[call] live call refused: ${error.code}`)
    return data.result === 'ringing' ? { id: data.id } : { error: 'Busy: one of you is already on a call. Please try again in a few minutes.' }
  } catch (error) {
    console.error((error as Error).message)
    return { error: FAILED }
  }
}

/** False when it is too late, or someone else answered first. */
export async function answerLive(id: string): Promise<boolean> {
  const { data, error } = await serviceClient().rpc('answer_live', { p_call: id, ...(await whoAsks()).who })
  if (error) throw new Error(`[call] answer failed: ${error.code}`)
  return data
}

export type LiveStep = 'connected' | 'seen' | 'end' | 'decline' | 'fail'
/** False when the call is already over. */
export async function liveStep(id: string, step: LiveStep): Promise<boolean> {
  const { data, error } = await serviceClient().rpc('live_step', { p_call: id, p_step: step, p_error: step === 'fail' ? 'The two devices could not connect. Wi-Fi may help.' : null, ...(await whoAsks()).who })
  if (error) throw new Error(`[call] ${step} failed: ${error.code}`)
  return data
}

/** A parent's call ringing in the office now. */
export async function callAtTheOffice(): Promise<{ id: string; name: string; ringsFor: number } | null> {
  const { profile, side } = await whoAsks()
  if (side !== 'school') return null
  const { data, error } = await serviceClient().from('calls').select('id,ringing_at,guardians(name)').eq('school_id', profile.school_id).eq('kind', 'live').eq('started_by', 'parent').eq('status', 'ringing')
    .order('ringing_at', { ascending: false }).limit(1).maybeSingle().overrideTypes<{ id: string; ringing_at: string; guardians: { name: string } }, { merge: false }>()
  if (error) throw new Error(`[call] could not look for a call: ${error.code}`)
  const ringsFor = data ? RING_MS - (Date.now() - Date.parse(data.ringing_at)) : 0
  return data && ringsFor > 0 ? { id: data.id, name: data.guardians.name, ringsFor } : null
}

export async function askCallback(): Promise<boolean> {
  const { who } = await whoAsks()
  if (!who.p_guardian) return false
  const { error } = await serviceClient().rpc('ask_callback', { p_guardian: who.p_guardian })
  if (error) console.error('[call] callback failed:', error.code)
  return !error
}
