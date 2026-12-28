import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { must, server } from './helpers'

// A separate school, so nothing here touches the demo.
const school = crypto.randomUUID(), rival = crypto.randomUUID(), tag = crypto.randomUUID().slice(0, 6)
const row = (change = {}) => ({ line: 2, family_code: `T-${tag}`, guardian_name: 'Mr. Test', phone: '+923998000001', language: 'ur', student_name: 'Test One',
  class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05', ...change })
const load = (rows: object[], p_school = school) => must(server.rpc('import_fee_rows', { p_school, p_actor: null, p_rows: rows, p_skipped: 0 }))
const students = () => must(server.from('students').select('id,name,class,fees(id,amount_due,payments(amount))').eq('school_id', school).order('name'))
const audit = async () => (await must(server.from('audit_log').select('text').eq('school_id', school))).map((a) => a.text)

beforeAll(async () => { await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }])) })
afterAll(async () => { await must(server.rpc('delete_test_school', { p_school: school })); await must(server.rpc('delete_test_school', { p_school: rival })) })

describe('importing a fee list', () => {
  it('adds families, guardians, students, fees and payments', async () => {
    expect(await load([row(), row({ line: 3, student_name: 'Test Two', class: '3', amount_paid: 7000, amount_due: 7000 })])).toMatchObject({ saved: 2, new_students: 2, skipped: [] })
    expect((await students()).map((s) => [s.name, s.fees[0].payments])).toEqual([['Test One', []], ['Test Two', [{ amount: 7000 }]]])
  })
  it('creates no duplicates when the same file is imported again', async () => {
    const before = await students()
    expect(await load([row(), row({ line: 3, student_name: 'Test Two', class: '3', amount_paid: 7000, amount_due: 7000 })])).toMatchObject({ saved: 2, new_students: 0 })
    expect(await students()).toEqual(before)
  })
  it('does not count a payment twice when the office already recorded it', async () => {
    const [one] = await students()
    await must(server.rpc('record_payment', { p_school: school, p_actor: null, p_fee: one.fees[0].id, p_amount: 3000, p_paid_on: '2026-12-02', p_reference: 'A1' }))
    await load([row({ amount_paid: 5000 })])
    expect((await students())[0].fees[0].payments.reduce((n, p) => n + p.amount, 0)).toBe(5000)
  })
  it('skips a third guardian, and a family code from another school, with a reason', async () => {
    await load([row({ phone: '+923998000002' })])
    expect((await load([row({ phone: '+923998000003' })])).skipped).toEqual([{ line: 2, reason: expect.stringContaining('2 guardians') }])
    expect((await load([row()], rival)).skipped).toEqual([{ line: 2, reason: expect.stringContaining('another school') }])
  })
})

describe('recording a payment', () => {
  const pay = async (change = {}) => server.rpc('record_payment', { p_school: school, p_actor: null, p_fee: (await students())[0].fees[0].id, p_amount: 1000, p_paid_on: '2026-12-20', p_reference: 'B1', ...change })
  it('saves it once, even when the button is pressed twice', async () => {
    const results = await Promise.all([pay(), pay()])
    expect(results.map((r) => r.error === null).sort()).toEqual([false, true])
  })
  it('refuses more than is owed, and a fee from another school', async () => {
    expect((await pay({ p_reference: 'B2', p_amount: 90000 })).error?.message).toContain('more than is owed')
    expect((await pay({ p_reference: 'B3', p_school: rival })).error?.message).toContain('not found')
  })
})

describe('approvals', () => {
  const ask = async (subject = crypto.randomUUID()) => {
    const [s] = await students()
    const [g] = await must(server.from('guardians').select('id,families!inner(school_id)').eq('families.school_id', school).limit(1))
    return must(server.rpc('create_approval', { p_school: school, p_actor: null, p_department: 'Finance', p_action: 'Fee reminder', p_record: `Test One ${subject}`,
      p_subject_type: 'fee', p_subject: subject, p_draft: 'Hello', p_reason: 'Test', p_payload: { message: { kind: 'fee_reminder', guardian_id: g.id, student_id: s.id } } }))
  }
  const decide = (p_id: string, p_decision = 'approved', p_school = school) => must(server.rpc('decide_approval', { p_school, p_actor: null, p_id, p_decision }))
  const messages = async (approval_id: string) => (await must(server.from('messages').select('id,body,opened_at').eq('approval_id', approval_id)))

  it('has one effect when two tabs approve at the same moment', async () => {
    const id = await ask()
    const results = await Promise.all([decide(id), decide(id), decide(id, 'rejected')])
    expect(results.filter((r) => r.changed)).toHaveLength(1)
    const { status } = (await must(server.from('approvals').select('status').eq('id', id)))[0]
    expect((await messages(id)).length).toBe(status === 'approved' ? 1 : 0)
    expect((await audit()).filter((t) => t.includes('by administrator'))).toHaveLength(1)
  })
  it('creates no message when rejected', async () => {
    const id = await ask()
    expect(await decide(id, 'rejected')).toEqual({ changed: true, status: 'rejected' })
    expect(await messages(id)).toEqual([])
  })
  it('keeps one waiting draft per record', async () => {
    const subject = crypto.randomUUID()
    expect(await ask(subject)).toBeTruthy()
    const again = await server.rpc('create_approval', { p_school: school, p_actor: null, p_department: 'Finance', p_action: 'x', p_record: 'x', p_subject_type: 'fee', p_subject: subject, p_draft: 'x', p_reason: 'x', p_payload: {} })
    expect(again).toMatchObject({ data: null, error: null })
  })
  it('refuses an approval from another school', async () => {
    const id = await ask()
    expect((await server.rpc('decide_approval', { p_school: rival, p_actor: null, p_id: id, p_decision: 'approved' })).error?.message).toContain('not found')
  })
  it('records a message as opened once', async () => {
    const id = await ask()
    await decide(id)
    await must(server.rpc('open_message', { p_school: school, p_actor: null, p_approval: id }))
    const [first] = await messages(id)
    await must(server.rpc('open_message', { p_school: school, p_actor: null, p_approval: id }))
    expect((await messages(id))[0].opened_at).toBe(first.opened_at)
    expect(first.opened_at).not.toBeNull()
  })
})
