import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayInKarachi } from '@/lib/dates'
import { must, server } from './helpers'

// Gaps found by the independent review on 29 December 2026.
const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID()
let made = 0
type Made = { student: string; guardian: string; family: string; fee: string; code: string; phone: string; row: Record<string, unknown> }
async function child(): Promise<Made> {
  const n = ++made, code = `V-${tag}-${n}`, phone = `+9239970000${String(n).padStart(2, '0')}`
  const row = { line: 2, family_code: code, guardian_name: `Mr. Review ${n}`, phone, language: 'en', student_name: `Review ${n}`, class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }
  await load(row)
  const [f] = await must(server.from('families').select('id,guardians(id),students(id,fees(id))').eq('family_code', code)) as unknown as { id: string; guardians: { id: string }[]; students: { id: string; fees: { id: string }[] }[] }[]
  return { family: f.id, guardian: f.guardians[0].id, student: f.students[0].id, fee: f.students[0].fees[0].id, code, phone, row }
}
const load = (row: object) => must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [row] }))
const audit = async () => (await must(server.from('audit_log').select('text').eq('school_id', school))).map((a) => a.text as string)

beforeAll(async () => { await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }])) })
afterAll(async () => { await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school })))) })

describe('a fee draft and a payment', () => {
  const draft = (c: Made) => must(server.rpc('create_approval', { p_school: school, p_actor: null, p_department: 'Finance', p_action: 'Fee reminder', p_record: 'Review', p_subject_type: 'fee_account', p_subject: c.student,
    p_draft: 'PKR 9,000 is due', p_reason: 'Test', p_payload: { message: { kind: 'fee_reminder', guardian_id: c.guardian, student_id: c.student } } }))
  const decide = (p_id: string, p_decision = 'approved') => server.rpc('decide_approval', { p_school: school, p_actor: null, p_id, p_decision })
  const pay = (c: Made) => must(server.rpc('record_payment', { p_school: school, p_actor: null, p_fee: c.fee, p_amount: 9000, p_paid_on: '2026-12-20', p_reference: 'R1' }))
  it('can’t be approved once a payment was recorded, but can be rejected', async () => {
    const c = await child(), id = await draft(c)
    await pay(c)
    expect((await decide(id)).error?.message).toMatch(/^Not approved: .*payment/)
    expect(await must(server.from('messages').select('id').eq('approval_id', id))).toEqual([])
    expect((await decide(id, 'rejected')).data).toEqual({ changed: true, status: 'rejected' })
  })
  it('is approved as before when nothing was paid', async () => {
    expect((await decide(await draft(await child()))).data).toEqual({ changed: true, status: 'approved' })
  })
})

describe('a fee list that still has a replaced family code', () => {
  it('updates the same family, adds nobody, and does not bring the old code back', async () => {
    const c = await child()
    const code = await must(server.rpc('new_family_code', { p_school: school, p_actor: null, p_family: c.family })) as string
    expect(await load({ ...c.row, amount_paid: 3000 })).toMatchObject({ saved: 1, new_students: 0, skipped: [] })
    expect(await must(server.from('families').select('id').eq('family_code', c.code))).toEqual([])
    expect(await must(server.from('students').select('id').eq('school_id', school).eq('name', c.row.student_name as string))).toEqual([{ id: c.student }])
    expect(await must(server.from('payments').select('amount').eq('fee_id', c.fee))).toEqual([{ amount: 3000 }])
    expect(await must(server.rpc('check_join', { p_code: c.code, p_phone: c.phone, p_key: tag }))).toBe(false)
    expect(await must(server.rpc('check_join', { p_code: code, p_phone: c.phone, p_key: tag }))).toBe(true)
  })
  it('works after the code was replaced twice', async () => {
    const c = await child()
    for (let i = 0; i < 2; i++) await must(server.rpc('new_family_code', { p_school: school, p_actor: null, p_family: c.family }))
    expect(await load(c.row)).toMatchObject({ saved: 1, new_students: 0 })
  })
})

describe('a parent who said they paid', () => {
  const claim = (c: Made) => must(server.rpc('claim_payment', { p_guardian: c.guardian, p_fees: [c.fee] }))
  const close = (c: Made, p_school = school) => server.rpc('close_claims', { p_school, p_actor: null, p_student: c.student })
  const open = async (c: Made) => (await must(server.from('payment_claims').select('id').eq('fee_id', c.fee).is('closed_at', null))).length
  it('can be answered with "no payment found", which is logged and changes no balance', async () => {
    const c = await child()
    await claim(c)
    expect(await open(c)).toBe(1)
    expect((await close(c, rival)).data).toBe(false)
    expect((await close(c)).data).toBe(true)
    expect((await close(c)).data).toBe(false)
    expect(await open(c)).toBe(0)
    expect(await must(server.from('payments').select('id').eq('fee_id', c.fee))).toEqual([])
    expect((await audit()).filter((t) => t.startsWith(`No payment found: ${c.row.student_name},`))).toHaveLength(1)
  })
  it('can say it again later', async () => {
    const c = await child()
    await claim(c); await close(c)
    expect(await claim(c)).toBe(1)
    expect(await open(c)).toBe(1)
    expect(await claim(c)).toBe(0)
  })
})

describe('an absence call made on the AI calls page', () => {
  const WORDS = 'Your child was marked absent today.'
  const call = (c: Made) => must(server.rpc('save_script', { p_school: school, p_actor: null, p_call: null, p_guardian: c.guardian, p_student: c.student, p_reason: 'absent', p_script: WORDS, p_json: null, p_ok: true, p_reasons: [] }))
  const approve = (p_call: string) => server.rpc('approve_call', { p_school: school, p_actor: null, p_call, p_script: WORDS })
  const mark = (c: Made, day: string, absent: boolean) => must(server.from('attendance').insert({ school_id: school, student_id: c.student, class: '5', section: 'B', day, absent }))
  it('can’t be approved unless the child is marked absent today', async () => {
    const [nobody, present, before] = [await child(), await child(), await child()]
    await mark(present, dayInKarachi(new Date()), false)
    await mark(before, '2026-12-01', true)
    for (const c of [nobody, present, before]) expect((await approve(await call(c))).error?.message).toContain('absence changed')
  })
  it('can be approved when the child is marked absent today', async () => {
    const c = await child()
    await mark(c, dayInKarachi(new Date()), true)
    expect((await approve(await call(c))).data).toBe(true)
  })
})
