import { expect, test } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

test('the parent keeps seeing the office while its pages are reloaded, and stops when it is closed', async ({ browser }) => {
  test.setTimeout(100_000)
  const [office, phone] = await Promise.all([open(browser, 'admin', LAPTOP), open(browser, 'parent', PHONE)])
  await phone.goto('/parent/calls')
  const button = phone.getByRole('button', { name: 'Call the school' })
  await expect(button).toBeVisible()
  for (let i = 0; i < 8; i++) {
    await office.goto(i % 2 ? '/admin/finance' : '/admin/families')
    await phone.waitForTimeout(100 + i * 80)
    await office.reload()
    await expect(button).toBeVisible({ timeout: 2500 })
    await phone.waitForTimeout(700)
    await expect(button).toBeVisible({ timeout: 100 })
  }
  await office.context().close()
  await expect(phone.getByText(/nobody from the school is online/i)).toBeVisible()
  await phone.context().close()
})
