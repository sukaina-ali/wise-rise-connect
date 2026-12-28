import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import { DEMO_SCHOOL_ID } from '../../src/lib/demo/accounts'

// The app remembers an office window for up to 90 seconds when its browser is stopped without closing the page, as happens
// at the end of the tests before this one. The live call tests need to know exactly who is in the office.
test('start with an empty office', async () => {
  process.loadEnvFile('.env.local')
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  expect((await db.from('desk_windows').delete().eq('school_id', DEMO_SCHOOL_ID)).error).toBeNull()
})
