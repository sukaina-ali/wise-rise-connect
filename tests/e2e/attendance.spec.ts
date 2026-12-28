import { expect, test, type Page } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

test.describe.configure({ mode: 'serial' })
let teacher: Page, office: Page
test.beforeAll(async ({ browser }) => { [teacher, office] = await Promise.all([open(browser, 'teacher', LAPTOP), open(browser, 'admin', LAPTOP)]) })
test.afterAll(async () => { await Promise.all([teacher?.context().close(), office?.context().close()]) })

const child = (name: string) => teacher.getByRole('button', { name: new RegExp(name) })
const waiting = (name: string) => office.getByRole('article').filter({ hasText: 'Absence check' }).filter({ hasText: name }).filter({ hasText: 'Pending' })

test('the teacher sees today’s lessons and that attendance is waiting', async () => {
  await expect(teacher.getByRole('heading', { name: 'Today' })).toBeVisible()
  const rows = teacher.getByRole('table').getByRole('row')
  await expect(rows.nth(1)).toContainText(/1\s*8:00\s*5-B\s*English/)
  await expect(rows.nth(4)).toContainText('Free period')
  await teacher.getByRole('link', { name: /Attendance, Class 5-B/ }).click()
  await expect(teacher).toHaveURL(/\/teacher\/attendance/)
})

test('marking a child absent and submitting locks the class and sends one call to the office', async () => {
  test.setTimeout(120_000)
  await expect(child('Hassan Ali')).toContainText('Present')
  await child('Hassan Ali').click()
  await child('Saad Qureshi').click()
  await child('Saad Qureshi').click()
  await expect(teacher.getByText('1 marked absent')).toBeVisible()
  await teacher.getByRole('button', { name: 'Submit attendance' }).click()
  await expect(teacher.getByText('Submitted · 1 absent · absence calls sent to the office for approval')).toBeVisible()
  await expect(child('Hassan Ali')).toBeDisabled()
  await expect(teacher.getByRole('button', { name: 'Submit attendance' })).toBeDisabled()

  await office.goto('/admin/approvals')
  await expect(waiting('Hassan Ali')).toHaveCount(1)
  await expect(waiting('Hassan Ali')).toContainText('Marked absent by Mrs. Hina Aslam')
  // The script arrives by itself, with both checks passed.
  await expect(waiting('Hassan Ali').getByRole('button', { name: 'Approve and call parent' })).toBeEnabled({ timeout: 70_000 })
  await expect(waiting('Hassan Ali').locator('.draft')).toContainText(/خودکار پیغام|automated message/)
})

test('the office reopens the class, the teacher corrects it, and the wrong call is withdrawn', async () => {
  await office.goto('/admin/families')
  const bar = office.getByRole('region', { name: 'Attendance today' })
  await expect(bar).toContainText('1 absent')
  await expect(bar).toContainText('Hassan Ali')
  await bar.getByRole('button', { name: 'Reopen' }).click()
  await expect(bar).toContainText(/reopened/i)
  await teacher.reload()
  await expect(child('Hassan Ali')).toContainText('Absent')
  await child('Hassan Ali').click()
  await teacher.getByRole('button', { name: 'Submit attendance' }).click()
  await expect(teacher.getByText('Submitted · everyone present')).toBeVisible()
  await office.goto('/admin/approvals')
  await expect(office.getByText('Withdrawn: the teacher now marked this child present').first()).toBeVisible()
  await expect(waiting('Hassan Ali')).toHaveCount(0)
})

test('the teacher’s pages fit a phone', async ({ browser }) => {
  const phone = await open(browser, 'teacher', PHONE)
  for (const path of ['/teacher', '/teacher/attendance']) {
    await phone.goto(path)
    await expect(phone.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
  await phone.context().close()
})
