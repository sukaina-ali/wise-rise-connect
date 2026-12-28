// Applies each new file in supabase/migrations once, in name order, each in its own transaction.
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'

const url = process.env.SUPABASE_DB_URL
if (!url) {
  console.error('[migrate] SUPABASE_DB_URL is missing from .env.local')
  process.exit(1)
}
const dir = new URL('../supabase/migrations/', import.meta.url)
const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 })

try {
  await db.connect()
  await db.query('select pg_advisory_lock(727274)')
  await db.query('create schema if not exists app_private')
  await db.query('create table if not exists app_private.migrations (name text primary key, applied_at timestamptz not null default now())')
  const done = new Set((await db.query('select name from app_private.migrations')).rows.map((r) => r.name))
  const pending = readdirSync(dir).filter((f) => f.endsWith('.sql') && !done.has(f)).sort()
  for (const name of pending) {
    await db.query('begin')
    try {
      await db.query(readFileSync(new URL(name, dir), 'utf8'))
      await db.query('insert into app_private.migrations (name) values ($1)', [name])
      await db.query('commit')
      console.log(`[migrate] applied ${name}`)
    } catch (error) {
      await db.query('rollback')
      throw new Error(`${name}: ${error.message}`)
    }
  }
  if (!pending.length) console.log('[migrate] nothing new to apply')
} catch (error) {
  console.error('[migrate] failed:', error.message)
  process.exitCode = 1
} finally {
  await db.end().catch(() => {})
}
