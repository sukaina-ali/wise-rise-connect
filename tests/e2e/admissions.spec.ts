import { expect, test, type Page } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

test.describe.configure({ mode: 'serial' })
let office: Page
test.beforeAll(async ({ browser }) => { office = await open(browser, 'admin', LAPTOP) })
test.afterAll(async () => { await office?.context().close() })
const row = (name: string) => office.getByRole('row', { name: new RegExp(name) })

test('the list shows every enquiry with its status', async () => {
  await office.getByRole('link', { name: 'Admissions', exact: true }).click()
  for (const [name, status] of [['Mrs. Sana Khalid', 'New'], ['Mr. Adeel Hussain', 'Contacted'], ['Mrs. Rabia Anwar', 'Visit scheduled'], ['Mr. Tariq Mehmood', 'Follow-up due']]) await expect(row(name)).toContainText(status)
})

test('a new enquiry needs a real phone number, and is then listed as new', async () => {
  const save = office.getByRole('button', { name: 'Save enquiry' })
  await expect(save).toBeDisabled()
  await office.getByLabel('Guardian name').fill('Mrs. Hafsa Noman')
  await office.getByLabel('Child’s name').fill('Yusuf')
  await office.getByLabel('Phone').fill('12345')
  await save.click()
  await expect(office.getByText(/phone number/i).last()).toBeVisible()
  await expect(office.getByLabel('Guardian name')).toHaveValue('Mrs. Hafsa Noman')
  await office.getByLabel('Phone').fill('0399 6000009')
  await office.getByLabel('Class wanted').selectOption('4')
  await save.click()
  await expect(row('Mrs. Hafsa Noman')).toContainText('Yusuf · Class 4')
  await expect(row('Mrs. Hafsa Noman')).toContainText('New')
})

test('Gemini drafts a follow-up from the admissions document, and approving makes it Contacted', async () => {
  test.setTimeout(90_000)
  await row('Mrs. Sana Khalid').getByRole('button', { name: 'Draft follow-up' }).click()
  const card = office.getByRole('region', { name: 'Follow-up for Mrs. Sana Khalid' })
  await expect(card).toContainText('Assalam-o-alaikum Mrs. Sana Khalid.', { timeout: 60_000 })
  await expect(card).toContainText('we can’t promise admission')
  await expect(card).toContainText('Source: Admissions process')
  await card.getByRole('button', { name: 'Create follow-up task' }).click()
  await expect(card.getByRole('button', { name: /Follow-up task due/ })).toBeDisabled()
  await card.getByRole('button', { name: 'Send to approval queue' }).click()
  await expect(card.getByRole('button', { name: 'In approval queue' })).toBeDisabled()
  await expect(row('Mrs. Sana Khalid')).toContainText('New')
  await office.goto('/admin/approvals')
  const draft = office.getByRole('article').filter({ hasText: 'Mrs. Sana Khalid · Ayan, Class 3' })
  await draft.getByRole('button', { name: 'Approve' }).click()
  await expect(draft.getByRole('link', { name: 'Open in WhatsApp' })).toHaveAttribute('href', /wa\.me\/92399/)
  await office.goto('/admin/admissions')
  await expect(row('Mrs. Sana Khalid')).toContainText('Contacted')
})

test('the office can change a status, and the page fits a phone', async () => {
  await row('Mr. Tariq Mehmood').getByRole('button', { name: 'Draft follow-up' }).click()
  await office.getByLabel('Status').selectOption('Closed')
  await expect(row('Mr. Tariq Mehmood')).toContainText('Closed')
  await office.setViewportSize(PHONE)
  expect(await office.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
