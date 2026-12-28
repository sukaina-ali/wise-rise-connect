'use server'

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { currentProfile } from '@/lib/auth'
import { normalisePhone } from '@/lib/finance/import'
import { serviceClient } from '@/lib/supabase/admin'
import { userClient } from '@/lib/supabase/server'

const NO_MATCH = 'The family code and phone number do not match a parent who can join. Check both, or ask the school office.'
const LATER = 'We could not finish this just now. Please try again in a minute.'

/** Joins a parent. A signed-in parent without a family only gives the code and phone number. */
export async function joinFamily(form: FormData): Promise<{ error: string }> {
  const text = (name: string) => String(form.get(name) ?? '').trim()
  const code = text('code').slice(0, 40), phone = normalisePhone(text('phone')), email = text('email').toLowerCase(), password = String(form.get('password') ?? '')
  const profile = await currentProfile()
  if (profile && profile.role !== 'parent') return { error: 'Sign out of your staff login first.' }
  if (!code) return { error: 'Enter the family code from the school.' }
  if (!phone) return { error: 'Enter a Pakistani mobile number, such as 0300 1234567.' }
  if (!profile && !/^\S+@\S+\.\S+$/.test(email)) return { error: 'Enter your email address.' }
  if (!profile && (password.length < 8 || password.length > 72)) return { error: 'Choose a password with 8 to 72 letters or numbers.' }

  const db = serviceClient()
  // Wrong tries are counted per network, using a scrambled form of its address.
  const address = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const { data: matches, error } = await db.rpc('check_join', { p_code: code, p_phone: phone, p_key: createHash('sha256').update(`join ${address}`).digest('hex') })
  if (error) return { error: error.message.includes('Too many tries') ? 'Too many wrong tries. Please wait an hour, or ask the school office.' : LATER }
  if (!matches) return { error: NO_MATCH }

  let user = profile?.id
  if (!user) {
    const made = await db.auth.admin.createUser({ email, password, email_confirm: true })
    if (made.error) {
      if (made.error.code === 'email_exists') return { error: 'This email already has a login. Sign in with it first, then join from there.' }
      if (made.error.code === 'weak_password') return { error: 'That password is too easy to guess. Please choose a longer one.' }
      console.error('[join] could not make a login:', made.error.code)
      return { error: LATER }
    }
    user = made.data.user.id
  }
  const { data: joined, error: failed } = await db.rpc('join_family', { p_user: user, p_code: code, p_phone: phone })
  if (failed || !joined) {
    if (failed) console.error('[join] could not link a login:', failed.code)
    // Only the login made a moment ago is removed, so the same email can be used again.
    if (!profile) await db.auth.admin.deleteUser(user)
    return { error: failed ? LATER : NO_MATCH }
  }
  // A parent who was already signed in is on this same address, so the saved page must be thrown away.
  revalidatePath('/', 'layout')
  if (!profile && (await (await userClient()).auth.signInWithPassword({ email, password })).error) redirect('/login')
  redirect('/parent')
}
