import { expect, test, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { LAPTOP, open, PHONE } from './helpers'

test.describe.configure({ mode: 'serial' })
process.loadEnvFile('.env.local')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const email = `join-${Date.now()}@example.com`, password = `Pw-${crypto.randomUUID()}`
let office: Page, oldCode = '', code = '', phone = ''

test.beforeAll(async ({ browser }) => {
  office = await open(browser, 'admin', LAPTOP)
  await office.goto('/admin/families')
})
test.afterAll(async () => {
  await office?.context().close()
  // Removes only the login this test made.
  const { data } = await db.from('guardians').select('profile_id').eq('name', 'Mrs. Nadia Qureshi').not('profile_id', 'is', null).maybeSingle()
  if (data && (await db.auth.admin.getUserById(data.profile_id)).data.user?.email === email) await db.auth.admin.deleteUser(data.profile_id)
})
const row = (name: string) => office.getByRole('row', { name: new RegExp(name) })
async function fillJoin(page: Page, familyCode: string) {
  await page.getByLabel('Family code').fill(familyCode)
  await page.getByLabel('Phone number').fill(phone)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Join' }).click()
}

test('the admin browses by class and section', async () => {
  await office.getByLabel('Class').selectOption('5')
  await office.getByLabel('Section').selectOption('B')
  await expect(row('Ali Raza')).toContainText('Raza family · 2 children')
  await expect(row('Ali Raza')).toContainText('WR-F-1042')
  await expect(row('Ali Raza')).toContainText('of 2')
  await office.getByLabel('Class').selectOption('3')
  await office.getByLabel('Section').selectOption('A')
  await expect(row('Sara Raza')).toContainText('WR-F-1042')
  await expect(row('Ali Raza')).toHaveCount(0)
})

test('a new code replaces the old one, after asking', async () => {
  await office.getByLabel('Class').selectOption('5')
  await office.getByLabel('Section').selectOption('B')
  const cell = row('Saad Qureshi').getByText(/^WR-F-/)
  oldCode = await cell.innerText()
  await row('Saad Qureshi').getByRole('button', { name: 'New code' }).click()
  await row('Saad Qureshi').getByRole('button', { name: 'Yes, replace it' }).click()
  await expect(cell).not.toHaveText(oldCode)
  code = await cell.innerText()
})

test('a parent joins with the new code, not the old one, and sees only their own child', async ({ browser }) => {
  const { data } = await db.from('guardians').select('phone_e164,families!inner(family_code)').eq('families.family_code', code).single()
  phone = data!.phone_e164.replace('+92', '0')
  const page = await (await browser.newContext({ viewport: PHONE })).newPage()
  await page.goto('/login')
  await page.getByRole('link', { name: /family code/ }).click()
  await fillJoin(page, oldCode)
  await expect(page.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible()
  await fillJoin(page, code)
  await page.waitForURL('**/parent')
  await expect(page.getByText('Mrs. Nadia Qureshi')).toBeVisible()
  await expect(page.getByText(/Ali Raza|Imran/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL('**/login')
  await page.getByRole('button', { name: /own email/ }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/parent')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)
  await page.context().close()
})

test('the page fits a small phone', async () => {
  await office.setViewportSize(PHONE)
  expect(await office.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)
})
