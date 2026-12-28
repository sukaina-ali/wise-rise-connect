import { FollowUpError } from '@/lib/admissions/follow-up'
import { draftFollowUp } from '@/lib/admissions/service'
import { GeminiError } from '@/lib/ai/gemini'
import { currentProfile } from '@/lib/auth'

export const maxDuration = 60

/** An address of its own, not a server action, so the office can keep working on the page while Gemini writes. */
export async function POST(request: Request) {
  const id = (await request.text()).slice(0, 40)
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'Choose an enquiry.' }, { status: 400 })
  const profile = await currentProfile()
  if (profile?.role !== 'admin') return Response.json({ error: 'Please sign in again.' }, { status: 403 })
  try {
    return Response.json(await draftFollowUp(profile, id))
  } catch (problem) {
    if (problem instanceof FollowUpError || problem instanceof GeminiError) return Response.json({ error: problem.message }, { status: 422 })
    console.error('[admissions] follow-up failed:', (problem as Error).message)
    return Response.json({ error: 'The follow-up could not be written. Please try again.' }, { status: 500 })
  }
}
