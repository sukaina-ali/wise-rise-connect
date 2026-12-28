import { expect, test, type Browser, type Page } from '@playwright/test'
import { DEMO_PASSWORD } from '../../src/lib/demo/accounts'

test.describe.configure({ mode: 'serial' })
let office: Page, phone: Page

async function open(browser: Browser, role: 'admin' | 'parent', viewport: { width: number; height: number }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  await page.goto('/login')
  await page.locator(`input[value=${role}]`).check()
  await page.getByLabel('Password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`**/${role}`)
  return page
}
test.beforeAll(async ({ browser }) => {
  ;[office, phone] = await Promise.all([open(browser, 'admin', { width: 1440, height: 1000 }), open(browser, 'parent', { width: 380, height: 760 })])
})

test('finance lists overdue accounts, and the total follows the filter', async () => {
  await office.getByRole('link', { name: 'Finance' }).click()
  await expect(office.getByText('overdue across 6 accounts')).toBeVisible()
  await expect(office.getByRole('row', { name: /Maryam Iqbal/ })).toContainText('Escalate')
  await office.getByLabel('Class').selectOption('5')
  await expect(office.getByText('PKR 9,000 overdue across 1 account')).toBeVisible()
  await office.getByLabel('Section').selectOption('C')
  await expect(office.getByText('No overdue accounts here')).toBeVisible()
})

test('a reminder goes to approvals, and approving gives a WhatsApp link', async () => {
  await office.goto('/admin/finance?class=5')
  await office.getByRole('button', { name: 'Draft reminder' }).click()
  await expect(office.getByText('Why this priority:')).toBeVisible()
  await office.getByRole('button', { name: 'Send to approval queue' }).click()
  await expect(office.getByRole('button', { name: 'In approval queue' })).toBeDisabled()
  await office.getByRole('link', { name: /Approvals/ }).click()
  const card = office.getByRole('article').filter({ hasText: 'Ali Raza' }).first()
  await card.getByRole('button', { name: 'Approve' }).click()
  await expect(card.getByText('Approved', { exact: true })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Open in WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/92399\d{7}\?text=/)
  await office.getByRole('link', { name: 'Audit log' }).click()
  await expect(office.getByText(/Approved by administrator: Fee reminder · Ali Raza/)).toBeVisible()
})

test('saying "I have paid" does not change the balance', async () => {
  await phone.goto('/parent')
  await expect(phone.getByText('Family fees · PKR 9,000 due')).toBeVisible()
  await phone.getByRole('button', { name: 'I have paid' }).click()
  await expect(phone.getByText('The school is checking your payment')).toBeVisible()
  await expect(phone.getByText('Family fees · PKR 9,000 due')).toBeVisible()
  await office.goto('/admin/finance?class=5')
  await expect(office.getByRole('row', { name: /Ali Raza/ })).toContainText('Check receipt')
})

test('a verified payment turns the parent’s fee card green without a reload', async () => {
  await office.getByRole('button', { name: 'Record payment' }).click()
  await office.getByLabel('Amount (PKR)').fill('9000')
  await office.getByLabel('Receipt or challan number').fill(`E2E-${Date.now()}`)
  await office.getByRole('button', { name: 'Save verified payment' }).click()
  await expect(office.getByText('No overdue accounts here')).toBeVisible()
  await expect(phone.getByText('Fees paid')).toBeVisible({ timeout: 25_000 })
})

test('importing a list with mistakes shows each skipped row', async () => {
  await office.goto('/admin/finance')
  await office.getByLabel('Fee list (CSV file)').setInputFiles('sample-data/students-with-errors.csv')
  await office.getByRole('button', { name: 'Import fee list' }).click()
  await expect(office.getByText('6 rows saved')).toBeVisible()
  await expect(office.getByText('4 rows skipped')).toBeVisible()
  await expect(office.getByRole('listitem').filter({ hasText: /^Line \d+/ })).toHaveCount(4)
})

test('the new pages fit a small phone', async () => {
  await office.setViewportSize({ width: 380, height: 760 })
  for (const path of ['/admin', '/admin/finance', '/admin/approvals', '/admin/audit']) {
    await office.goto(path)
    await expect(office.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await office.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(380)
  }
})
