import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DAILY_LIMIT } from '../../src/lib/ai/models'
import { DEMO_SCHOOL_ID } from '../../src/lib/demo/accounts'
import { dayInKarachi } from '../../src/lib/dates'
import { LAPTOP, open, PHONE } from './helpers'

// Gaps found by the independent review on 29 December 2026.
test.describe.configure({ mode: 'serial' })
process.loadEnvFile('.env.local')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
let office: Page, phone: Page
test.beforeAll(async ({ browser }) => { [office, phone] = await Promise.all([open(browser, 'admin', LAPTOP), open(browser, 'parent', PHONE)]) })
test.afterAll(async () => { await Promise.all([office?.context().close(), phone?.context().close()]) })
const row = (name: string) => office.getByRole('row', { name: new RegExp(name) })
const student = async (name: string) => (await db.from('students').select('id,families(guardians(id))').eq('school_id', DEMO_SCHOOL_ID).eq('name', name).single<{ id: string; families: { guardians: { id: string }[] } }>()).data!

test('a reminder can’t be approved after the fee was paid', async () => {
  await office.goto('/admin/finance?class=3')
  await row('Bilal Ahmed').getByRole('button', { name: 'Draft reminder' }).click()
  await office.getByRole('button', { name: 'Send to approval queue' }).click()
  await expect(office.getByRole('button', { name: 'In approval queue' })).toBeDisabled()
  await row('Bilal Ahmed').getByRole('button', { name: 'Record payment' }).click()
  await office.getByLabel('Receipt or challan number').fill(`REV-${Date.now()}`)
  await office.getByRole('button', { name: 'Save verified payment' }).click()
  await expect(row('Bilal Ahmed')).toHaveCount(0)
  await office.goto('/admin/approvals')
  const card = office.getByRole('article').filter({ hasText: 'Bilal Ahmed' })
  await card.getByRole('button', { name: 'Approve' }).click()
  await expect(card.locator('.notice-red')).toContainText('Not approved')
  await expect(card.getByRole('link', { name: 'Open in WhatsApp' })).toHaveCount(0)
  await card.getByRole('button', { name: 'Reject' }).click()
  await expect(card.getByText('Rejected', { exact: true })).toBeVisible()
})

test('importing a list with a replaced code makes no second family', async () => {
  await office.goto('/admin/families')
  await office.getByLabel('Class').selectOption('3')
  await office.getByLabel('Section').selectOption('A')
  await row('Bilal Ahmed').getByRole('button', { name: 'New code' }).click()
  await row('Bilal Ahmed').getByRole('button', { name: 'Yes, replace it' }).click()
  await expect(row('Bilal Ahmed')).not.toContainText('WR-F-2108')
  await office.goto('/admin/finance')
  await office.getByLabel('Fee list (CSV file)').setInputFiles('sample-data/students.csv')
  await office.getByRole('button', { name: 'Import fee list' }).click()
  await expect(office.getByText(/\d+ rows saved/)).toBeVisible()
  await office.goto('/admin/families')
  await office.getByLabel('Class').selectOption('3')
  await office.getByLabel('Section').selectOption('A')
  await expect(row('Bilal Ahmed')).toHaveCount(1)
  await expect(row('Bilal Ahmed')).not.toContainText('WR-F-2108')
})

test('the office can say that no payment was found', async () => {
  await office.goto('/admin/finance?class=4')
  await expect(row('Zainab Shah')).toContainText('Check receipt')
  await row('Zainab Shah').getByRole('button', { name: 'Draft receipt request' }).click()
  await office.getByRole('button', { name: 'No payment found' }).click()
  await expect(row('Zainab Shah')).not.toContainText('Check receipt')
  await office.goto('/admin/audit')
  await expect(office.getByText(/No payment found: Zainab Shah/)).toBeVisible()
})

test('no absence call is written for a child nobody marked absent', async () => {
  const { id } = await student('Daniyal Butt')
  await office.goto(`/admin/calls?student=${id}&reason=absent`)
  await office.getByRole('button', { name: /Generate script/ }).click()
  await expect(office.getByText(/not marked absent today/)).toBeVisible()
})

test('an absence call says when the parent is not in the app', async () => {
  const s = await student('Saad Qureshi'), guardian = s.families.guardians[0].id
  const seen = await db.from('attendance').insert({ school_id: DEMO_SCHOOL_ID, student_id: s.id, class: '5', section: 'B', day: dayInKarachi(new Date()), absent: true }).select('id').single()
  const call = await db.from('calls').insert({ school_id: DEMO_SCHOOL_ID, guardian_id: guardian, student_id: s.id, reason: 'absent', status: 'draft', attendance_id: seen.data!.id }).select('id').single()
  expect((await db.from('approvals').insert({ school_id: DEMO_SCHOOL_ID, department: 'Attendance', action: 'AI absence call', record_label: 'Saad Qureshi · Class 5-B', subject_type: 'absence_call', subject_id: seen.data!.id, draft: '', reason: 'Test', call_id: call.data!.id })).error).toBeNull()
  await office.goto('/admin/approvals')
  await expect(office.getByRole('article').filter({ hasText: 'Saad Qureshi' }).filter({ hasText: 'Absence check' })).toContainText('has not joined the app yet, so nobody will hear this call')
})

test('an approved message that nobody opened stays on the page', async () => {
  const s = await student('Hamza Siddiqui'), guardian = s.families.guardians[0].id, at = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
  const old = await db.from('approvals').insert({ school_id: DEMO_SCHOOL_ID, department: 'Finance', action: 'Fee reminder', record_label: 'Hamza unopened', subject_type: 'fee_account', subject_id: s.id, draft: 'Hello', reason: 'Test', status: 'approved', created_at: at(500), decided_at: at(500) }).select('id').single()
  expect((await db.from('messages').insert({ guardian_id: guardian, student_id: s.id, kind: 'fee_reminder', body: 'Hello', approval_id: old.data!.id })).error).toBeNull()
  expect((await db.from('approvals').insert(Array.from({ length: 25 }, (_, i) => ({ school_id: DEMO_SCHOOL_ID, department: 'Finance', action: 'Filler', record_label: `Filler ${i}`, subject_type: 'filler', subject_id: crypto.randomUUID(), draft: 'x', reason: 'x', status: 'rejected', decided_at: at(i) })))).error).toBeNull()
  await office.goto('/admin/approvals')
  await expect(office.getByRole('article').filter({ hasText: 'Hamza unopened' }).getByRole('link', { name: 'Open in WhatsApp' })).toBeVisible()

  // Once the family pays, the message is out of date and can no longer be sent.
  const { data: fee } = await db.from('fees').select('id').eq('student_id', s.id).order('month').limit(1).single()
  expect((await db.rpc('record_payment', { p_school: DEMO_SCHOOL_ID, p_actor: null, p_fee: fee!.id, p_amount: 100, p_paid_on: dayInKarachi(new Date()), p_reference: `REV-${Date.now()}` })).error).toBeNull()
  await office.reload()
  const card = office.getByRole('article').filter({ hasText: 'Hamza unopened' })
  await expect(card).toContainText('A payment was recorded after this was drafted')
  await expect(card.getByRole('link', { name: 'Open in WhatsApp' })).toHaveCount(0)
})

test('a question still reaches the office when the assistant can’t answer', async () => {
  const { data: me } = await db.from('guardians').select('profile_id').eq('name', 'Mr. Imran Raza').not('profile_id', 'is', null).single(), day = dayInKarachi(new Date())
  const before = (await db.from('ai_usage').select('requests').eq('user_id', me!.profile_id).eq('day', day).maybeSingle()).data?.requests ?? 0
  const setUsed = (requests: number) => db.from('ai_usage').upsert({ user_id: me!.profile_id, day, requests })
  const words = `Someone is hurting my child ${Date.now()}`
  expect((await setUsed(DAILY_LIMIT.person)).error).toBeNull()
  try {
    await phone.goto('/parent/ask')
    await phone.getByLabel('Your question').fill(words)
    await phone.getByRole('button', { name: 'Send' }).click()
    await expect(phone.getByRole('article').filter({ hasText: words })).toContainText('Waiting for the office')
  } finally { await setUsed(before) }
  await office.goto('/admin/communication')
  await expect(office.getByRole('listitem').filter({ hasText: words })).toContainText('Sensitive')
})
