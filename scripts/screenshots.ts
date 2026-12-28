// Signs in as one role and saves pictures of pages at laptop and phone size.
// Usage: node scripts/screenshots.ts <folder> <role> <path without the first slash> [more paths]
import { chromium } from '@playwright/test'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demo/accounts.ts'

const [folder, role, ...paths] = process.argv.slice(2)
const base = process.env.BASE_URL ?? 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ baseURL: base })
const page = await context.newPage()
await page.goto('/login')
if (role !== 'none') {
  await page.locator(`input[value=${role}]`).check()
  await page.getByLabel('Password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`**/${role}`)
}
console.log('signed in as', DEMO_ACCOUNTS[role as keyof typeof DEMO_ACCOUNTS]?.email ?? 'nobody')
for (const path of paths) for (const [size, width, height] of [['laptop', 1440, 1000], ['phone', 380, 760]] as const) {
  await page.setViewportSize({ width, height })
  await page.goto(`/${path}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => !document.querySelector('.skeleton'))
  await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
  await page.screenshot({ path: `${folder}/${path.replace(/\W+/g, '-').replace(/^-/, '')}-${size}.png`, fullPage: size === 'phone' })
}
await browser.close()
