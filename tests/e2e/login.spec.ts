import { expect, test, type Page } from '@playwright/test'
import { DEMO_PASSWORD } from '../../src/lib/demo/accounts'

async function signIn(page: Page, role: 'School administrator' | 'Teacher' | 'Parent', password = DEMO_PASSWORD) {
  await page.goto('/login')
  await page.getByRole('radio', { name: role }).check()
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('the admin signs in, sees real records, and signs out', async ({ page }) => {
  await signIn(page, 'School administrator')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText(/^\d+ students · Classes 3–8$/)).toBeVisible()
  await expect(page.getByText('Payment verified by administrator: Sara Raza')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login/)
})

test('the parent sees only their own children, and cannot open the office', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 760 })
  await signIn(page, 'Parent')
  await expect(page.getByText('Mr. Imran Raza')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ali · 5-B' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sara · 3-A' })).toBeVisible()
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/parent/)
})

test('the teacher reaches the teacher page', async ({ page }) => {
  await signIn(page, 'Teacher')
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/teacher/)
})

test('a visitor can sign in with the password shown on the page', async ({ page }) => {
  await page.goto('/login')
  const shown = await page.getByText('Demo password for all three roles').locator('strong').innerText()
  await signIn(page, 'Teacher', shown)
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
})

test('the demo password is hidden from someone using their own email', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use my own email' }).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByText('Demo password for all three roles')).toHaveCount(0)
})

test('a wrong password explains itself and keeps the chosen role', async ({ page }) => {
  await signIn(page, 'Parent', 'not-the-password')
  await expect(page.getByRole('alert').filter({ hasText: 'password' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Parent' })).toBeChecked()
})

test('no page scrolls sideways on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 760 })
  await signIn(page, 'School administrator')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380)
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible()
})
