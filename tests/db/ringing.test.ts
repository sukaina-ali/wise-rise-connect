import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_SCHOOL_ID } from '@/lib/demo/accounts'
import { must, server } from './helpers'

const school = crypto.randomUUID(), tag = crypto.randomUUID().slice(0, 6)
type Family = { student: string; guardian: string }
const families: Family[] = []
let made = 0

/** Each test gets its own family, so the "2 calls in 7 days" rule of one never touches another. */
async function family(): Promise<Family> {
  const n = ++made
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [{ line: 2, family_code: `R-${tag}-${n}`, guardian_name: `Mr. Test ${n}`, phone: `+9239970000${String(n).padStart(2, '0')}`, language: 'en',
    student_name: `Ring ${n}`, class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] }))
  const [row] = await must(server.from('students').select('id,families(guardians(id))').eq('school_id', school).eq('name', `Ring ${n}`)) as unknown as { id: string; families: { guardians: { id: string }[] } }[]
  const f = { student: row.id, guardian: row.families.guardians[0].id }
  families.push(f)
  return f
}
async function approved(f: Family) {
  const id = await must(server.rpc('save_script', { p_school: school, p_actor: null, p_call: null, p_guardian: f.guardian, p_student: f.student, p_reason: 'fee', p_script: 'Words', p_json: null, p_ok: true, p_reasons: [] })) as string
  await must(server.rpc('approve_call', { p_school: school, p_actor: null, p_call: id, p_script: 'Words' }))
  return id
}
const start = (id: string) => must(server.rpc('start_call', { p_call: id, p_audio: 'x.wav' }))
const reply = (name: 'answer_call' | 'decline_call' | 'end_call', f: Family, id: string) => must(server.rpc(name, { p_guardian: f.guardian, p_call: id }))
const press = (f: Family, id: string, p_key: string) => must(server.rpc('press_key', { p_guardian: f.guardian, p_call: id, p_key }))
const call = async (id: string) => (await must(server.from('calls').select('*').eq('id', id)))[0]
const setRing = (id: string, secondsAgo: number) => must(server.from('calls').update({ ringing_at: new Date(Date.now() - secondsAgo * 1000).toISOString() }).eq('id', id).select('id'))
async function ringing(f: Family) { const id = await approved(f); expect(await start(id)).toBe('ringing'); return id }

beforeAll(async () => { await must(server.from('schools').insert({ id: school, name: `Test ${tag}` })) })
afterAll(async () => { await must(server.rpc('delete_test_school', { p_school: school })) })

describe('starting a call', () => {
  it('refuses a call nobody approved', async () => {
    const f = await family()
    const id = await must(server.rpc('save_script', { p_school: school, p_actor: null, p_call: null, p_guardian: f.guardian, p_student: f.student, p_reason: 'fee', p_script: 'Words', p_json: null, p_ok: true, p_reasons: [] })) as string
    expect(await start(id)).toBe('not_approved')
    expect((await call(id)).ringing_at).toBeNull()
  })
  it('starts once, even when asked twice at the same moment', async () => {
    const id = await approved(await family())
    expect((await Promise.all([start(id), start(id)])).sort()).toEqual(['not_approved', 'ringing'])
  })
  it('refuses a guardian who opted out after the approval', async () => {
    const f = await family(), id = await approved(f)
    await must(server.from('guardians').update({ opted_out: true }).eq('id', f.guardian).select('id'))
    expect(await start(id)).toBe('opted_out')
  })
  it('allows 2 calls in 7 days and refuses the third', async () => {
    const f = await family()
    const first = await ringing(f); await setRing(first, 3 * 86_400)
    const second = await ringing(f); await setRing(second, 2 * 86_400)
    const third = await approved(f)
    expect(await start(third)).toBe('limit')
    await setRing(first, 7 * 86_400 + 60)
    expect(await start(third)).toBe('ringing')
  })
  it('does not ring a parent who is already on a call', async () => {
    const f = await family()
    await ringing(f)
    expect(await start(await approved(f))).toBe('busy')
  })
})

describe('answering', () => {
  it('counts one answer, and only from the parent the call is for', async () => {
    const f = await family(), stranger = await family(), id = await ringing(f)
    expect(await reply('answer_call', stranger, id)).toBe(false)
    expect(await reply('decline_call', stranger, id)).toBe(false)
    expect((await Promise.all([reply('answer_call', f, id), reply('answer_call', f, id), reply('decline_call', f, id)])).filter(Boolean)).toHaveLength(1)
  })
  it('refuses an answer after 30 seconds', async () => {
    const f = await family(), id = await ringing(f)
    await setRing(id, 31)
    expect(await reply('answer_call', f, id)).toBe(false)
    expect(await reply('decline_call', f, id)).toBe(false)
  })
  it('records a key once, and only during an answered call', async () => {
    const f = await family(), stranger = await family(), id = await ringing(f)
    expect(await press(f, id, '1')).toBe(false)
    await reply('answer_call', f, id)
    expect(await press(stranger, id, '9')).toBe(false)
    expect((await Promise.all([press(f, id, '1'), press(f, id, '1'), press(f, id, '2')])).filter(Boolean)).toHaveLength(1)
    expect(['1', '2']).toContain((await call(id)).keypress)
    expect((await server.rpc('press_key', { p_guardian: f.guardian, p_call: id, p_key: '5' })).error).not.toBeNull()
    expect(await reply('end_call', f, id)).toBe(true)
    expect(await reply('end_call', f, id)).toBe(false)
    expect((await call(id)).status).toBe('completed')
  })
  it('pressing 9 opts the guardian out and is recorded in the audit log', async () => {
    const f = await family(), id = await ringing(f)
    await reply('answer_call', f, id)
    expect(await press(f, id, '9')).toBe(true)
    expect((await must(server.from('guardians').select('opted_out').eq('id', f.guardian)))[0].opted_out).toBe(true)
    const texts = (await must(server.from('audit_log').select('text').eq('school_id', school))).map((a) => a.text as string)
    expect(texts.some((t) => /opted out/i.test(t))).toBe(true)
  })
  it('marks a call failed with its reason, once', async () => {
    const id = await ringing(await family())
    await must(server.rpc('fail_call', { p_call: id, p_error: 'The audio is missing.' }))
    await must(server.rpc('fail_call', { p_call: id, p_error: 'Something else.' }))
    expect(await call(id)).toMatchObject({ status: 'failed', error: 'The audio is missing.' })
  })
})

describe('private channels and audio', () => {
  const clients: SupabaseClient[] = []
  const signIn = async (email: string) => {
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
    if (error) throw error
    await client.realtime.setAuth()
    clients.push(client)
    return client
  }
  const join = (client: SupabaseClient, topic: string) => new Promise<string>((resolve) => {
    client.channel(topic, { config: { private: true } }).subscribe((status) => { if (status !== 'CLOSED') resolve(status) })
    setTimeout(() => resolve('TIMED_OUT'), 8000)
  })
  afterAll(async () => { for (const c of clients) await c.removeAllChannels() })

  it('lets each person join only their own channels', async () => {
    const [admin, teacher, parent] = await Promise.all([signIn(DEMO_ACCOUNTS.admin.email), signIn(DEMO_ACCOUNTS.teacher.email), signIn(DEMO_ACCOUNTS.parent.email)])
    const [me] = await must(parent.from('guardians').select('id').not('profile_id', 'is', null))
    const mine = `guardian:${me.id}`, office = `school:${DEMO_SCHOOL_ID}`, theirs = `guardian:${(await family()).guardian}`
    expect(await Promise.all([join(parent, mine), join(admin, mine), join(admin, office)])).toEqual(['SUBSCRIBED', 'SUBSCRIBED', 'SUBSCRIBED'])
    const refused = await Promise.all([join(parent, theirs), join(parent, office), join(teacher, mine), join(teacher, office), join(admin, theirs), join(admin, `school:${school}`), join(parent, 'guardian:nonsense')])
    expect(refused).toEqual(refused.map(() => 'CHANNEL_ERROR'))
  })
  it('keeps the recordings private', async () => {
    const parent = await signIn(DEMO_ACCOUNTS.parent.email), name = `test-${tag}.wav`
    const { error } = await server.storage.from('call-audio').upload(name, new Uint8Array([1, 2, 3]), { contentType: 'audio/wav' })
    expect(error).toBeNull()
    expect((await parent.storage.from('call-audio').download(name)).error).not.toBeNull()
    expect((await fetch(server.storage.from('call-audio').getPublicUrl(name).data.publicUrl)).ok).toBe(false)
    const { data } = await server.storage.from('call-audio').createSignedUrl(name, 60)
    expect((await fetch(data!.signedUrl)).ok).toBe(true)
    await server.storage.from('call-audio').remove([name])
  })
})
