import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_SCHOOL_ID } from '@/lib/demo/accounts'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID()
/** A made-up embedding that points in one direction. */
const point = (at: number) => `[${Array.from({ length: 768 }, (_, i) => (i === at ? 1 : 0)).join(',')}]`
const add = (p_school: string, p_title: string, at: number) => must(server.rpc('add_document', {
  p_school, p_actor: null, p_title, p_content: `${p_title} words`, p_status: 'approved', p_chunks: [{ chunk: `${p_title} words`, embedding: point(at) }],
})) as Promise<string>
const find = async (p_school: string, at: number) => (await must(server.rpc('match_chunks', { p_school, p_embedding: point(at), p_count: 5 })) as { title: string }[]).map((r) => r.title)
const audit = async (p_school: string) => (await must(server.from('audit_log').select('text').eq('school_id', p_school))).map((r) => r.text as string)
let guardian = ''

beforeAll(async () => {
  await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }]))
  await must(server.rpc('import_fee_rows', { p_school: school, p_actor: null, p_skipped: 0, p_rows: [{ line: 2, family_code: `A-${tag}`, guardian_name: 'Mrs. Test', phone: '+923997000001', language: 'en',
    student_name: 'Ask Test', class: '5', section: 'B', month: '2026-12-01', amount_due: 8500, amount_paid: 0, due_date: '2026-12-05' }] }))
  const [row] = await must(server.from('students').select('families(guardians(id))').eq('school_id', school)) as unknown as { families: { guardians: { id: string }[] } }[]
  guardian = row.families.guardians[0].id
})
afterAll(async () => { await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school })))) })

describe('school documents', () => {
  it('finds the closest part first, only in this school', async () => {
    await Promise.all([add(school, 'Fees', 0), add(school, 'Calendar', 1), add(rival, 'Rival fees', 0)])
    const found = await find(school, 0)
    expect(found[0]).toBe('Fees')
    expect(found).not.toContain('Rival fees')
    expect(await audit(school)).toContain('Document added: Fees')
  })
  it('stops using an archived document', async () => {
    const id = await add(school, 'Old fees', 2)
    expect(await find(school, 2)).toContain('Old fees')
    expect(await must(server.rpc('archive_document', { p_school: rival, p_actor: null, p_document: id }))).toBe(false)
    expect(await must(server.rpc('archive_document', { p_school: school, p_actor: null, p_document: id }))).toBe(true)
    expect(await find(school, 2)).not.toContain('Old fees')
    expect(await audit(school)).toContain('Document archived: Old fees')
  })
  it('does not save a document without any words', async () => {
    const { error } = await server.rpc('add_document', { p_school: school, p_actor: null, p_title: 'Empty', p_content: '', p_status: 'approved', p_chunks: [] })
    expect(error).not.toBeNull()
  })
})

describe('questions', () => {
  const save = (p_outcome: string, p_text: string) => must(server.rpc('save_question', { p_guardian: guardian, p_text, p_answer: 'Reply', p_sources: [], p_outcome })) as Promise<string>
  it('puts escalated questions in the audit log without the parent’s words', async () => {
    await save('sensitive', 'Private words')
    await save('not_found', 'Other words')
    const texts = (await audit(school)).filter((t) => t.startsWith('Question passed to'))
    expect(texts).toHaveLength(2)
    expect(texts.join()).not.toContain('words')
  })
  it('can be handled once, by this school only, and an answered one can’t', async () => {
    const id = await save('not_found', 'Handle me'), done = await save('answered', 'Fine')
    const handle = (p_school: string, p_question: string) => must(server.rpc('handle_question', { p_school, p_actor: null, p_question }))
    expect(await handle(rival, id)).toBe(false)
    expect(await handle(school, done)).toBe(false)
    expect(await handle(school, id)).toBe(true)
    expect(await handle(school, id)).toBe(false)
  })
})

describe('a signed-in parent', () => {
  it('cannot read documents, search them, or save a question directly', async () => {
    const parent = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    expect((await parent.auth.signInWithPassword({ email: DEMO_ACCOUNTS.parent.email, password: DEMO_PASSWORD })).error).toBeNull()
    expect(await must(parent.from('documents').select('id'))).toEqual([])
    expect(await must(parent.from('doc_chunks').select('id'))).toEqual([])
    expect((await parent.rpc('match_chunks', { p_school: DEMO_SCHOOL_ID, p_embedding: point(0), p_count: 5 })).error?.code).toBe('42501')
    expect((await parent.rpc('save_question', { p_guardian: guardian, p_text: 'x', p_answer: 'x', p_sources: [], p_outcome: 'answered' })).error?.code).toBe('42501')
    expect(await must(parent.from('questions').select('id').eq('guardian_id', guardian))).toEqual([])
  })
})
