import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { DEMO_SCHOOL_ID } from '../../src/lib/demo/accounts'
import { LAPTOP, open, PHONE } from './helpers'

// Two separate browser windows: the office on a laptop, and Mr. Imran Raza on a phone.
test.describe.configure({ mode: 'serial' })
process.loadEnvFile('.env.local')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const WORDS = 'Assalam-o-alaikum Mr. Imran Raza. This is an automated message from Wise and Rise School. You are invited to Sports Day. Press 1 if you will attend, press 2 for a call back, or press 9 to stop automated calls.'
let office: Page, phone: Page, guardian = '', student = ''

/** Three seconds of a quiet tone, so these tests cost nothing. */
function tone() {
  const samples = 72_000, wav = Buffer.alloc(44 + samples * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(24_000, 24); wav.writeUInt32LE(48_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(2000 * Math.sin(i / 10)), 44 + i * 2)
  return wav
}
async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as NonNullable<T>
}
/** Places an approved call straight from the database, so it works at any hour. */
async function ring({ audio = 'test-tone.wav', secondsAgo = 0 } = {}) {
  await must(db.from('calls').delete().eq('guardian_id', guardian).select('id'))
  const id = await must(db.rpc('save_script', { p_school: DEMO_SCHOOL_ID, p_actor: null, p_call: null, p_guardian: guardian, p_student: student, p_reason: 'sports', p_script: WORDS, p_json: null, p_ok: true, p_reasons: [] })) as string
  await must(db.rpc('approve_call', { p_school: DEMO_SCHOOL_ID, p_actor: null, p_call: id, p_script: WORDS }))
  expect(await must(db.rpc('start_call', { p_call: id, p_audio: audio }))).toBe('ringing')
  if (secondsAgo) await must(db.from('calls').update({ ringing_at: new Date(Date.now() - secondsAgo * 1000).toISOString() }).eq('id', id).select('id'))
  return id
}
const log = () => office.getByRole('row', { name: /Mr\. Imran Raza/ }).first()

test.beforeAll(async ({ browser }) => {
  const [row] = await must(db.from('guardians').select('id,families(students(id,name))').eq('name', 'Mr. Imran Raza').not('profile_id', 'is', null)) as unknown as { id: string; families: { students: { id: string; name: string }[] } }[]
  guardian = row.id; student = row.families.students.find((s) => s.name === 'Ali Raza')!.id
  await must(db.storage.from('call-audio').upload('test-tone.wav', tone(), { contentType: 'audio/wav', upsert: true }))
  ;[office, phone] = await Promise.all([open(browser, 'admin', LAPTOP), open(browser, 'parent', PHONE)])
})
test.afterAll(async () => { await db.storage.from('call-audio').remove(['test-tone.wav']) })

test('the office sees when the parent turns on calls', async () => {
  await office.goto(`/admin/calls?student=${student}`)
  await expect(office.getByText('Not online')).toBeVisible()
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await expect(phone.getByText('Calls are on')).toBeVisible()
  await expect(office.getByText('Online now')).toBeVisible()
})

test('the whole story: approve, ring, accept, press 1, and the dashboard updates by itself', async ({ browser }) => {
  test.setTimeout(150_000)
  const dashboard = await (await browser.newContext({ storageState: await office.context().storageState(), viewport: LAPTOP })).newPage()
  await dashboard.goto('/admin')
  const results = dashboard.getByRole('region', { name: 'Call results' })
  await expect(results).toBeVisible()
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Karachi' }).format())
  const allowed = (hour >= 9 && hour < 21) || await office.getByText('Calling hours are switched off for testing').isVisible()
  test.info().annotations.push({ type: 'call placed by', description: allowed ? 'the office screen, with the real voice' : 'the database, because it is outside calling hours' })
  if (allowed) {
    await must(db.from('calls').delete().eq('guardian_id', guardian).select('id'))
    await office.getByRole('button', { name: 'Sports day' }).click()
    await office.getByRole('button', { name: 'Generate script' }).click()
    await office.getByText('Both checks passed').waitFor({ timeout: 50_000 })
    await office.getByRole('button', { name: 'Approve and call parent' }).click()
  } else await ring()
  await expect(phone.getByText('Incoming call')).toBeVisible({ timeout: 50_000 })
  await expect(log()).toContainText('Ringing')
  await phone.getByRole('button', { name: 'Accept' }).click()
  await expect(phone.getByText('AI voice message playing')).toBeVisible()
  await expect(phone.getByText(allowed ? /خودکار پیغام/ : WORDS)).toBeVisible()
  await expect(log()).toContainText('Answered')
  await phone.getByRole('button', { name: /^1/ }).click()
  await expect(phone.getByText('You pressed 1')).toBeVisible()
  await expect(phone.getByRole('button', { name: /^2/ })).toBeDisabled()
  await phone.getByRole('button', { name: 'End call' }).click()
  await expect(phone.getByText('AI voice message playing')).toBeHidden()
  await expect(log()).toContainText('Completed')
  await expect(log()).toContainText('Will attend')
  await expect(dashboard.getByText(/pressed 1/i).filter({ hasText: 'Imran Raza' }).first()).toBeVisible()
})

test('declining shows in the office', async () => {
  await ring()
  await phone.getByRole('button', { name: 'Decline' }).click()
  await expect(phone.getByText('Incoming call')).toBeHidden()
  await expect(log()).toContainText('Declined')
})

test('on a laptop the call fills the phone frame, and can be ended', async () => {
  await phone.setViewportSize(LAPTOP)
  await ring()
  const frame = (await phone.locator('.parent-app').boundingBox())!
  await expect(phone.getByText('Incoming call')).toBeVisible()
  expect((await phone.getByRole('dialog').boundingBox())!.height).toBeGreaterThan(frame.height - 5)
  await phone.getByRole('button', { name: 'Accept' }).click()
  await expect(phone.getByText(WORDS)).toBeInViewport()
  await phone.getByRole('button', { name: 'End call' }).click({ timeout: 5_000 })
  await expect(log()).toContainText('Completed')
  await phone.setViewportSize(PHONE)
})

test('a call nobody answers stops by itself after 30 seconds', async () => {
  await ring()
  await expect(phone.getByText('Incoming call')).toBeVisible()
  await must(db.from('calls').delete().eq('guardian_id', guardian).select('id'))
  await phone.reload()
  await ring({ secondsAgo: 20 })
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await expect(phone.getByText('Incoming call')).toBeVisible()
  await expect(phone.getByText('Incoming call')).toBeHidden({ timeout: 14_000 })
  await expect(log()).toContainText('No answer')
})

test('missing audio marks the call failed, and the dashboard says why', async () => {
  await ring({ audio: 'not-there.wav' })
  await phone.getByRole('button', { name: 'Accept' }).click()
  await expect(phone.getByText(/could not play/i)).toBeVisible()
  await expect(phone.getByText(WORDS)).toBeVisible()
  await phone.getByRole('button', { name: 'Close' }).click()
  await expect(log()).toContainText('Failed')
  await office.goto('/admin')
  await expect(office.getByRole('region', { name: 'Call results' }).getByText(/audio/i)).toBeVisible()
})

test('2 adds the parent to the callback list, and 9 stops automated calls', async () => {
  await ring()
  await phone.getByRole('button', { name: 'Accept' }).click()
  await phone.getByRole('button', { name: /^2/ }).click()
  await phone.getByRole('button', { name: 'End call' }).click()
  await expect(office.getByRole('region', { name: 'Callback list' }).getByText('Mr. Imran Raza')).toBeVisible()
  await ring()
  await phone.getByRole('button', { name: 'Accept' }).click()
  await phone.getByRole('button', { name: /^9/ }).click()
  await phone.getByRole('button', { name: 'End call' }).click()
  await office.goto(`/admin/calls?student=${student}&reason=sports`)
  await expect(office.getByText(/opted out/i).first()).toBeVisible()
  await must(db.from('guardians').update({ opted_out: false }).eq('id', guardian).select('id'))
})

test('the parent can read every call again, and it fits the phone', async () => {
  await phone.getByRole('link', { name: 'Calls' }).click()
  await expect(phone.getByText('Calls from the school, with what was said.')).toBeVisible()
  const card = phone.getByRole('article').filter({ hasText: 'Sports day' }).first()
  await expect(card).toContainText('Completed')
  await expect(card).toContainText(WORDS)
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380)
})
