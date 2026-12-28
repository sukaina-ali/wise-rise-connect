import { readSetupCheck } from '@/lib/setup-check'

export const dynamic = 'force-dynamic'

export default async function SetupPage() {
  const message = await readSetupCheck()
  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-logo" aria-hidden="true">WR</div>
        <h1>Wise and Rise School Operations</h1>
        <p className={message ? 'ok' : 'bad'} role="status">{message ?? 'The database is not answering.'}</p>
      </div>
    </main>
  )
}
