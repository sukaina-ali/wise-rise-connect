import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_SCHOOL_ID } from '@/lib/demo/accounts'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const anon = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options)
const server = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options)

const tables = ['schools', 'profiles', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'approvals',
  'audit_log', 'calls', 'messages', 'documents', 'doc_chunks', 'questions']
const tag = crypto.randomUUID().slice(0, 8)
const other = { school: crypto.randomUUID(), family: crypto.randomUUID(), guardian: crypto.randomUUID(), student: crypto.randomUUID() }
const addedCalls: string[] = []
let otherAdminId = ''
let admin: SupabaseClient, teacher: SupabaseClient, parent: SupabaseClient, otherAdmin: SupabaseClient

async function signIn(email: string, password: string) {
  const client = anon()
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}
async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as NonNullable<T>
}
const count = async (client: SupabaseClient, table: string) => {
  const { data, error } = await client.from(table).select('*').limit(1000)
  return error ? 0 : data.length
}

beforeAll(async () => {
  const email = `rls-${tag}@example.test`, password = crypto.randomUUID()
  const { data, error } = await server.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  otherAdminId = data.user.id
  await must(server.from('schools').insert({ id: other.school, name: `Test ${tag}` }))
  await must(server.from('profiles').insert({ id: otherAdminId, school_id: other.school, role: 'admin', full_name: 'Test' }))
  await must(server.from('families').insert({ id: other.family, school_id: other.school, name: 'Test family', family_code: `T-${tag}` }))
  await must(server.from('guardians').insert({ id: other.guardian, family_id: other.family, name: 'Test', phone_e164: '+923999999999', language: 'en' }))
  await must(server.from('students').insert({ id: other.student, school_id: other.school, family_id: other.family, name: 'Test', roll_no: '1', class: '3', section: 'A' }))
  ;[admin, teacher, parent, otherAdmin] = await Promise.all([
    ...Object.values(DEMO_ACCOUNTS).map((a) => signIn(a.email, DEMO_PASSWORD)), signIn(email, password)])
})

afterAll(async () => {
  if (addedCalls.length) await server.from('calls').delete().in('id', addedCalls)
  await server.from('schools').delete().eq('id', other.school)
  if (otherAdminId) await server.auth.admin.deleteUser(otherAdminId)
})

describe('Row Level Security', () => {
  it('shows nothing to someone who is not signed in', async () => {
    expect(await Promise.all(tables.map((t) => count(anon(), t)))).toEqual(tables.map(() => 0))
  })
  it('shows an admin their own school only', async () => {
    const students = await must(admin.from('students').select('school_id'))
    expect(students.length).toBeGreaterThan(0)
    expect(students.every((s) => s.school_id === DEMO_SCHOOL_ID)).toBe(true)
    expect(await must(admin.from('guardians').select('id').eq('id', other.guardian))).toEqual([])
  })
  it('hides the demo school from another school’s admin', async () => {
    expect((await must(otherAdmin.from('students').select('id'))).map((s) => s.id)).toEqual([other.student])
    expect(await Promise.all(['fees', 'payments', 'audit_log'].map((t) => count(otherAdmin, t)))).toEqual([0, 0, 0])
  })
  it('never shows a teacher anything about money, guardians or approvals', async () => {
    const hidden = ['fees', 'payments', 'payment_claims', 'families', 'guardians', 'approvals', 'audit_log', 'calls', 'messages', 'documents', 'questions']
    expect(await Promise.all(hidden.map((t) => count(teacher, t)))).toEqual(hidden.map(() => 0))
  })
  it('shows a parent only their own family', async () => {
    const students = await must(parent.from('students').select('id,name').order('name'))
    expect(students.map((s) => s.name)).toEqual(['Ali Raza', 'Sara Raza'])
    const fees = await must(parent.from('fees').select('student_id'))
    expect(fees.length).toBeGreaterThan(0)
    expect(fees.every((f) => students.some((s) => s.id === f.student_id))).toBe(true)
    expect(await count(parent, 'families')).toBe(1)
    expect(await Promise.all(['approvals', 'audit_log', 'documents', 'doc_chunks'].map((t) => count(parent, t)))).toEqual([0, 0, 0, 0])
  })
  it('hides an unapproved call from the parent', async () => {
    const [me] = await must(parent.from('guardians').select('id').not('profile_id', 'is', null))
    const [ali] = await must(parent.from('students').select('id').eq('name', 'Ali Raza'))
    const row = { school_id: DEMO_SCHOOL_ID, kind: 'ai', guardian_id: me.id, student_id: ali.id, reason: 'fee', script: `test ${tag}` }
    const made = await must(server.from('calls').insert([{ ...row, status: 'draft' }, { ...row, status: 'completed' }]).select('id,status'))
    addedCalls.push(...made.map((c) => c.id))
    expect((await must(parent.from('calls').select('status').eq('script', row.script))).map((c) => c.status)).toEqual(['completed'])
  })
  it('lets nobody write directly, not even an admin', async () => {
    for (const client of [admin, teacher, parent, anon()]) {
      expect((await client.from('audit_log').insert({ school_id: DEMO_SCHOOL_ID, department: 'x', text: 'x' })).error).not.toBeNull()
      expect((await client.from('profiles').update({ role: 'admin' }).eq('role', 'parent')).error).not.toBeNull()
      expect((await client.from('payments').delete().gt('amount', 0)).error).not.toBeNull()
      expect((await client.rpc('load_demo_data', { p_data: {} })).error).not.toBeNull()
    }
  })
})

describe('database rules', () => {
  it('refuses a third guardian in a family', async () => {
    const row = { family_id: other.family, name: 'Test', language: 'ur' }
    await must(server.from('guardians').insert({ ...row, phone_e164: '+923999999998' }))
    expect((await server.from('guardians').insert({ ...row, phone_e164: '+923999999997' })).error?.message).toContain('at most 2 guardians')
  })
  it('keeps the audit log append only, even for server code', async () => {
    const [row] = await must(server.from('audit_log').select('id').eq('school_id', DEMO_SCHOOL_ID).limit(1))
    expect((await server.from('audit_log').update({ text: 'changed' }).eq('id', row.id)).error?.message).toContain('append only')
    expect((await server.from('audit_log').delete().eq('id', row.id)).error?.message).toContain('append only')
  })
  it('refuses to change a demo login', async () => {
    expect((await parent.auth.updateUser({ password: 'Something-else-1' })).error).not.toBeNull()
    await signIn(DEMO_ACCOUNTS.parent.email, DEMO_PASSWORD)
  })
})
