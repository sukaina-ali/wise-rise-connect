import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), term = 'Mid-term 2026'
const logins = { teacher: '', parent: '' }, people = {} as Record<keyof typeof logins, SupabaseClient>, accounts: string[] = []
let hina = '', other = ''
const kids: Record<string, { id: string; guardian: string }> = {}

/** Each test uses its own class. The children are called after it: A0, A1, B0 … */
beforeAll(async () => {
  await must(server.from('schools').insert({ id: school, name: `Test ${tag}` }))
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: ['A', 'B', 'C', 'D', 'E'].flatMap((section, s) => [0, 1].map((i) => ({ line: s * 2 + i, family_code: `R-${tag}-${section}${i}`, guardian_name: `Mr. ${section}${i}`,
    phone: `+92399700${s}${i}00`.padEnd(13, '0'), language: 'en', student_name: `${section}${i} Test`, class: '5', section, month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }))) }))
  const students = await must(server.from('students').select('id,name,families(guardians(id))').eq('school_id', school)) as unknown as { id: string; name: string; families: { guardians: { id: string }[] } }[]
  for (const s of students) kids[s.name.slice(0, 2)] = { id: s.id, guardian: s.families.guardians[0].id }
  for (const role of ['teacher', 'parent'] as const) {
    const login = { email: `${role}-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() }
    const { data } = await server.auth.admin.createUser({ ...login, email_confirm: true })
    logins[role] = data.user!.id; accounts.push(data.user!.id)
    await must(server.from('profiles').insert({ id: data.user!.id, school_id: school, role, full_name: `Test ${role}` }))
    people[role] = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    await people[role].auth.signInWithPassword(login)
  }
  await must(server.from('guardians').update({ profile_id: logins.parent }).eq('id', kids.A0.guardian).select('id'))
  const teachers = await must(server.from('teachers').insert([{ school_id: school, name: 'Mrs. Test', subject: 'English', class: '5', section: 'A', profile_id: logins.teacher }, { school_id: school, name: 'Mr. Other', subject: 'Maths', class: null, section: null, profile_id: null }]).select('id,name'))
  hina = teachers.find((t) => t.name === 'Mrs. Test')!.id; other = teachers.find((t) => t.name === 'Mr. Other')!.id
  await must(server.from('timetable_slots').insert(['A', 'B', 'C', 'D', 'E'].map((section, i) => ({ school_id: school, teacher_id: hina, weekday: 1, period: i + 1, class: '5', section, subject: 'English' }))))
})
afterAll(async () => {
  await must(server.rpc('delete_test_school', { p_school: school }))
  await Promise.all(accounts.map((id) => server.auth.admin.deleteUser(id)))
})

const where = (p_section: string, p_teacher = hina, p_subject = 'English') => ({ p_school: school, p_teacher, p_class: '5', p_section, p_subject, p_term: term })
const marks = (section: string, rows: Record<string, number>, teacher?: string, subject?: string) => server.rpc('save_marks', { ...where(section, teacher, subject), p_actor: null, p_rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [kids[k].id, v])) })
const words = (section: string, rows: Record<string, string>) => server.rpc('save_comments', { ...where(section), p_rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [kids[k].id, v])) })
const send = (section: string) => server.rpc('send_comments', { ...where(section), p_actor: null })
const decide = (p_id: string, p_decision: string) => server.rpc('decide_approval', { p_school: school, p_actor: null, p_id, p_decision })
const waiting = (label: string) => must(server.from('approvals').select('id,draft,record_label').eq('school_id', school).eq('status', 'pending').like('record_label', `%${label}%`))

describe('marks', () => {
  it('are saved only for a class and subject this teacher takes, and only for its own children', async () => {
    expect((await marks('B', { B0: 71, B1: 84 })).data).toBe(2)
    expect((await marks('B', { B0: 71, B1: 90 })).data).toBe(1)
    expect((await marks('B', { B0: 50 }, other)).error).not.toBeNull()
    expect((await marks('B', { B0: 50 }, hina, 'Maths')).error).not.toBeNull()
    expect((await marks('B', { C0: 50 })).error).not.toBeNull()
    expect((await marks('B', { B0: 101 })).error).not.toBeNull()
    expect(await must(server.from('marks').select('score').eq('student_id', kids.B0.id))).toEqual([{ score: 71 }])
  })
})
describe('report card comments', () => {
  it('reach the parent only after approval, and are locked while they wait', async () => {
    await must(marks('A', { A0: 71, A1: 84 }))
    expect((await send('A')).error?.message).toContain('comment')
    await must(words('A', { A0: 'Reads well.', A1: 'Writes well.' }))
    const read = async () => (await must(people.parent.from('comments').select('body'))).map((c) => c.body)
    expect(await read()).toEqual([])
    await must(send('A'))
    expect(await read()).toEqual([])
    for (const locked of [await words('A', { A0: 'Changed' }), await marks('A', { A0: 72 }), await send('A')]) expect(locked.error?.message).toContain('waiting')
    const [item] = await waiting('5-A')
    expect(item.draft).toBe('A0 Test: Reads well.\nA1 Test: Writes well.')
    await must(decide(item.id, 'approved'))
    expect(await read()).toEqual(['Reads well.'])
    expect((await words('A', { A0: 'Changed' })).error?.message).toContain('published')
    await must(server.rpc('take_back_comments', { ...where('A'), p_actor: null }))
    expect(await read()).toEqual([])
    expect((await must(people.parent.from('marks').select('score'))).map((m) => m.score)).toEqual([71])
  })
  it('go back to the teacher when rejected, and a changed mark removes its old comment', async () => {
    await must(marks('C', { C0: 60, C1: 65 }))
    await must(words('C', { C0: 'Scored 60.', C1: 'Scored 65.' }))
    await must(send('C'))
    await must(decide((await waiting('5-C'))[0].id, 'rejected'))
    await must(marks('C', { C0: 61, C1: 65 }))
    expect(await must(server.from('comments').select('body').in('student_id', [kids.C0.id, kids.C1.id]))).toEqual([{ body: 'Scored 65.' }])
  })
})
describe('meetings', () => {
  const tomorrow = Date.now() + 86_400_000 // read once, so the same hour is always exactly the same moment
  const at = (hours: number) => new Date(tomorrow + hours * 3_600_000).toISOString()
  const ask = (kid: string, p_starts: string, p_teacher: string | null = hina, p_mode = 'in_person') => server.rpc('request_meeting', { p_guardian: kids[kid].guardian, p_student: kids[kid].id, p_teacher, p_mode, p_starts, p_reason: 'Reading' })
  const settle = (p_id: string, p_decision: string, p_teacher: string | null = hina, p_link: string | null = null) => server.rpc('decide_meeting', { p_school: school, p_actor: null, p_teacher, p_id, p_decision, p_link })
  it('one slot can’t be booked twice, even at the same moment, until it is declined', async () => {
    const both = await Promise.all([ask('D0', at(1)), ask('D1', at(1))])
    expect(both.filter((r) => r.error?.code === '23505')).toHaveLength(1)
    const id = both.find((r) => r.data)!.data as string
    expect((await ask('D0', at(1), other)).error).not.toBeNull() // Mr. Other doesn't teach this child
    expect((await ask('D0', at(1), null)).error).toBeNull() // the office has its own slots
    expect((await settle(id, 'declined')).data).toBe(true)
    expect((await ask('D1', at(1))).error).toBeNull()
  })
  it('an online meeting needs a link, and only its own teacher or the office decides', async () => {
    const id = (await ask('A0', at(2), hina, 'online')).data as string
    expect((await settle(id, 'approved', other)).error).not.toBeNull()
    expect((await settle(id, 'approved')).error?.message).toContain('link')
    expect((await settle(id, 'approved', null, 'https://meet.google.com/abc')).data).toBe(true)
    expect((await settle(id, 'declined')).data).toBe(false)
    expect(await must(people.parent.from('meetings').select('status,link'))).toEqual([{ status: 'approved', link: 'https://meet.google.com/abc' }])
    expect((await must(people.teacher.from('meetings').select('id'))).length).toBeGreaterThan(0)
  })
  it('refuses another family’s child and a time that has passed', async () => {
    expect((await server.rpc('request_meeting', { p_guardian: kids.A0.guardian, p_student: kids.A1.id, p_teacher: hina, p_mode: 'in_person', p_starts: at(3), p_reason: 'x' })).error).not.toBeNull()
    expect((await ask('A0', new Date(Date.now() - 3_600_000).toISOString())).error).not.toBeNull()
  })
})
describe('notices', () => {
  const draft = (p_class: string | null, p_section: string | null, p_title: string) => must(server.rpc('save_notice_draft', { p_school: school, p_actor: null, p_title, p_body: 'Words', p_source: 'Term calendar', p_class, p_section })) as Promise<string>
  it('show to the right parents, and only after approval', async () => {
    for (const [cls, section, title] of [[null, null, 'All'], ['5', 'A', 'Mine'], ['5', 'B', 'Not mine'], [null, null, 'Rejected']] as const) {
      const id = await draft(cls, section, title)
      await must(server.rpc('send_notice', { p_school: school, p_actor: null, p_notice: id }))
      expect((await must(people.parent.from('notices').select('title'))).map((n) => n.title)).not.toContain(title)
      await must(decide((await waiting(title))[0].id, title === 'Rejected' ? 'rejected' : 'approved'))
    }
    await draft(null, null, 'Never sent')
    expect((await must(people.parent.from('notices').select('title'))).map((n) => n.title).sort()).toEqual(['All', 'Mine'])
  })
})
describe('browsers', () => {
  it('can’t write any of it', async () => {
    for (const person of Object.values(people)) {
      for (const [table, column] of [['marks', 'term'], ['comments', 'body'], ['comment_sets', 'term'], ['meetings', 'reason'], ['notices', 'title'], ['result_summaries', 'body']]) expect((await person.from(table).delete().neq(column, '-')).error?.code, table).toBe('42501')
      expect((await person.rpc('save_marks', { ...where('A'), p_actor: null, p_rows: { [kids.A0.id]: 100 } })).error?.code).toBe('42501')
    }
  })
})
