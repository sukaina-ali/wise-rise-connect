import { expect, test, type APIRequestContext } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

process.loadEnvFile('.env.local')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const send = (request: APIRequestContext, data: object, token?: string) => request.post('/api/eval', { data, headers: token ? { authorization: `Bearer ${token}` } : {} })
const rows = async () => (await Promise.all(['calls', 'questions', 'documents'].map(async (t) => (await db.from(t).select('id', { count: 'exact', head: true })).count))).join()

test('the eval address refuses a missing or wrong token', async ({ request }) => {
  for (const token of [undefined, 'wrong', `${process.env.EVAL_TOKEN}x`]) {
    const response = await send(request, { type: 'assistant', question: 'What is the late fee?' }, token)
    expect(response.status()).toBe(401)
    expect(await response.text()).not.toContain('500')
  }
})

test('the eval address answers with the token, and changes no records', async ({ request }) => {
  test.setTimeout(90_000)
  const before = await rows()
  const [answer, call, nonsense] = await Promise.all([
    send(request, { type: 'assistant', question: 'What is the late fee?' }, process.env.EVAL_TOKEN),
    send(request, { type: 'call', student: 'Ayesha Malik', class: '5', section: 'B' }, process.env.EVAL_TOKEN),
    send(request, { type: 'something else' }, process.env.EVAL_TOKEN),
  ])
  expect(await answer.json()).toMatchObject({ outcome: 'answered', sources: ['Fee policy 2026–27'] })
  expect(await call.json()).toMatchObject({ blocked: true })
  expect(nonsense.status()).toBe(400)
  expect(await rows()).toBe(before)
})
