import { Suspense, type ReactNode } from 'react'
import { SignOut } from '@/components/sign-out'
import { requireRole } from '@/lib/auth'
import { userClient } from '@/lib/supabase/server'
import { CallCenter } from './call-center'
import { ParentTabs } from './tabs'

export default async function ParentLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole('parent')
  const { data: guardian } = await (await userClient()).from('guardians').select('id').eq('profile_id', profile.id).maybeSingle()
  return (
    <div className="parent-page">
      <div className="parent-app">
        <header className="parent-top">
          <div className="logo logo-parent" aria-hidden="true">WR</div>
          <div className="parent-who"><div>Assalam-o-alaikum</div><b>{profile.full_name}</b></div>
          <SignOut />
        </header>
        {children}
        <footer className="parent-foot">
          {guardian && <CallCenter guardianId={guardian.id} />}
          <Suspense><ParentTabs /></Suspense>
        </footer>
      </div>
    </div>
  )
}
