import { createBrowserClient } from '@supabase/ssr'

/** Uses the login already in this browser. It is only used for live updates; all reading and writing goes through the server. */
export const browserClient = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
