import 'server-only'
import { askGemini, GeminiError } from '../ai/gemini'
import { countRequest } from '../ai/limit'
import { TEXT_MODEL } from '../ai/models'
import { dayInKarachi } from '../dates'
import { mainGuardian, overdueAccounts } from '../finance/accounts'
import { serviceClient } from '../supabase/admin'
import { callingRules, checkScript } from './rules'
import { reviewScript, type Ask } from './safety'
import { scriptRequest, scriptText, type Reason, type ScriptFacts, type ScriptParts } from './script'

export class CallError extends Error {}
export type CallDraft = { id: string; script: string; ok: boolean; reasons: string[] }
type Person = { id: string; school_id: string }
type Guardian = { id: string; name: string; phone_e164: string; language: 'ur' | 'en'; opted_out: boolean; profile_id: string | null }

export const hoursOverride = () => process.env.CALL_HOURS_OVERRIDE === 'on'

/** Gemini with the daily limit counted first. */
export const limitedAsk = (userId: string): Ask => async (request) => {
  await countRequest(userId)
  return askGemini({ model: TEXT_MODEL, ...request })
}

/** Writes a script and checks it. If the first version breaks a rule, Gemini gets one chance to correct it. */
export async function writeScript(reason: Reason, facts: ScriptFacts, ask: Ask) {
  let problems: string[] = []
  for (let attempt = 1; ; attempt++) {
    const parts = await ask(scriptRequest(reason, facts, problems)) as ScriptParts
    if (![parts?.greeting, parts?.body, parts?.options].every((p) => typeof p === 'string')) throw new GeminiError('Gemini did not answer properly. Please try again.')
    const script = scriptText(parts)
    problems = checkScript(script, facts.language)
    if (!problems.length || attempt === 2) return { parts, script, ...await reviewScript(script, facts.language, ask) }
  }
}

async function findStudent(school: string, studentId: string) {
  const { data, error } = await serviceClient().from('students').select('id,name,class,section,families(guardians(id,name,phone_e164,language,opted_out,profile_id))')
    .eq('school_id', school).eq('id', studentId).maybeSingle().overrideTypes<{ id: string; name: string; class: string; section: string; families: { guardians: Guardian[] } }, { merge: false }>()
  if (error) throw new Error(`Could not read the student: ${error.message}`)
  const guardian = data && mainGuardian(data.families.guardians)
  if (!data || !guardian) throw new CallError('This student or their guardian was not found.')
  return { student: data, guardian }
}

type Saved = { call: string | null; guardian: string; student: string; reason: Reason; script: string; parts: ScriptParts | null; ok: boolean; reasons: string[] }
async function save(admin: Person, s: Saved): Promise<CallDraft> {
  const { data, error } = await serviceClient().rpc('save_script', { p_school: admin.school_id, p_actor: admin.id, p_call: s.call, p_guardian: s.guardian, p_student: s.student,
    p_reason: s.reason, p_script: s.script, p_json: s.parts, p_ok: s.ok, p_reasons: s.reasons })
  if (error) {
    if (error.message.includes('already started')) throw new CallError('This call has already started, so its words can’t change.')
    throw new Error(`Could not save the script: ${error.message}`)
  }
  return { id: data, script: s.script, ok: s.ok, reasons: s.reasons }
}

/** A call may only say what the records say today. Returns why it can't be made, or an empty text. */
async function notTrueToday(school: string, student: { id: string; name: string }, reason: Reason) {
  const today = dayInKarachi(new Date())
  if (reason === 'fee' && !(await overdueAccounts(school, today, student.id)).length) return `${student.name} has no overdue fees, so this call can’t be made.`
  if (reason !== 'absent') return ''
  const { data, error } = await serviceClient().from('attendance').select('id').eq('school_id', school).eq('student_id', student.id).eq('day', today).eq('absent', true).maybeSingle()
  if (error) throw new Error(`Could not read the attendance: ${error.message}`)
  return data ? '' : `${student.name} is not marked absent today, so this call can’t be made.`
}

export async function generateCall(admin: Person, studentId: string, reason: Reason, call: string | null): Promise<CallDraft> {
  const { student, guardian } = await findStudent(admin.school_id, studentId)
  if (guardian.opted_out) throw new CallError(`${guardian.name} opted out of automated calls.`)
  const today = dayInKarachi(new Date()), wrong = await notTrueToday(admin.school_id, student, reason)
  if (wrong) throw new CallError(wrong)
  const written = await writeScript(reason, { language: guardian.language, guardian: guardian.name, student: student.name, class: student.class, section: student.section, today }, limitedAsk(admin.id))
  return save(admin, { call, guardian: guardian.id, student: student.id, reason, ...written })
}

type CallRow = { id: string; reason: Reason; guardian_id: string; student_id: string; status: string; guardians: { language: 'ur' | 'en'; opted_out: boolean }; students: { name: string } }
async function findCall(school: string, id: string) {
  const { data, error } = await serviceClient().from('calls').select('id,reason,guardian_id,student_id,status,guardians(language,opted_out),students(name)').eq('school_id', school).eq('id', id).eq('kind', 'ai')
    .maybeSingle().overrideTypes<CallRow, { merge: false }>()
  if (error) throw new Error(`Could not read the call: ${error.message}`)
  if (!data) throw new CallError('This call was not found.')
  return data
}

/** Every edit goes through both checks again, and loses any approval it had. */
export async function editCall(admin: Person, id: string, script: string): Promise<CallDraft> {
  const call = await findCall(admin.school_id, id)
  const result = await reviewScript(script, call.guardians.language, limitedAsk(admin.id))
  return save(admin, { call: id, guardian: call.guardian_id, student: call.student_id, reason: call.reason, script, parts: null, ...result })
}

async function rulesFor(guardian: string, optedOut: boolean, now: Date) {
  const { data: rang, error } = await serviceClient().from('calls').select('ringing_at').eq('guardian_id', guardian).eq('kind', 'ai').not('ringing_at', 'is', null)
    .gte('ringing_at', new Date(now.getTime() - 8 * 86_400_000).toISOString())
  if (error) throw new Error(`Could not read earlier calls: ${error.message}`)
  return callingRules({ now, optedOut, rangAt: rang.map((c) => c.ringing_at), hoursOverride: hoursOverride() })
}

/** The calling rules that would stop a call about this student at this moment. Changes nothing. */
export async function callBlocks(school: string, studentId: string, now: Date) {
  const { guardian } = await findStudent(school, studentId)
  return rulesFor(guardian.id, guardian.opted_out, now)
}

/** Records the approval, unless a calling rule stops this call. Returns the rules that stopped it. */
export async function approveCall(admin: Person, id: string, script: string): Promise<{ blocked: string[] }> {
  const db = serviceClient(), call = await findCall(admin.school_id, id)
  // The fee may have been paid since the words were written. The database checks an absence itself.
  const wrong = call.reason === 'fee' ? await notTrueToday(admin.school_id, { id: call.student_id, name: call.students.name }, 'fee') : ''
  if (wrong) throw new CallError(wrong)
  const blocked = await rulesFor(call.guardian_id, call.guardians.opted_out, new Date())
  const { error: failed } = blocked.length
    ? await db.rpc('block_call', { p_school: admin.school_id, p_actor: admin.id, p_call: id, p_reasons: blocked })
    : await db.rpc('approve_call', { p_school: admin.school_id, p_actor: admin.id, p_call: id, p_script: script })
  if (failed) {
    if (/script changed|not passed/.test(failed.message)) throw new CallError('The words changed since they were checked. Please check them again.')
    if (failed.message.includes('absence changed')) throw new CallError('This absence was corrected or reopened, or it is not from today, so the call was not made.')
    if (failed.message.includes('was rejected')) throw new CallError('This call was already rejected. Nothing was sent.')
    if (failed.message.includes('already started')) throw new CallError('This call has already started.')
    throw new Error(`Could not approve the call: ${failed.message}`)
  }
  return { blocked }
}
