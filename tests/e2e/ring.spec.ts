import { expect, test, type Browser } from '@playwright/test'

async function pair(browser: Browser) {
  // Each test uses its own room, so tests running side by side can't ring each other.
  const room = crypto.randomUUID().slice(0, 8)
  const laptop = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  const phone = await (await browser.newContext({ viewport: { width: 380, height: 760 }, hasTouch: true })).newPage()
  return { room, laptop, phone }
}

test('the laptop rings the phone, and the phone accepts', async ({ browser }) => {
  const { room, laptop, phone } = await pair(browser)
  await laptop.goto(`/ring-test?room=${room}`)
  await expect(laptop.getByRole('status')).toHaveText('Phone is not connected')
  await expect(laptop.getByRole('button', { name: 'Ring the phone' })).toBeDisabled()
  await phone.goto(`/ring-test/phone?room=${room}`)
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await expect(laptop.getByRole('status')).toHaveText('Phone is ready')
  await laptop.getByRole('button', { name: 'Ring the phone' }).click()
  await expect(phone.getByText('Incoming call')).toBeVisible()
  await expect(laptop.getByRole('status')).toHaveText('Ringing')
  await phone.getByRole('button', { name: 'Accept' }).click()
  await expect(laptop.getByRole('status')).toHaveText('Answered')
})

test('the phone declines', async ({ browser }) => {
  const { room, laptop, phone } = await pair(browser)
  await laptop.goto(`/ring-test?room=${room}`)
  await phone.goto(`/ring-test/phone?room=${room}`)
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await laptop.getByRole('button', { name: 'Ring the phone' }).click()
  await phone.getByRole('button', { name: 'Decline' }).click()
  await expect(laptop.getByRole('status')).toHaveText('Declined')
  await expect(phone.getByText('Incoming call')).toBeHidden()
})

test('nobody answers for 30 seconds', async ({ browser }) => {
  test.setTimeout(70_000)
  const { room, laptop, phone } = await pair(browser)
  await laptop.goto(`/ring-test?room=${room}`)
  await phone.goto(`/ring-test/phone?room=${room}`)
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await laptop.getByRole('button', { name: 'Ring the phone' }).click()
  await expect(phone.getByText('Incoming call')).toBeVisible()
  await expect(laptop.getByRole('status')).toHaveText('No answer', { timeout: 35_000 })
  await expect(phone.getByText('Incoming call')).toBeHidden()
})
