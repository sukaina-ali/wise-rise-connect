// Every Gemini model name in the app. Checked against ai.google.dev on 28 December 2026.
export const TEXT_MODEL = 'gemini-3.8-flash'
export const EMBED_MODEL = 'gemini-embedding-2'
export const VOICE_MODEL = 'gemini-3.8-flash-tts'
export const VOICE = 'Sulafat'

/** Gemini requests allowed each day. The demo logins are public, so one person and the whole app are both limited. */
export const DAILY_LIMIT = { person: 80, app: 200 }
