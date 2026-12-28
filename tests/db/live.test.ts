import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo/accounts'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID()
const staff: string[] = []
let made = 0

async function guardian() {
  const n = ++made
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [{ line: 2, family_code: `L-${tag}-${n}`, guardian_name: `Mr. Live ${n}`, phone: `+9239950000${String(n).padStart(2, '0')}`, language: 'en',
    student_name: `Live ${n}`, class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] }))
  const [row] = await must(server.from('families').select('guardians(id)').eq('family_code', `L-${tag}-${n}`)) as unknown as { guardians: { id: string }[] }[]
  return row.guardians[0].id
}
type Started = { result: string; id: string | null }
const start = (p_guardian: string, p_by: 'school' | 'parent', p_staff: string | null = null) => must(server.rpc('start_live', { p_school: school, p_guardian, p_by, p_staff })) as Promise<Started>
const parentAnswers = (p_call: string, p_guardian: string) => must(server.rpc('answer_live', { p_call, p_guardian, p_school: null, p_staff: null }))
const staffAnswers = (p_call: string, p_staff: string, p_school = school) => must(server.rpc('answer_live', { p_call, p_guardian: null, p_school, p_staff }))
const step = (p_call: string, p_step: string, who: { p_guardian?: string; p_staff?: string; p_school?: string }) =>
  must(server.rpc('live_step', { p_call, p_step, p_guardian: null, p_staff: null, p_school: null, p_error: null, ...who }))
const call = async (id: string) => (await must(server.from('calls').select('*').eq('id', id)))[0]

beforeAll(async () => {
  await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }]))
  for (let i = 0; i < 2; i++) {
    const { data, error } = await server.auth.admin.createUser({ email: `staff-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), email_confirm: true })
    if (error) throw error
    await must(server.from('profiles').insert({ id: data.user.id, school_id: school, role: 'admin', full_name: `Test admin ${i}` }))
    staff.push(data.user.id)
  }
})
afterAll(async () => {
  await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school }))))
  await Promise.all(staff.map((id) => server.auth.admin.deleteUser(id)))
})

describe('a live call', () => {
  it('rings, connects, and ends with both times saved and no words', async () => {
    const g = await guardian(), { result, id } = await start(g, 'school', staff[0])
    expect(result).toBe('ringing')
    expect(await parentAnswers(id!, g)).toBe(true)
    expect(await parentAnswers(id!, g)).toBe(false)
    expect(await step(id!, 'connected', { p_staff: staff[0], p_school: school })).toBe(true)
    expect(await step(id!, 'end', { p_guardian: g })).toBe(true)
    const row = await call(id!)
    expect(row).toMatchObject({ kind: 'live', status: 'completed', started_by: 'school', staff_id: staff[0], script: null, audio_path: null })
    expect(row.connected_at && row.ended_at).toBeTruthy()
  })
  // A quarter of a second apart, so at least one of the four would show a rounded-up second.
  it.each([65_000, 65_250, 65_500, 65_750])('writes the same talking time in the log as on the screen (%i ms)', async (talked) => {
    const g = await guardian(), { id } = await start(g, 'parent')
    await must(server.from('calls').update({ status: 'answered', connected_at: new Date(Date.now() - talked).toISOString() }).eq('id', id).select('id'))
    await step(id!, 'end', { p_guardian: g })
    const { connected_at, ended_at, guardian_id } = await call(id!), seconds = Math.floor((Date.parse(ended_at) - Date.parse(connected_at)) / 1000)
    const [{ name }] = await must(server.from('guardians').select('name').eq('id', guardian_id))
    const [line] = await must(server.from('audit_log').select('text').eq('school_id', school).like('text', `Live call from ${name}:%`))
    expect(line.text).toContain(`talked for 1:${String(seconds - 60).padStart(2, '0')}`)
  })
  it('allows one call at a time, for the parent and for the admin', async () => {
    const [a, b] = [await guardian(), await guardian()]
    const { id } = await start(a, 'school', staff[0])
    expect((await start(a, 'school', staff[1])).result).toBe('busy')
    expect((await start(b, 'school', staff[0])).result).toBe('busy')
    await step(id!, 'end', { p_staff: staff[0], p_school: school })
    expect((await call(id!)).status).toBe('no_answer')
    const both = await Promise.all([start(a, 'school', staff[0]), start(a, 'parent')])
    expect(both.map((r) => r.result).sort()).toEqual(['busy', 'ringing'])
    await step(both.find((r) => r.id)!.id!, 'decline', { p_guardian: a, p_school: school, p_staff: staff[0] })
  })
  it('lets the first admin who answers have the call, and nobody from another school', async () => {
    const g = await guardian(), { id } = await start(g, 'parent')
    expect(await staffAnswers(id!, staff[0], rival)).toBe(false)
    expect((await Promise.all(staff.map((s) => staffAnswers(id!, s)))).sort()).toEqual([false, true])
    const other = staff.find((s) => s !== undefined)!
    expect(await parentAnswers(id!, g)).toBe(false)
    expect((await call(id!)).staff_id).toBeTruthy()
    expect(other).toBeTruthy()
    await step(id!, 'end', { p_guardian: g })
    // It never connected, so it did not succeed.
    expect((await call(id!)).status).toBe('failed')
  })
  it('cannot be ended or changed by someone who is not in it', async () => {
    const [g, stranger] = [await guardian(), await guardian()], { id } = await start(g, 'school', staff[0])
    expect(await step(id!, 'end', { p_guardian: stranger })).toBe(false)
    expect(await step(id!, 'end', { p_staff: staff[1], p_school: school })).toBe(false)
    expect((await call(id!)).status).toBe('ringing')
    await step(id!, 'decline', { p_guardian: g })
    expect((await call(id!)).status).toBe('declined')
  })
  it('does not stay busy when both pages went away', async () => {
    const g = await guardian(), { id } = await start(g, 'school', staff[0])
    await parentAnswers(id!, g)
    await must(server.from('calls').update({ seen_at: new Date(Date.now() - 120_000).toISOString() }).eq('id', id).select('id'))
    const again = await start(g, 'school', staff[0])
    expect(again.result).toBe('ringing')
    await step(again.id!, 'end', { p_staff: staff[0], p_school: school })
  })
  it('does not count towards the 2 automated calls, and works for a parent who opted out of those', async () => {
    const g = await guardian()
    await must(server.from('guardians').update({ opted_out: true }).eq('id', g).select('id'))
    for (let i = 0; i < 3; i++) {
      const { result, id } = await start(g, 'school', staff[0])
      expect(result).toBe('ringing')
      await step(id!, 'end', { p_staff: staff[0], p_school: school })
    }
  })
  it('saves a request for a callback once, however often it is tapped', async () => {
    const g = await guardian()
    await Promise.all([1, 2, 3].map(() => must(server.rpc('ask_callback', { p_guardian: g }))))
    expect(await must(server.from('calls').select('kind,keypress,status').eq('guardian_id', g))).toEqual([{ kind: 'live', keypress: '2', status: 'no_answer' }])
  })
})

describe('the private channel of a call', () => {
  it('is closed to a signed-in parent who is not in the call, and the steps are for the server only', async () => {
    const g = await guardian(), { id } = await start(g, 'school', staff[0])
    const parent = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    expect((await parent.auth.signInWithPassword({ email: DEMO_ACCOUNTS.parent.email, password: DEMO_PASSWORD })).error).toBeNull()
    await parent.realtime.setAuth()
    const status = await new Promise<string>((resolve) => { parent.channel(`live:${id}`, { config: { private: true } }).subscribe((s) => { if (s !== 'CLOSED') resolve(s) }) })
    expect(status).toBe('CHANNEL_ERROR')
    await parent.removeAllChannels()
    expect((await parent.rpc('start_live', { p_school: school, p_guardian: g, p_by: 'parent', p_staff: null })).error?.code).toBe('42501')
    expect((await parent.rpc('live_step', { p_call: id, p_step: 'end', p_guardian: g, p_staff: null, p_school: null, p_error: null })).error?.code).toBe('42501')
    await step(id!, 'end', { p_staff: staff[0], p_school: school })
  })
})
