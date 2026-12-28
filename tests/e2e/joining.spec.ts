import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { PHONE } from './helpers'

// Covers the whole joining flow. The one in families.spec.ts stops at a line that also matches a hidden part of Next.js.
process.loadEnvFile('.env.local')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const email = `join-${Date.now()}@example.com`, password = `Pw-${crypto.randomUUID()}`, NAME = 'Mrs. Rubina Butt'
const guardian = async () => (await db.from('guardians').select('id,phone_e164,profile_id,families(id,school_id,family_code)').eq('name', NAME).eq('phone_e164', '+923990000060').single()).data as unknown as
  { id: string; phone_e164: string; profile_id: string | null; families: { id: string; school_id: string; family_code: string } }
let login = ''

test.afterAll(async () => { if (login) await db.auth.admin.deleteUser(login) })

test('a parent joins with the new code, signs in again, and can link again after losing the link', async ({ browser }) => {
  const before = await guardian()
  const { data: code } = await db.rpc('new_family_code', { p_school: before.families.school_id, p_actor: null, p_family: before.families.id })
  const page = await (await browser.newContext({ viewport: PHONE })).newPage()
  const link = async (familyCode: string) => {
    await page.getByLabel('Family code').fill(familyCode)
    await page.getByLabel('Phone number').fill(before.phone_e164.replace('+92', '0'))
  }
  await page.goto('/login')
  await page.getByRole('link', { name: /family code/ }).click()
  for (const familyCode of [before.families.family_code, code]) {
    await link(familyCode)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Join' }).click()
    if (familyCode !== code) await expect(page.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible()
  }
  await page.waitForURL('**/parent')
  login = (await guardian()).profile_id!
  await expect(page.getByText(NAME)).toBeVisible()
  await expect(page.getByText(/Daniyal/).first()).toBeVisible()
  await expect(page.getByText(/Ali Raza|Imran/)).toHaveCount(0)
  await page.goto('/admin')
  await page.waitForURL('**/parent')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL('**/login')
  await page.getByRole('button', { name: /own email/ }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/parent')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)

  // What a demo reset does to a parent who joined.
  await db.from('guardians').update({ profile_id: null }).eq('id', before.id)
  await page.reload()
  await link(code)
  await page.getByRole('button', { name: 'Join' }).click()
  await expect(page.getByText(/Daniyal/).first()).toBeVisible()
  await page.context().close()
})

test('the families page fits a small phone', async ({ browser }) => {
  const { open } = await import('./helpers')
  const office = await open(browser, 'admin', PHONE)
  await office.goto('/admin/families')
  await expect(office.getByText('Ali Raza')).toBeVisible()
  expect(await office.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)
  await office.context().close()
})
