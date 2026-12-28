import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID()
const users: string[] = []
let made = 0

async function family(phone = `+9239960000${String(++made).padStart(2, '0')}`) {
  const code = `J-${tag}-${made}`
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [{ line: 2, family_code: code, guardian_name: `Mrs. Join ${made}`, phone, language: 'en',
    student_name: `Join ${made}`, class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] }))
  const [row] = await must(server.from('families').select('id,guardians(id)').eq('family_code', code)) as unknown as { id: string; guardians: { id: string }[] }[]
  return { id: row.id, guardian: row.guardians[0].id, code, phone }
}
async function login() {
  const { data, error } = await server.auth.admin.createUser({ email: `join-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true })
  if (error) throw error
  users.push(data.user.id)
  return data.user.id
}
const check = (code: string, phone: string, key = tag) => must(server.rpc('check_join', { p_code: code, p_phone: phone, p_key: key }))
const join = (p_user: string, p_code: string, p_phone: string) => must(server.rpc('join_family', { p_user, p_code, p_phone }))
const linked = async (guardian: string) => (await must(server.from('guardians').select('profile_id').eq('id', guardian)))[0].profile_id

beforeAll(async () => { await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }])) })
afterAll(async () => {
  await Promise.all(users.map((id) => server.auth.admin.deleteUser(id)))
  await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school }))))
})

describe('family codes', () => {
  it('a new code replaces the old one at once, and another school cannot do it', async () => {
    const f = await family()
    expect((await server.rpc('new_family_code', { p_school: rival, p_actor: null, p_family: f.id })).error).not.toBeNull()
    const code = await must(server.rpc('new_family_code', { p_school: school, p_actor: null, p_family: f.id })) as string
    expect(code).toMatch(/^WR-F-[A-Z2-9]{6}$/)
    expect(await check(f.code, f.phone)).toBe(false)
    expect(await check(code, f.phone)).toBe(true)
    const audit = (await must(server.from('audit_log').select('text').eq('school_id', school))).map((r) => r.text as string)
    expect(audit.some((t) => t.startsWith('New family code issued'))).toBe(true)
    expect(audit.join()).not.toContain(code)
  })
})

describe('joining', () => {
  it('needs the code and the phone number of the same family', async () => {
    const [a, b] = [await family(), await family()]
    expect(await check(a.code, b.phone)).toBe(false)
    expect(await check(` ${a.code.toLowerCase()} `, a.phone)).toBe(true)
  })
  it('links the login to that guardian, as a parent, once', async () => {
    const f = await family(), [first, second] = [await login(), await login()]
    expect((await Promise.all([join(first, f.code, f.phone), join(second, f.code, f.phone)])).sort()).toEqual([false, true])
    const winner = await linked(f.guardian)
    expect([first, second]).toContain(winner)
    const profiles = await must(server.from('profiles').select('id,role,school_id').in('id', [first, second]))
    expect(profiles).toEqual([{ id: winner, role: 'parent', school_id: school }])
    expect(await check(f.code, f.phone)).toBe(false)
  })
  it('never changes the role of an existing login, or links it to a second family', async () => {
    const [a, b] = [await family(), await family()], [staff, parent] = [await login(), await login()]
    await must(server.from('profiles').insert({ id: staff, school_id: school, role: 'teacher', full_name: 'Test teacher' }))
    expect(await join(staff, a.code, a.phone)).toBe(false)
    expect(await join(parent, a.code, a.phone)).toBe(true)
    expect(await join(parent, b.code, b.phone)).toBe(false)
    expect(await linked(b.guardian)).toBeNull()
  })
  it('lets the same login join again after its link was removed', async () => {
    const f = await family(), user = await login()
    await join(user, f.code, f.phone)
    await must(server.from('guardians').update({ profile_id: null }).eq('id', f.guardian).select('id'))
    expect(await join(user, f.code, f.phone)).toBe(true)
  })
  it('stops guessing after 10 wrong tries, even with the right code', async () => {
    const f = await family(), key = crypto.randomUUID()
    for (let i = 0; i < 10; i++) expect(await check(`WRONG-${i}`, f.phone, key)).toBe(false)
    expect((await server.rpc('check_join', { p_code: f.code, p_phone: f.phone, p_key: key })).error?.message).toContain('Too many tries')
    expect(await check(f.code, f.phone, crypto.randomUUID())).toBe(true)
  })
})
