import 'server-only'
import { asWav, audioName, wavSeconds } from '../calls/audio'
import { serviceClient } from '../supabase/admin'
import { GeminiError, geminiFetch } from './gemini'
import { countRequest } from './limit'
import { VOICE, VOICE_MODEL } from './models'

export const AUDIO_BUCKET = 'call-audio'
const STYLE = {
  ur: 'polite, warm and clear Pakistani Urdu, like a school office receptionist, at an unhurried pace',
  en: 'polite, warm and clear English with a light Pakistani accent, like a school office receptionist, at an unhurried pace',
}

/** Records the words, or reuses an earlier recording of the same words. Returns the file name in the private bucket. */
export async function recordVoice(text: string, language: 'ur' | 'en', userId: string) {
  const bucket = serviceClient().storage.from(AUDIO_BUCKET), name = audioName(text, `${VOICE} ${STYLE[language]}`, VOICE_MODEL)
  const { data: exists } = await bucket.exists(name)
  if (exists) return name
  await countRequest(userId)
  const wav = await geminiFetch(VOICE_MODEL, 'generateContent', {
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: STYLE[language] } }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: VOICE } } },
  }, (answer) => {
    const audio = answer.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData
    const bytes = asWav(Buffer.from(audio?.data ?? '', 'base64'), audio?.mimeType ?? '')
    if (wavSeconds(bytes) < 3) throw new SyntaxError('too short')
    return bytes
  })
  const { error } = await bucket.upload(name, wav, { contentType: 'audio/wav', upsert: true })
  if (error) {
    console.error('[call] audio upload failed:', error.name)
    throw new GeminiError('The voice was made but could not be saved. Please try again.')
  }
  return name
}

/** A link to the recording that stops working after an hour. Null when the recording is missing. */
export async function voiceLink(name: string | null) {
  if (!name) return null
  const { data } = await serviceClient().storage.from(AUDIO_BUCKET).createSignedUrl(name, 3600)
  return data?.signedUrl ?? null
}
