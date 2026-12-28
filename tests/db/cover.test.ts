import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayInKarachi } from '@/lib/dates'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo/accounts'
import { weekdayOf } from '@/lib/teaching/day'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), today = dayInKarachi(new Date()), weekday = weekdayOf(today)
const ids: Record<string, string> = {}
const slot = (who: string, period: number, cls: string | null) => ({ school_id: school, teacher_id: ids[who], weekday, period, class: cls && cls[0], section: cls && cls[1], subject: cls && 'English' })
const absent = (who: string, p_period: number | null) => must(server.rpc('record_absence', { p_school: school, p_actor: null, p_teacher: ids[who], p_day: today, p_period })) as Promise<string>
const propose = (who: string, p_period: number, p_substitute: string) => server.rpc('propose_cover', { p_school: school, p_actor: null, p_teacher: ids[who], p_day: today, p_period, p_substitute: ids[p_substitute], p_time: '9:30', p_why: 'Free.' })
const decide = (p_id: string, p_decision: string) => server.rpc('decide_approval', { p_school: school, p_actor: null, p_id, p_decision })
const waiting = async () => must(server.from('approvals').select('id,record_label,draft,status').eq('school_id', school).eq('status', 'pending'))

beforeAll(async () => {
  await must(server.from('schools').insert({ id: school, name: `Test ${tag}` }))
  const rows = await must(server.from('teachers').insert(['ann', 'ben', 'cat', 'dan', 'eve'].map((name) => ({ school_id: school, name, subject: 'English' }))).select('id,name'))
  for (const r of rows) ids[r.name] = r.id
  // ann and ben teach in every period. cat and dan are recorded as free. eve has no record.
  await must(server.from('timetable_slots').insert([1, 2, 3, 4, 5, 6].flatMap((p) => [slot('ann', p, '5A'), slot('ben', p, '5B'), slot('cat', p, null), slot('dan', p, null)])))
})
afterAll(async () => { await must(server.rpc('delete_test_school', { p_school: school })) })

describe('recording an absence', () => {
  it('saves it once, and refuses another school’s teacher', async () => {
    const [a, b] = await Promise.all([absent('ann', 1), absent('ann', 1)])
    expect(a).toBe(b)
    expect(await must(server.from('audit_log').select('text').eq('school_id', school).like('text', 'Absence recorded: ann%'))).toHaveLength(1)
    expect((await server.rpc('record_absence', { p_school: crypto.randomUUID(), p_actor: null, p_teacher: ids.ann, p_day: today, p_period: 2 })).error).not.toBeNull()
  })
})
describe('proposing and approving cover', () => {
  it('goes to Approvals, and nobody is assigned before that', async () => {
    await absent('ann', 1)
    expect((await propose('ann', 1, 'cat')).data).toBe('sent')
    expect((await propose('ann', 1, 'dan')).data).toBe('waiting')
    const [item] = await waiting()
    expect(item).toMatchObject({ record_label: 'cat covers 5-A English, period 1', draft: 'ann is absent today. Proposed cover for Class 5-A English in period 1 (9:30): cat.' })
    expect(await must(server.from('cover_proposals').select('status').eq('school_id', school))).toEqual([{ status: 'proposed' }])
    expect((await decide(item.id, 'approved')).data).toMatchObject({ changed: true })
    expect(await must(server.from('cover_proposals').select('status').eq('school_id', school))).toEqual([{ status: 'approved' }])
    expect((await propose('ann', 1, 'dan')).error?.message).toContain('already covered')
  })
  it('refuses anyone who is teaching, absent, unrecorded or already covering, with the reason', async () => {
    await absent('ann', 2); await absent('dan', 2)
    for (const [who, why] of [['ben', 'Already teaching'], ['dan', 'Absent'], ['eve', 'No availability record']]) expect((await propose('ann', 2, who)).error?.message).toContain(why)
    expect((await propose('cat', 2, 'ben')).error?.message).toContain('not recorded as absent')
  })
  it('checks again at approval that the teacher is still free', async () => {
    await absent('ann', 3)
    await propose('ann', 3, 'cat')
    const [item] = await waiting()
    await absent('cat', 3)
    expect((await decide(item.id, 'approved')).error?.message).toContain('Absent in period 3')
    expect((await waiting()).map((w) => w.id)).toEqual([item.id])
    expect((await decide(item.id, 'rejected')).error).toBeNull()
    expect((await propose('ann', 3, 'dan')).data).toBe('sent')
    await decide((await waiting())[0].id, 'rejected')
  })
  it('never gives one teacher two classes, even when both are approved at the same moment', async () => {
    await Promise.all([absent('ann', 4), absent('ben', 4)])
    await Promise.all([propose('ann', 4, 'cat'), propose('ben', 4, 'cat')])
    const both = await waiting()
    expect(both).toHaveLength(2)
    const results = await Promise.all(both.map((b) => decide(b.id, 'approved')))
    expect(results.filter((r) => !r.error)).toHaveLength(1)
    expect(results.find((r) => r.error)!.error!.message).toContain('Already covering')
  })
})
describe('who can see it', () => {
  it('is hidden from parents, and nobody writes it from a browser', async () => {
    const parent = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    expect((await parent.auth.signInWithPassword({ email: DEMO_ACCOUNTS.parent.email, password: DEMO_PASSWORD })).error).toBeNull()
    for (const table of ['teacher_absences', 'cover_proposals']) expect((await parent.from(table).select('*')).data ?? []).toEqual([])
    expect((await parent.rpc('record_absence', { p_school: school, p_actor: null, p_teacher: ids.ann, p_day: today, p_period: 5 })).error?.code).toBe('42501')
  })
})
