import { expect, test, type Page } from '@playwright/test'
import { LAPTOP, open, PHONE } from './helpers'

test.describe.configure({ mode: 'serial' })
let office: Page, phone: Page, allowed = true

test.beforeAll(async ({ browser }) => {
  [office, phone] = await Promise.all([open(browser, 'admin', LAPTOP), open(browser, 'parent', PHONE)])
  await office.goto('/admin/calls')
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Karachi' }).format())
  allowed = (hour >= 9 && hour < 21) || await office.getByText('Calling hours are switched off for testing').isVisible()
  await Promise.all([office.goto('/admin/families'), phone.goto('/parent/calls')])
  await phone.getByRole('button', { name: 'Turn on calls' }).click()
  await expect(phone.getByText('Calls are on')).toBeVisible()
})
test.afterAll(async () => { await Promise.all([office?.context().close(), phone?.context().close()]) })

const onOffice = () => office.getByRole('dialog', { name: 'Live call with Mr. Imran Raza' })
const onPhone = () => phone.getByRole('dialog', { name: 'Live call with Wise and Rise School' })
async function parentCalls() {
  await phone.getByRole('button', { name: 'Call the school' }).click()
  await expect(onPhone()).toContainText('Ringing')
  await expect(office.getByRole('dialog', { name: 'Incoming call from Mr. Imran Raza' })).toBeVisible()
}
/** Sound really arrives: the pretend microphone beeps, and the other side receives more and more of it. */
const hears = (page: Page) => expect.poll(() => page.evaluate(() => (document.querySelector('audio[data-live]') as HTMLAudioElement | null)?.currentTime ?? 0)).toBeGreaterThan(0.5)

test('the parent calls the school, both hear each other, mute works, and the office hangs up', async () => {
  await parentCalls()
  await office.getByRole('button', { name: 'Accept' }).click()
  await Promise.all([expect(onOffice()).toContainText(/0:0[1-9]/), expect(onPhone()).toContainText(/0:0[1-9]/)])
  await Promise.all([hears(office), hears(phone)])
  await phone.getByRole('button', { name: 'Mute' }).click()
  await expect(phone.getByRole('button', { name: 'Unmute' })).toBeVisible()
  await phone.getByRole('button', { name: 'Unmute' }).click()
  await office.getByRole('button', { name: 'Hang up' }).click()
  await Promise.all([expect(onOffice()).toHaveCount(0), expect(onPhone()).toHaveCount(0)])
  await expect(phone.getByRole('article').filter({ hasText: 'Live call' }).first()).toContainText('Talked for')
})

test('the office can decline', async () => {
  await parentCalls()
  await office.getByRole('button', { name: 'Decline' }).click()
  await expect(onPhone()).toHaveCount(0)
  await expect(phone.getByText(/could not take the call/i)).toBeVisible()
})

test('the admin calls a parent from the family’s row, but only in calling hours', async () => {
  await office.getByRole('row', { name: /Ali Raza/ }).getByRole('button', { name: 'Call Mr. Imran Raza' }).click()
  if (!allowed) return void await expect(office.getByText(/9 am to 9 pm/).first()).toBeVisible()
  await expect(onOffice()).toContainText('Ringing')
  await expect(phone.getByText('Incoming call')).toBeVisible()
  await phone.getByRole('button', { name: 'Accept' }).click()
  await expect(onPhone()).toContainText(/0:0[1-9]/)
  await phone.getByRole('button', { name: 'Hang up' }).click()
  await Promise.all([expect(onOffice()).toHaveCount(0), expect(onPhone()).toHaveCount(0)])
})

test('closing the page ends the call for the other person', async () => {
  await parentCalls()
  await office.getByRole('button', { name: 'Accept' }).click()
  await expect(onOffice()).toContainText(/0:0[1-9]/)
  await phone.goto('/parent')
  await expect(onOffice()).toHaveCount(0)
})

test('a refused microphone is explained, and nobody is called', async () => {
  await phone.goto('/parent/calls')
  await phone.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
  await phone.getByRole('button', { name: 'Call the school' }).click()
  await expect(phone.getByText(/allow the microphone/i)).toBeVisible()
  await expect(office.getByRole('dialog')).toHaveCount(0)
})

test('nobody answers: it stops by itself, and the parent can ask for a callback', async () => {
  test.setTimeout(80_000)
  await phone.goto('/parent/calls')
  await parentCalls()
  await expect(onPhone()).toHaveCount(0, { timeout: 40_000 })
  await phone.getByRole('button', { name: 'Ask for a callback' }).click()
  await expect(phone.getByText(/school will call you back/i)).toBeVisible()
  await office.goto('/admin')
  await expect(office.getByRole('region', { name: 'Callback list' })).toContainText('Mr. Imran Raza')
})

test('with no admin online, the parent is told so', async () => {
  await office.goto('/api/health')
  await phone.goto('/parent/calls')
  await expect(phone.getByText(/nobody from the school is online/i)).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Ask for a callback' })).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Call the school' })).toHaveCount(0)
})
