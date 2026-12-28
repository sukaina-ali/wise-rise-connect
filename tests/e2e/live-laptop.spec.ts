import { expect, test } from '@playwright/test'
import { LAPTOP, open } from './helpers'

// Runs after live.spec, so the parent's list of calls is long. A tall page must not push the buttons out of sight.
test('on a small laptop, every call button is on the screen for both people', async ({ browser }) => {
  const small = { width: 1280, height: 640 }
  const [office, parent] = await Promise.all([open(browser, 'admin', LAPTOP), open(browser, 'parent', small)])
  await parent.goto('/parent/calls')
  await parent.getByRole('button', { name: 'Turn on calls' }).click()
  await parent.getByRole('button', { name: 'Call the school' }).click()
  await expect(parent.getByRole('button', { name: 'Hang up' })).toBeInViewport({ ratio: 1 })

  const card = office.getByRole('dialog', { name: 'Incoming call from Mr. Imran Raza' })
  await expect(card).toBeVisible()
  const [box, decline, accept] = await Promise.all([card, card.getByRole('button', { name: 'Decline' }), card.getByRole('button', { name: 'Accept' })].map(async (l) => (await l.boundingBox())!))
  expect(Math.abs((decline.x - box.x) - (box.x + box.width - accept.x - accept.width))).toBeLessThan(2)

  await card.getByRole('button', { name: 'Accept' }).click()
  await expect(parent.getByRole('dialog')).toContainText(/0:0[1-9]/)
  await expect(parent.getByRole('button', { name: 'Mute' })).toBeInViewport({ ratio: 1 })
  await parent.getByRole('button', { name: 'Hang up' }).click()
  await expect(parent.getByRole('dialog')).toHaveCount(0)
  await expect(parent.getByRole('button', { name: 'Ask for a callback' })).toHaveCount(0)
  await Promise.all([office.context().close(), parent.context().close()])
})
