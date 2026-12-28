import { liveStep } from '@/lib/calls/live-actions'

/** A page that is closing can only send a short message like this one. The database checks that the call is theirs. */
export async function POST(request: Request) {
  const id = (await request.text()).slice(0, 36)
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 400 })
  try { await liveStep(id, 'end') } catch { return new Response(null, { status: 403 }) }
  return new Response(null, { status: 204 })
}
