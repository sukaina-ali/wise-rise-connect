import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo/accounts'
import { dayInKarachi } from '@/lib/dates'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), today = dayInKarachi(new Date())
const login = { email: `teacher-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() }
let staff = '', other = '', teacher: SupabaseClient
const WORDS = 'Assalam-o-alaikum. This is an automated message from Wise and Rise School. Your child was marked absent today. Press 1 if you know, press 2 for a call back, or press 9 to stop automated calls.'

/** Each test uses its own class, so they can't disturb each other. */
let next = 0
async function classOf(size: number, { optedOut = false } = {}) {
  const section = String.fromCharCode(65 + next++)
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: Array.from({ length: size }, (_, i) => ({ line: i, family_code: `A-${tag}-${section}${i}`, guardian_name: `Mr. Parent ${section}${i}`,
    phone: `+92399600${String(section.charCodeAt(0) * 10 + i).padStart(4, '0')}`, language: 'en', student_name: `Child ${section}${i}`, class: '5', section, month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' })) }))
  await must(server.from('teachers').update({ class: '5', section }).eq('profile_id', staff).select('id'))
  const students = await must(server.from('students').select('id,name,families(guardians(id))').eq('school_id', school).eq('section', section).order('name')) as unknown as { id: string; name: string; families: { guardians: { id: string }[] } }[]
  if (optedOut) await must(server.from('guardians').update({ opted_out: true }).eq('id', students[0].families.guardians[0].id).select('id'))
  return { section, ids: students.map((s) => s.id) }
}
const submit = (section: string, absent: string[], { actor = staff, day = today } = {}) => server.rpc('submit_attendance', { p_school: school, p_actor: actor, p_class: '5', p_section: section, p_day: day, p_absent: absent })
const reopen = (section: string) => must(server.rpc('reopen_attendance', { p_school: school, p_actor: null, p_class: '5', p_section: section, p_day: today }))
const callsOf = (ids: string[]) => must(server.from('calls').select('id,student_id,status,script,approvals(id,status)').in('student_id', ids)) as unknown as Promise<{ id: string; student_id: string; status: string; script: string | null; approvals: { id: string; status: string }[] }[]>
const write = async (call: { id: string; student_id: string }) => {
  const [row] = await must(server.from('calls').select('guardian_id').eq('id', call.id))
  await must(server.rpc('save_script', { p_school: school, p_actor: staff, p_call: call.id, p_guardian: row.guardian_id, p_student: call.student_id, p_reason: 'absent', p_script: WORDS, p_json: null, p_ok: true, p_reasons: [] }))
}
const approve = (id: string) => server.rpc('approve_call', { p_school: school, p_actor: null, p_call: id, p_script: WORDS })

beforeAll(async () => {
  await must(server.from('schools').insert({ id: school, name: `Test ${tag}` }))
  const made = await Promise.all([login, { email: `teacher-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() }].map((l) => server.auth.admin.createUser({ ...l, email_confirm: true })))
  ;[staff, other] = made.map((m) => m.data.user!.id)
  await must(server.from('profiles').insert([staff, other].map((id) => ({ id, school_id: school, role: 'teacher', full_name: 'Test teacher' }))))
  await must(server.from('teachers').insert([{ school_id: school, name: 'Mrs. Test', subject: 'English', class: '5', section: 'A', profile_id: staff }, { school_id: school, name: 'Mr. Other', subject: 'Maths', profile_id: other }]))
  teacher = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  await teacher.auth.signInWithPassword(login)
})
afterAll(async () => {
  await must(server.rpc('delete_test_school', { p_school: school }))
  await Promise.all([staff, other].map((id) => server.auth.admin.deleteUser(id)))
})

describe('submitting attendance', () => {
  it('saves the class, locks it, and puts one call per absent child in the queue', async () => {
    const { section, ids } = await classOf(3)
    const { data } = await submit(section, [ids[0], ids[2]])
    expect(data.result).toBe('submitted')
    expect(data.calls).toHaveLength(2)
    const rows = await must(server.from('attendance').select('student_id,absent,locked').in('student_id', ids))
    expect(rows).toHaveLength(3)
    expect(rows.filter((r) => r.absent).map((r) => r.student_id).sort()).toEqual([ids[0], ids[2]].sort())
    const calls = await callsOf(ids)
    expect(calls.map((c) => [c.status, c.script, c.approvals.map((a) => a.status)])).toEqual([['draft', null, ['pending']], ['draft', null, ['pending']]])
  })
  it('makes no second call when it is submitted twice, even at the same moment', async () => {
    const { section, ids } = await classOf(2)
    const results = await Promise.all([1, 2, 3].map(() => submit(section, [ids[0]])))
    expect(results.map((r) => r.data.result).sort()).toEqual(['locked', 'locked', 'submitted'])
    expect(await callsOf(ids)).toHaveLength(1)
  })
  it('refuses another teacher, a child from another class, and another day', async () => {
    const mine = await classOf(1), { section } = await classOf(1)
    expect((await submit(section, [], { actor: other })).error).not.toBeNull()
    expect((await submit(section, mine.ids)).error).not.toBeNull()
    expect((await submit(section, [], { day: '2026-01-05' })).error).not.toBeNull()
  })
  it('makes no call to a guardian who opted out, and tells the office', async () => {
    const { section, ids } = await classOf(1, { optedOut: true })
    expect((await submit(section, ids)).data.calls).toEqual([])
    expect(await callsOf(ids)).toEqual([])
    expect(await must(server.from('audit_log').select('text').eq('school_id', school).like('text', `%Child ${section}0%opted out%`))).toHaveLength(1)
  })
})

describe('reopening', () => {
  it('lets the teacher correct a mistake, withdraws the wrong call and keeps the right one', async () => {
    const { section, ids } = await classOf(2)
    await submit(section, ids)
    await reopen(section)
    expect((await submit(section, [ids[1]])).data).toMatchObject({ result: 'submitted', calls: [] })
    const calls = await callsOf(ids)
    expect(calls).toHaveLength(2)
    expect(calls.find((c) => c.student_id === ids[0])!.approvals.map((a) => a.status)).toEqual(['rejected'])
    expect(calls.find((c) => c.student_id === ids[1])!.approvals.map((a) => a.status)).toEqual(['pending'])
  })
  it('asks again when a withdrawn absence turns out to be right', async () => {
    const { section, ids } = await classOf(1)
    for (const absent of [ids, [], ids]) { await submit(section, absent); await reopen(section) }
    const [call, ...more] = await callsOf(ids)
    expect(more).toEqual([])
    expect(call.approvals.map((a) => a.status).sort()).toEqual(['pending', 'rejected'])
  })
})

describe('approving an absence call', () => {
  it('needs the checked words, and closes the draft in the queue', async () => {
    const { section, ids } = await classOf(1)
    await submit(section, ids)
    const [call] = await callsOf(ids)
    expect((await approve(call.id)).error).not.toBeNull()
    await write(call)
    expect((await approve(call.id)).data).toBe(true)
    expect((await callsOf(ids))[0]).toMatchObject({ status: 'approved', approvals: [{ status: 'approved' }] })
    const [item] = await must(server.from('approvals').select('draft').eq('id', call.approvals[0].id))
    expect(item.draft).toBe(WORDS)
  })
  it('is refused after a rejection, while the class is reopened, and on a later day', async () => {
    const rejected = await classOf(1), opened = await classOf(1), late = await classOf(1)
    const calls = []
    for (const c of [rejected, opened, late]) {
      await must(server.from('teachers').update({ section: c.section }).eq('profile_id', staff).select('id'))
      await submit(c.section, c.ids)
      const [call] = await callsOf(c.ids); await write(call); calls.push(call)
    }
    await must(server.rpc('decide_approval', { p_school: school, p_actor: null, p_id: calls[0].approvals[0].id, p_decision: 'rejected' }))
    await reopen(opened.section)
    await must(server.from('attendance').update({ day: '2026-12-01' }).eq('student_id', late.ids[0]).select('id'))
    const answers = await Promise.all(calls.map((c) => approve(c.id)))
    expect(answers.map((a) => a.error?.message)).toEqual([expect.stringContaining('rejected'), expect.stringContaining('absence changed'), expect.stringContaining('absence changed')])
  })
  it('can’t be approved from the queue without the call rules', async () => {
    const { section, ids } = await classOf(1)
    await submit(section, ids)
    const [call] = await callsOf(ids)
    expect((await server.rpc('decide_approval', { p_school: school, p_actor: null, p_id: call.approvals[0].id, p_decision: 'approved' })).error).not.toBeNull()
  })
})

describe('what a teacher can see', () => {
  it('is the children of their own classes, their own timetable and attendance, and nothing else', async () => {
    const mine = await classOf(2), theirs = await classOf(1)
    await submit(theirs.section, [])
    await must(server.from('teachers').update({ section: mine.section }).eq('profile_id', staff).select('id'))
    await submit(mine.section, [])
    expect((await must(teacher.from('students').select('id'))).map((s) => s.id).sort()).toEqual([...mine.ids].sort())
    expect(await must(teacher.from('attendance').select('id'))).toHaveLength(2)
    expect(await must(teacher.from('teachers').select('name'))).toEqual([{ name: 'Mrs. Test' }])
    for (const table of ['guardians', 'families', 'fees', 'payments', 'calls', 'approvals', 'audit_log']) expect((await teacher.from(table).select('*')).data ?? []).toEqual([])
    expect((await teacher.from('attendance').update({ absent: true }).eq('absent', false)).error).not.toBeNull()
    expect((await teacher.rpc('submit_attendance', { p_school: school, p_actor: staff, p_class: '5', p_section: mine.section, p_day: today, p_absent: [] })).error?.code).toBe('42501')
  })
  it('is hidden from parents', async () => {
    const parent = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    expect((await parent.auth.signInWithPassword({ email: DEMO_ACCOUNTS.parent.email, password: DEMO_PASSWORD })).error).toBeNull()
    for (const table of ['teachers', 'timetable_slots', 'attendance']) expect((await parent.from(table).select('*')).data ?? []).toEqual([])
  })
})
