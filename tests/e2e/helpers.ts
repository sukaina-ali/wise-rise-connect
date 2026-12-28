import type { Browser } from '@playwright/test'
import { DEMO_PASSWORD } from '../../src/lib/demo/accounts'

export const LAPTOP = { width: 1440, height: 1000 }
export const PHONE = { width: 380, height: 760 }

export async function open(browser: Browser, role: 'admin' | 'teacher' | 'parent', viewport: { width: number; height: number }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  await page.goto('/login')
  await page.locator(`input[value=${role}]`).check()
  await page.getByLabel('Password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`**/${role}`)
  return page
}
