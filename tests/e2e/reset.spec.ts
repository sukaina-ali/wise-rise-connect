import { expect, test } from '@playwright/test'
import { LAPTOP, open } from './helpers'

test('the admin can put the demo back to its starting point, after asking', async ({ browser }) => {
  const page = await open(browser, 'admin', LAPTOP)
  await page.goto('/admin/communication')
  await page.getByRole('row', { name: /Parent communication policy/ }).getByRole('button', { name: 'Archive' }).click()
  await expect(page.getByRole('row', { name: /Parent communication policy/ })).toContainText('Archived')
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Reset demo data' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Reset demo data' }).click()
  await page.getByRole('button', { name: 'Yes, reset it' }).click()
  await expect(page.getByText('The demo is back to its starting point.')).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText(/Demo data reset/).first()).toBeVisible()
  await page.goto('/admin/communication')
  await expect(page.getByRole('row', { name: /Parent communication policy/ })).toContainText('Approved')
  await page.context().close()
})
