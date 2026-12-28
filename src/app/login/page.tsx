import { redirect } from 'next/navigation'
import { currentProfile } from '@/lib/auth'
import { LoginForm } from './login-form'

export default async function LoginPage() {
  const profile = await currentProfile()
  if (profile) redirect(`/${profile.role}`)
  return (
    <main className="center-page">
      <div className="card login-card">
        <div className="logo logo-login" aria-hidden="true">WR</div>
        <h1 className="title">Wise and Rise School Operations</h1>
        <p className="login-intro">AI handles routine school office work. People review and approve anything that matters.</p>
        <LoginForm />
        <div className="hint">Fictional demo school. All names and records are made up.</div>
      </div>
    </main>
  )
}
