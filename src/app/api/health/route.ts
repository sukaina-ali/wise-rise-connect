import { hasEvalToken } from '@/lib/eval-token'
import { readSetupCheck } from '@/lib/setup-check'

export const dynamic = 'force-dynamic'

async function answers(url: string, headers: Record<string, string>) {
  try {
    return (await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(15000) })).ok
  } catch {
    return false
  }
}

// Anyone can see whether the database answers. The checks on the private keys need EVAL_TOKEN.
export async function GET(request: Request) {
  const database = (await readSetupCheck()) !== null
  const status = database ? 200 : 503
  if (!hasEvalToken(request)) return Response.json({ database }, { status })

  const [secretKey, gemini] = await Promise.all([
    answers(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?per_page=1`, {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    }),
    answers('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
      'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
    }),
  ])
  return Response.json(
    {
      database,
      secretKey,
      gemini,
      callHoursOverride: process.env.CALL_HOURS_OVERRIDE ?? 'missing',
      databaseAddressPresent: Boolean(process.env.SUPABASE_DB_URL),
      region: process.env.VERCEL_REGION ?? 'local',
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local',
    },
    { status },
  )
}
