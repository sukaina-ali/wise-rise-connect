import { expect, test, type Page } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

// These use the real Gemini. They use Usman Tariq (7-A), so they can run beside the finance tests.
test.describe.configure({ mode: 'serial' })
let office: Page
test.beforeAll(async ({ browser }) => { office = await open(browser, 'admin', LAPTOP) })
const script = () => office.getByLabel('Call script')
const approve = () => office.getByRole('button', { name: /^Approve/ })

test('phoning a parent from Finance opens AI calls for that student', async () => {
  await office.goto('/admin/finance?class=7')
  await office.getByRole('row', { name: /Usman Tariq/ }).getByRole('button', { name: 'Draft reminder' }).click()
  await office.getByRole('link', { name: 'Phone the parent instead' }).click()
  await expect(office.getByRole('heading', { name: 'AI calls' })).toBeVisible()
  await expect(office.getByRole('button', { name: /Usman Tariq/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(office.getByRole('button', { name: 'Fee reminder' })).toHaveAttribute('aria-pressed', 'true')
  await expect(approve()).toBeDisabled()
})

test('Gemini writes a script that passes both checks', async () => {
  await office.getByRole('button', { name: 'Generate script' }).click()
  await expect(script()).toHaveValue(/خودکار پیغام.*1.*2.*9/s, { timeout: 40_000 })
  await expect(script()).not.toHaveValue(/9,?000|روپ/)
  await expect(office.getByText('Both checks passed')).toBeVisible()
  await expect(approve()).toBeEnabled()
})

test('an edit must be checked again, and an added amount is blocked', async () => {
  const good = await script().inputValue()
  await script().fill(`${good} 9,000 روپے`)
  await expect(approve()).toBeDisabled()
  await office.getByRole('button', { name: 'Check this edit' }).click()
  await expect(office.getByRole('alert').filter({ hasText: /amount/i })).toBeVisible()
  await expect(approve()).toBeDisabled()
  await script().fill(good)
  await office.getByRole('button', { name: 'Check this edit' }).click()
  await expect(office.getByText('Both checks passed')).toBeVisible({ timeout: 40_000 })
  await expect(approve()).toBeEnabled()
})

test('approving is recorded, unless it is too late in the day to call', async () => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Karachi' }).format())
  const allowed = (hour >= 9 && hour < 21) || await office.getByText('Calling hours are switched off for testing').isVisible()
  await approve().click()
  if (!allowed) await expect(office.getByRole('alert').filter({ hasText: /9 am/ })).toBeVisible()
  else await expect(approve()).toBeDisabled()
  await office.goto('/admin/audit')
  await expect(office.getByText(allowed ? /Approved by administrator: Fee reminder call · Usman Tariq/ : /Call blocked: Fee reminder call · Usman Tariq/)).toBeVisible()
})

test('nobody can write a call for an opted-out guardian, or a fee call when nothing is overdue', async () => {
  await office.goto('/admin/calls')
  await office.getByLabel('Class').selectOption('5')
  await office.getByLabel('Section', { exact: true }).selectOption('B')
  await office.getByRole('button', { name: /Ayesha Malik/ }).click()
  await office.getByRole('button', { name: 'Sports day' }).click()
  await expect(office.getByText(/opted out/i)).toBeVisible()
  await expect(office.getByRole('button', { name: 'Generate script' })).toBeDisabled()
  await office.getByLabel('Search this section').fill('saad')
  await expect(office.getByRole('button', { name: /Ayesha Malik/ })).toBeHidden()
  await office.getByRole('button', { name: /Saad Qureshi/ }).click()
  await expect(office.getByRole('button', { name: 'Generate script' })).toBeEnabled()
  await office.getByRole('button', { name: 'Fee reminder' }).click()
  await expect(office.getByText(/no overdue fees/i)).toBeVisible()
  await expect(office.getByRole('button', { name: 'Generate script' })).toBeDisabled()
})

test('the page fits a small phone', async () => {
  await office.setViewportSize(PHONE)
  await office.goto('/admin/calls')
  await expect(office.getByRole('heading', { name: 'AI calls' })).toBeVisible()
  expect(await office.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380)
})
