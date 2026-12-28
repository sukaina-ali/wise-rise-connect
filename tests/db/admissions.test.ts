import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayInKarachi } from '@/lib/dates'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo/accounts'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID(), today = dayInKarachi(new Date())
beforeAll(async () => { await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }])) })
afterAll(async () => { await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school })))) })
const add = (p_child: string) => must(server.rpc('add_enquiry', { p_school: school, p_actor: null, p_guardian: 'Mrs. Test', p_phone: '+923996000001', p_child, p_class: '3', p_note: '' })) as Promise<string>
const status = async (id: string) => (await must(server.from('enquiries').select('status').eq('id', id)))[0].status
const send = (p_enquiry: string, p_school = school) => server.rpc('send_follow_up', { p_school, p_actor: null, p_enquiry })
const save = (p_enquiry: string, p_school = school) => server.rpc('save_follow_up', { p_school, p_enquiry, p_draft: 'Checked words', p_source: 'Admissions process' })

describe('enquiries', () => {
  it('starts as new and is written in the audit log without the phone number', async () => {
    expect(await status(await add('Ayan'))).toBe('new')
    const [line] = await must(server.from('audit_log').select('text').eq('school_id', school).like('text', 'Enquiry recorded%'))
    expect(line.text).toBe('Enquiry recorded: Mrs. Test · Ayan, Class 3')
  })
  it('sends only words that were checked, once, and approving makes it Contacted', async () => {
    const id = await add('Fatima')
    expect((await send(id)).error).not.toBeNull()
    await must(save(id))
    expect((await Promise.all([send(id), send(id)])).map((r) => r.data).sort()).toEqual([false, true])
    const [item] = await must(server.from('approvals').select('id,draft,department,record_label').eq('subject_id', id))
    expect(item).toMatchObject({ draft: 'Checked words', department: 'Admissions', record_label: 'Mrs. Test · Fatima, Class 3' })
    expect(await status(id)).toBe('new')
    await must(server.rpc('decide_approval', { p_school: school, p_actor: null, p_id: item.id, p_decision: 'approved' }))
    expect(await status(id)).toBe('contacted')
    await must(server.rpc('open_message', { p_school: school, p_actor: null, p_approval: item.id }))
    const [{ payload }] = await must(server.from('approvals').select('payload').eq('id', item.id))
    expect(payload.opened_at).toBeTruthy()
  })
  it('keeps the status when a draft is rejected', async () => {
    const id = await add('Hadi')
    await must(save(id)); await must(send(id))
    const [item] = await must(server.from('approvals').select('id').eq('subject_id', id))
    await must(server.rpc('decide_approval', { p_school: school, p_actor: null, p_id: item.id, p_decision: 'rejected' }))
    expect(await status(id)).toBe('new')
  })
  it('has one open task at a time, and a new status finishes it', async () => {
    const id = await add('Zara')
    const task = () => must(server.rpc('add_follow_up_task', { p_school: school, p_actor: null, p_enquiry: id, p_due: today }))
    await Promise.all([task(), task()])
    expect(await must(server.from('tasks').select('done_at').eq('enquiry_id', id))).toEqual([{ done_at: null }])
    await must(server.rpc('set_enquiry_status', { p_school: school, p_actor: null, p_enquiry: id, p_status: 'visit' }))
    expect(await status(id)).toBe('visit')
    expect((await must(server.from('tasks').select('done_at').eq('enquiry_id', id)))[0].done_at).toBeTruthy()
  })
  it('is closed to another school, to parents and to browsers', async () => {
    const id = await add('Omar')
    expect((await save(id, rival)).error).not.toBeNull()
    expect((await send(id, rival)).error).not.toBeNull()
    const parent = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    for (const who of [DEMO_ACCOUNTS.parent, DEMO_ACCOUNTS.teacher]) {
      expect((await parent.auth.signInWithPassword({ email: who.email, password: DEMO_PASSWORD })).error).toBeNull()
      for (const table of ['enquiries', 'tasks']) expect((await parent.from(table).select('*')).data ?? []).toEqual([])
      expect((await send(id).then(() => parent.rpc('send_follow_up', { p_school: school, p_actor: null, p_enquiry: id }))).error?.code).toBe('42501')
    }
  })
})
