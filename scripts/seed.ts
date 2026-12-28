// Creates the three demo logins if they are missing, then loads fresh demo data. Safe to run again.
import { createClient } from '@supabase/supabase-js'
import { dayInKarachi } from '../src/lib/dates.ts'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_SCHOOL_ID } from '../src/lib/demo/accounts.ts'
import { demoDocuments } from '../src/lib/demo/documents.ts'
import { buildDemoData, demoId } from '../src/lib/demo/seed.ts'

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const check = (step: string, error: { message: string } | null) => {
  if (error) throw new Error(`${step}: ${error.message}`)
}

check('school', (await db.from('schools').upsert({ id: DEMO_SCHOOL_ID, name: 'Wise and Rise School' })).error)
const { data: list, error } = await db.auth.admin.listUsers({ perPage: 1000 })
check('list logins', error)

const ids: Record<string, string> = {}
for (const [role, { email, name }] of Object.entries(DEMO_ACCOUNTS)) {
  let id = list.users.find((u) => u.email === email)?.id
  if (!id) {
    const made = await db.auth.admin.createUser({ email, password: DEMO_PASSWORD, email_confirm: true })
    check(`create ${role}`, made.error)
    id = made.data.user!.id
    console.log(`[seed] created the ${role} login`)
  }
  ids[role] = id
  check(`${role} profile`, (await db.from('profiles').upsert({ id, school_id: DEMO_SCHOOL_ID, role, full_name: name })).error)
}

const today = dayInKarachi(new Date())
const data = { ...buildDemoData({ today, ids: { admin: ids.admin, parent: ids.parent } }), ...await demoDocuments(today, demoId) }
check('load', (await db.rpc('load_demo_data', { p_data: data })).error)
console.log('[seed] loaded', Object.entries(data).map(([table, rows]) => `${rows.length} ${table}`).join(', '))
