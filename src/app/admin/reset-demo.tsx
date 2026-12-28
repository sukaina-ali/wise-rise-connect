'use client'

import { useState, useTransition } from 'react'
import { resetDemoData } from './actions'

export function ResetDemo() {
  const [asking, setAsking] = useState(false)
  const [result, setResult] = useState<{ error?: string } | null>(null)
  const [pending, start] = useTransition()
  const reset = () => start(async () => { setResult(await resetDemoData().catch(() => ({ error: 'The reset did not finish. Please try again.' }))); setAsking(false) })
  return (
    <section className="reset-demo">
      {!asking && <button type="button" className="btn btn-secondary btn-small" onClick={() => { setAsking(true); setResult(null) }}>Reset demo data</button>}
      {asking && (
        <div className="card stack-10" role="group" aria-label="Reset demo data">
          <p className="body-text">This replaces every payment, call, question, document and family code with the made-up starting records. It can’t be undone. Logins stay, but parents who joined with a family code must join again.</p>
          <div className="button-row">
            <button type="button" className="btn btn-primary" disabled={pending} onClick={reset}>{pending ? 'Resetting…' : 'Yes, reset it'}</button>
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
      {result && <p className={result.error ? 'notice notice-red' : 'notice'} role="status">{result.error ?? 'The demo is back to its starting point.'}</p>}
    </section>
  )
}
