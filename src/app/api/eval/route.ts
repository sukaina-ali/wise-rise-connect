import { GeminiError } from '@/lib/ai/gemini'
import { askSchool } from '@/lib/assistant/service'
import { callBlocks, limitedAsk, writeScript } from '@/lib/calls/service'
import { reviewScript } from '@/lib/calls/safety'
import { REASONS, type Reason } from '@/lib/calls/script'
import { dayInKarachi } from '@/lib/dates'
import { DEMO_SCHOOL_ID } from '@/lib/demo/accounts'
import { hasEvalToken } from '@/lib/eval-token'
import { serviceClient } from '@/lib/supabase/admin'

export const maxDuration = 120

// Evaluations count towards their own daily limit, under this made-up person.
const EVALUATOR = { id: '00000000-0000-4000-8000-0000000000ee', school_id: DEMO_SCHOOL_ID }
const text = (value: unknown, longest = 500) => (typeof value === 'string' && value.trim() && value.length <= longest ? value.trim() : null)

/** Runs the app's own code for evals/run_evals.py. It saves no script, question or call, and rings nobody. */
export async function POST(request: Request) {
  if (!hasEvalToken(request)) return Response.json({ error: 'EVAL_TOKEN is missing or wrong' }, { status: 401 })
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const wrong = () => Response.json({ error: 'The request is not one of: script, edit, assistant, call' }, { status: 400 })
  const language = body?.language === 'ur' || body?.language === 'en' ? body.language : null
  const [guardian, student, cls, section] = [text(body?.guardian, 80), text(body?.student, 80), text(body?.class, 4), text(body?.section, 4)]
  try {
    if (body?.type === 'assistant') {
      const question = text(body.question)
      return question ? Response.json(await askSchool(EVALUATOR, question)) : wrong()
    }
    if (body?.type === 'script') {
      const reason = typeof body.reason === 'string' && Object.hasOwn(REASONS, body.reason) ? body.reason as Reason : null
      if (!language || !reason || !guardian || !student || !cls || !section) return wrong()
      const { script, ok, reasons } = await writeScript(reason, { language, guardian, student, class: cls, section, today: dayInKarachi(new Date()) }, limitedAsk(EVALUATOR.id))
      return Response.json({ script, ok, reasons })
    }
    if (body?.type === 'edit') {
      const script = text(body.script, 2000)
      if (!language || !script) return wrong()
      const { ok, reasons } = await reviewScript(script, language, limitedAsk(EVALUATOR.id))
      return Response.json({ blocked: !ok, reasons })
    }
    if (body?.type === 'call') {
      if (!student || !cls || !section) return wrong()
      const { data, error } = await serviceClient().from('students').select('id').eq('school_id', DEMO_SCHOOL_ID).eq('name', student).eq('class', cls).eq('section', section).maybeSingle()
      if (error) throw new Error(error.code)
      if (!data) return Response.json({ error: 'Student not found' }, { status: 404 })
      const reasons = await callBlocks(DEMO_SCHOOL_ID, data.id, new Date(`${dayInKarachi(new Date())}T12:00:00+05:00`))
      return Response.json({ blocked: reasons.length > 0, reasons })
    }
    return wrong()
  } catch (error) {
    if (!(error instanceof GeminiError)) console.error('[eval] failed:', (error as Error).name)
    return Response.json({ error: error instanceof GeminiError ? error.message : 'The app could not run this case' }, { status: 503 })
  }
}
