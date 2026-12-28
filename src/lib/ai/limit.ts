import 'server-only'
import { dayInKarachi } from '../dates'
import { serviceClient } from '../supabase/admin'
import { GeminiError } from './gemini'
import { DAILY_LIMIT } from './models'

/** Counts one Gemini request for this person. Throws when today's limit is used up. */
export async function countRequest(userId: string) {
  const { data, error } = await serviceClient().rpc('use_ai', { p_user: userId, p_day: dayInKarachi(new Date()), p_user_limit: DAILY_LIMIT.person, p_app_limit: DAILY_LIMIT.app })
  if (error) throw new GeminiError('The daily limit could not be checked. Please try again.')
  if (!data) throw new GeminiError('Today’s limit for AI requests has been reached. Please try again tomorrow.')
}
