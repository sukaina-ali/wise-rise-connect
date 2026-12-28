import { Suspense, type ReactNode } from 'react'
import { SignOut } from '@/components/sign-out'
import { requireRole } from '@/lib/auth'
import { userClient } from '@/lib/supabase/server'
import { JoinForm } from '@/app/join/join-form'
import { CallCenter } from './call-center'
import { ParentTabs } from './tabs'

export default async function ParentLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole('parent')
  const { data: guardian, error } = await (await userClient()).from('guardians').select('id').eq('profile_id', profile.id).maybeSingle()
  if (error) throw new Error('Could not read the guardian')
  return (
    <div className="parent-page">
      <div className="parent-app">
        <header className="parent-top">
          <div className="logo logo-parent" aria-hidden="true">WR</div>
          <div className="parent-who"><div>Assalam-o-alaikum</div><b>{profile.full_name}</b></div>
          <SignOut />
        </header>
        {guardian ? children : (
          <main className="parent-main parent-first">
            <b>Join your family</b>
            <p className="small muted">Your login is not linked to a family now. Enter the family code from the school office to link it.</p>
            <JoinForm hasLogin />
          </main>
        )}
        <footer className="parent-foot">
          {guardian && <CallCenter guardianId={guardian.id} />}
          {guardian && <Suspense><ParentTabs /></Suspense>}
        </footer>
      </div>
    </div>
  )
}
