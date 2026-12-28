import 'server-only'
import { GeminiError } from '../ai/gemini'
import { recordVoice } from '../ai/voice'
import { serviceClient } from '../supabase/admin'

/** One way to deliver an approved call. A telephone provider could be added later in a second file. */
export interface CallProvider {
  startCall(call: { callId: string }): Promise<void>
}

const REFUSED: Record<string, string> = {
  opted_out: 'This guardian opted out of automated calls.', limit: 'This guardian already had 2 calls in the last 7 days.', busy: 'This parent is already on a call.',
}

/** Rings the parent's open Wise and Rise page. It never uses the telephone network. */
export const InAppProvider: CallProvider = {
  async startCall({ callId }) {
    const db = serviceClient()
    const fail = (reason: string) => db.rpc('fail_call', { p_call: callId, p_error: reason })
    try {
      const { data: call, error } = await db.from('calls').select('script,approved_by,status,guardians(language)').eq('id', callId).single()
        .overrideTypes<{ script: string; approved_by: string; status: string; guardians: { language: 'ur' | 'en' } }, { merge: false }>()
      if (error) throw error
      if (call.status !== 'approved') return
      const audio = await recordVoice(call.script, call.guardians.language, call.approved_by)
      const { data: result, error: failed } = await db.rpc('start_call', { p_call: callId, p_audio: audio })
      if (failed) throw failed
      if (REFUSED[result]) await fail(REFUSED[result])
    } catch (error) {
      console.error('[call] could not start:', (error as Error).name)
      await fail(error instanceof GeminiError ? `The voice could not be made. ${error.message}` : 'The call could not be started.')
    }
  },
}
