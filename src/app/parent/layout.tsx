import type { ReactNode } from 'react'
import { SignOut } from '@/components/sign-out'
import { requireRole } from '@/lib/auth'

export default async function ParentLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole('parent')
  return (
    <div className="parent-page">
      <div className="parent-app">
        <header className="parent-top">
          <div className="logo logo-parent" aria-hidden="true">WR</div>
          <div className="parent-who"><div>Assalam-o-alaikum</div><b>{profile.full_name}</b></div>
          <SignOut />
        </header>
        {children}
      </div>
    </div>
  )
}
