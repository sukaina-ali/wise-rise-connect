import { createClient } from '@supabase/supabase-js'

export async function readSetupCheck(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  try {
    const { data, error } = await createClient(url, key).from('setup_check').select('message').eq('id', 1).single()
    if (error) {
      console.error('[setup] database check failed:', error.code)
      return null
    }
    return data.message
  } catch {
    console.error('[setup] database check failed')
    return null
  }
}
