import { currentProfile } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase/admin'

/** Parents and staff ask whether somebody from their own school has the office open. */
export async function GET() {
  const profile = await currentProfile()
  if (!profile) return new Response(null, { status: 401 })
  const { data, error } = await serviceClient().rpc('desk_online', { p_school: profile.school_id })
  return error ? new Response(null, { status: 503 }) : Response.json({ online: data })
}

/** An open office window says "here:<its id>" now and then, and "left:<its id>" as it closes. */
export async function POST(request: Request) {
  const [, what, id] = /^(here|left):([0-9a-f-]{36})$/.exec((await request.text()).slice(0, 60)) ?? []
  if (!id) return new Response(null, { status: 400 })
  const profile = await currentProfile()
  if (profile?.role !== 'admin') return new Response(null, { status: 403 })
  const { error } = await serviceClient().rpc(what === 'here' ? 'desk_seen' : 'desk_left', { p_school: profile.school_id, p_window: id })
  if (error) console.error('[call] office window not saved:', error.code)
  return new Response(null, { status: error ? 503 : 204 })
}
