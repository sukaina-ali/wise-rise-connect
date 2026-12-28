import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { userClient } from './supabase/server'

export type Role = 'admin' | 'teacher' | 'parent'
export type Profile = { id: string; school_id: string; role: Role; full_name: string }

export const currentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await userClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) return null
  const { data: profile, error } = await supabase.from('profiles').select('id,school_id,role,full_name').eq('id', data.claims.sub).maybeSingle()
  if (error) throw new Error('Could not read the profile')
  return profile as Profile | null
})

/** Use at the top of every page and server action. */
export async function requireRole(role: Role): Promise<Profile> {
  const profile = await currentProfile()
  if (!profile) redirect('/login')
  if (profile.role !== role) redirect(`/${profile.role}`)
  return profile
}
