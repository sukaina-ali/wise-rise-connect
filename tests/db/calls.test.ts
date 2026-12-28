import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { must, server } from './helpers'

const school = crypto.randomUUID(), rival = crypto.randomUUID(), tag = crypto.randomUUID().slice(0, 6)
let guardian = '', student = ''

const save = (change = {}) => server.rpc('save_script', { p_school: school, p_actor: null, p_call: null, p_guardian: guardian, p_student: student, p_reason: 'fee',
  p_script: 'First words', p_json: null, p_ok: true, p_reasons: [], ...change })
const approve = (id: string, p_script = 'First words', p_school = school) => server.rpc('approve_call', { p_school, p_actor: null, p_call: id, p_script })
const call = async (id: string) => (await must(server.from('calls').select('*').eq('id', id)))[0]
const audit = async () => (await must(server.from('audit_log').select('text').eq('school_id', school))).map((a) => a.text as string)

beforeAll(async () => {
  await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }]))
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [{ line: 2, family_code: `C-${tag}`, guardian_name: 'Mr. Test', phone: '+923998000009', language: 'ur',
    student_name: 'Test Caller', class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] }))
  const [row] = await must(server.from('students').select('id,families(guardians(id))').eq('school_id', school)) as unknown as { id: string; families: { guardians: { id: string }[] } }[]
  student = row.id; guardian = row.families.guardians[0].id
})
afterAll(async () => { for (const id of [school, rival]) await must(server.rpc('delete_test_school', { p_school: id })) })

describe('approving a call script', () => {
  it('saves a passed script as a draft, and a failed one as blocked with its reasons', async () => {
    expect(await call(await must(save()))).toMatchObject({ status: 'draft', approved_at: null, block_reasons: [], kind: 'ai' })
    expect(await call(await must(save({ p_ok: false, p_reasons: ['It says an amount.'] })))).toMatchObject({ status: 'blocked', block_reasons: ['It says an amount.'], checked_at: null })
  })
  it('approves once, however many tabs press the button', async () => {
    const id = await must(save())
    const results = await Promise.all([1, 2, 3].map(() => must(approve(id))))
    expect(results.filter((changed) => changed)).toHaveLength(1)
    expect(await call(id)).toMatchObject({ status: 'approved' })
    expect((await audit()).filter((t) => t.startsWith('Approved by administrator: Fee reminder call · Test Caller'))).toHaveLength(1)
  })
  it('an edit clears the approval', async () => {
    const id = await must(save())
    await must(approve(id))
    expect(await must(save({ p_call: id, p_script: 'New words' }))).toBe(id)
    expect(await call(id)).toMatchObject({ status: 'draft', approved_at: null, approved_by: null, script: 'New words' })
  })
  it('refuses to approve a blocked script, words the admin did not see, or another school’s call', async () => {
    const blocked = await must(save({ p_ok: false, p_reasons: ['x'] })), changed = await must(save({ p_script: 'Newer words' }))
    expect((await approve(blocked)).error?.message).toContain('not passed')
    expect((await approve(changed)).error?.message).toContain('changed')
    expect((await approve(changed, 'Newer words', rival)).error?.message).toContain('not found')
    expect((await call(changed)).approved_at).toBeNull()
  })
  it('refuses a student or guardian from another school or family', async () => {
    expect((await save({ p_school: rival })).error?.message).toContain('not found')
  })
  it('the database itself refuses a call that rings without an approval', async () => {
    const id = await must(save())
    const { error } = await server.from('calls').update({ status: 'ringing', ringing_at: new Date().toISOString() }).eq('id', id)
    expect(error).not.toBeNull()
  })
  it('a calling rule can hold a call back, and the script can be approved later', async () => {
    const id = await must(save())
    await must(server.rpc('block_call', { p_school: school, p_actor: null, p_call: id, p_reasons: ['Too late in the day.'] }))
    expect(await call(id)).toMatchObject({ status: 'blocked', block_reasons: ['Too late in the day.'] })
    expect((await audit()).some((t) => t.startsWith('Call blocked: Fee reminder call · Test Caller') && t.includes('Too late'))).toBe(true)
    expect(await must(approve(id))).toBe(true)
    expect(await call(id)).toMatchObject({ status: 'approved', block_reasons: [] })
  })
})

describe('the daily Gemini limit', () => {
  // A day long ago, so the real count for today is never touched.
  const day = `1999-01-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()]
  const use = (p_user: string, p_user_limit = 3, p_app_limit = 5) => must(server.rpc('use_ai', { p_user, p_day: day, p_user_limit, p_app_limit }))
  afterAll(async () => { await server.from('ai_usage').delete().in('user_id', [a, b]) })
  it('stops one person at their limit, even with requests at the same moment', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => use(a)))
    expect(results.filter(Boolean)).toHaveLength(3)
  })
  it('stops everybody at the limit for the whole app', async () => {
    const results = []
    for (let i = 0; i < 4; i++) results.push(await use(b, 10))
    expect(results).toEqual([true, true, false, false])
  })
})
