import Link from 'next/link'
import { redirect } from 'next/navigation'
import { currentProfile } from '@/lib/auth'
import { JoinForm } from './join-form'

export const metadata = { title: 'Join your family · Wise and Rise School' }

export default async function JoinPage() {
  const profile = await currentProfile()
  if (profile) redirect(`/${profile.role}`)
  return (
    <main className="center-page">
      <div className="card login-card">
        <div className="logo logo-login" aria-hidden="true">WR</div>
        <h1 className="title">Join your family</h1>
        <p className="login-intro">Use the family code from the school office to see your children’s fees, ask questions and get calls.</p>
        <JoinForm hasLogin={false} />
        <Link className="btn-link link-center" href="/login">Back to sign in</Link>
        <div className="hint">Fictional demo school. All names and records are made up. Please don’t use a password you use elsewhere.</div>
      </div>
    </main>
  )
}
