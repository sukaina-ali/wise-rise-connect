'use server'

import { redirect } from 'next/navigation'
import { DEMO_ACCOUNTS } from '@/lib/demo/accounts'
import { userClient } from '@/lib/supabase/server'

export type LoginState = { error?: string }

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const role = String(form.get('role'))
  const password = String(form.get('password') ?? '')
  if (!Object.hasOwn(DEMO_ACCOUNTS, role)) return { error: 'Choose who you are signing in as.' }
  if (!password) return { error: 'Enter the password.' }

  const supabase = await userClient()
  const { error } = await supabase.auth.signInWithPassword({ email: DEMO_ACCOUNTS[role as keyof typeof DEMO_ACCOUNTS].email, password })
  if (error) {
    return { error: error.code === 'invalid_credentials' ? 'That password is not right. Please try again.' : 'We could not sign you in just now. Please try again in a minute.' }
  }
  redirect(`/${role}`)
}

export async function signOut() {
  const supabase = await userClient()
  await supabase.auth.signOut({ scope: 'local' })
  redirect('/login')
}
