import { expect, test, type Page } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

test.describe.configure({ mode: 'serial' })
let office: Page
test.beforeAll(async ({ browser }) => { office = await open(browser, 'admin', LAPTOP) })
test.afterAll(async () => { await office?.context().close() })
const row = (name: string) => office.getByRole('row', { name: new RegExp(name) })

test('recording an absence shows who can cover, and why', async () => {
  await office.getByRole('link', { name: 'Absence and substitutes' }).click()
  await office.getByLabel('Absent teacher').selectOption({ label: 'Mrs. Hina Aslam · English' })
  await office.getByLabel('Period').selectOption({ label: 'Period 3 · 9:30' })
  await office.getByRole('button', { name: 'Record absence and find cover' }).click()
  await expect(office.getByText('Mrs. Hina Aslam teaches Class 5-B English in period 3. Cover options:')).toBeVisible()
  await expect(row('Mr. Faraz Ahmed')).toContainText(/Recommended.*Free in period 3 and teaches English/)
  await expect(row('Mr. Kamran Ali')).toContainText(/Possible.*Free in period 3, but teaches Maths, not English/)
  await expect(row('Ms. Amna Javed')).toContainText('On leave today')
  await expect(row('Mr. Usman Shah')).toContainText('No availability record for today, so not assumed free')
  await expect(row('Mr. Usman Shah').getByRole('button')).toHaveCount(0)
})

test('the dashboard counts it, and approving the proposal settles it', async () => {
  await office.goto('/admin')
  const card = office.getByRole('link', { name: /Absences needing cover/ })
  await expect(card).toContainText('1')
  await card.click()
  await office.getByRole('link', { name: /Find cover/ }).click()
  await row('Mr. Faraz Ahmed').getByRole('button', { name: 'Propose' }).click()
  await expect(row('Mr. Faraz Ahmed').getByRole('button', { name: 'Proposed' })).toBeDisabled()
  await office.goto('/admin/approvals')
  const draft = office.getByRole('article').filter({ hasText: 'Mr. Faraz Ahmed covers 5-B English, period 3' })
  await draft.getByRole('button', { name: 'Approve' }).click()
  await expect(draft).toContainText('Approved')
  await office.goto('/admin')
  await expect(office.getByRole('link', { name: /Absences needing cover/ })).toContainText('0')
})

test('a free period needs no cover, and the page fits a phone', async () => {
  await office.setViewportSize(PHONE)
  await office.goto('/admin/absence')
  await office.getByLabel('Absent teacher').selectOption({ label: 'Mrs. Hina Aslam · English' })
  await office.getByLabel('Period').selectOption({ label: 'Period 4 · 10:30' })
  await office.getByRole('button', { name: 'Record absence and find cover' }).click()
  await expect(office.getByText('Mrs. Hina Aslam has no class in period 4, so no cover is needed.')).toBeVisible()
  expect(await office.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
