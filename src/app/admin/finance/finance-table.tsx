'use client'

import Link from 'next/link'
import { useActionState, useState, useTransition } from 'react'
import { Chip, type Tone } from '@/components/chip'
import type { Account } from '@/lib/finance/accounts'
import { pkr, type PriorityLevel } from '@/lib/finance/rules'
import { noPaymentFound, recordPayment, sendDraft, type Result } from './actions'

const TONES: Record<PriorityLevel, Tone> = { Escalate: 'red', High: 'red', 'Check receipt': 'amber', Medium: 'amber', Low: 'grey' }
const buttonText = (level: PriorityLevel) => (level === 'Escalate' ? 'Review escalation' : level === 'Check receipt' ? 'Draft receipt request' : 'Draft reminder')

export function FinanceTable({ accounts, waiting, today, startClass, startSection }: { accounts: Account[]; waiting: string[]; today: string; startClass: string; startSection: string }) {
  const [cls, setCls] = useState(startClass)
  const [section, setSection] = useState(startSection)
  const [open, setOpen] = useState<{ id: string; view: 'draft' | 'payment' } | null>(null)
  const shown = accounts.filter((a) => (cls === 'all' || a.class === cls) && (section === 'all' || a.section === section))
  const total = shown.reduce((n, a) => n + a.balance, 0)
  const chosen = shown.find((a) => a.id === open?.id)

  return (
    <>
      <div className="filters">
        <label className="label">Class
          <select className="input" value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="all">All classes</option>
            {['3', '4', '5', '6', '7', '8'].map((c) => <option key={c} value={c}>Class {c}</option>)}
          </select>
        </label>
        <label className="label">Section
          <select className="input" value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="all">All sections</option>
            {['A', 'B', 'C'].map((s) => <option key={s} value={s}>Section {s}</option>)}
          </select>
        </label>
        <div className="filters-total"><b>{pkr(total)}</b> overdue across {shown.length} {shown.length === 1 ? 'account' : 'accounts'}</div>
      </div>
      <p className="notice">Balances come from fee records and verified payments only. A parent saying they paid does not change the status. Priority = amount, days overdue and reminders already opened in WhatsApp.</p>
      {shown.length === 0 ? <div className="card body-text muted">No overdue accounts here.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '20%' }}>Student</th><th style={{ width: '20%' }}>Due (PKR)</th><th style={{ width: '10%' }}>Days overdue</th><th style={{ width: '10%' }}>Reminders</th><th style={{ width: '13%' }}>Priority</th><th style={{ width: '27%' }}>Action</th></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.name}</b><small>Class {a.class}-{a.section} · {a.guardian.name}</small></td>
                  <td><b>{a.balance.toLocaleString('en-US')}</b><small>{a.detail}</small></td>
                  <td data-label="Days overdue">{a.days}</td>
                  <td data-label="Reminders">{a.reminders}</td>
                  <td className="cell-wide"><Chip tone={TONES[a.level]}>{a.level}</Chip></td>
                  <td className="cell-wide">
                    <div className="row-actions">
                      <button type="button" className="btn btn-secondary btn-row" onClick={() => setOpen({ id: a.id, view: 'draft' })}>{buttonText(a.level)}</button>
                      <button type="button" className="btn-link" onClick={() => setOpen({ id: a.id, view: 'payment' })}>Record payment</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {chosen && open?.view === 'draft' && <DraftCard key={`${chosen.id}-${chosen.level}`} account={chosen} waiting={waiting.includes(chosen.id)} />}
      {chosen && open?.view === 'payment' && <PaymentCard key={chosen.id} account={chosen} today={today} onDone={() => setOpen(null)} />}
    </>
  )
}

function DraftCard({ account: a, waiting }: { account: Account; waiting: boolean }) {
  const [pending, start] = useTransition()
  const [result, setResult] = useState<Result | null>(null)
  const sent = waiting || result?.ok
  const label = a.level === 'Escalate' ? 'Send to principal for review' : 'Send to approval queue'
  return (
    <section className="card card-open" aria-label={`${a.draft.action} for ${a.name}`}>
      <div className="card-head"><h2 className="label">{a.draft.action} · {a.name} ({a.class}-{a.section})</h2><Chip tone="amber">Draft · needs approval</Chip></div>
      <p className="small"><b>Why this priority:</b> {a.why}</p>
      <p className="draft draft-large" dir="auto">{a.draft.text}</p>
      {result && !result.ok && <p className="notice notice-red" role="alert">{result.error}</p>}
      <div className="button-row"><button type="button" className="btn btn-primary" disabled={pending || sent} onClick={() => start(async () => setResult(await sendDraft(a.id)))}>{sent ? 'In approval queue' : pending ? 'Sending…' : label}</button>
        {a.level === 'Check receipt' && <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => start(async () => { const done = await noPaymentFound(a.id).catch((): Result => ({ ok: false, error: 'That did not save. Check your internet and try again.' })); if (!done.ok) setResult(done) })}>No payment found</button>}
        {a.level !== 'Escalate' && <Link className="btn btn-secondary" href={`/admin/calls?student=${a.id}&reason=fee`}>Phone the parent instead</Link>}
      </div>
    </section>
  )
}

function PaymentCard({ account: a, today, onDone }: { account: Account; today: string; onDone: () => void }) {
  const [fee, setFee] = useState(a.months[0].id)
  const [amount, setAmount] = useState(String(a.months[0].balance))
  const [result, action, pending] = useActionState(async (before: Result | null, form: FormData) => {
    const next = await recordPayment(before, form)
    if (next.ok) onDone()
    return next
  }, null)
  const [reference, setReference] = useState(''), [paidOn, setPaidOn] = useState(today)
  return (
    <section className="card card-open" aria-label={`Record a payment for ${a.name}`}>
      <div className="card-head"><h2 className="label">Record payment · {a.name} ({a.class}-{a.section})</h2><Chip tone="teal">{pkr(a.balance)} owed</Chip></div>
      <p className="small">Save this only after you have checked the bank record or the stamped challan. The parent’s fee card updates straight away.</p>
      <form action={action} className="form-row">
        <label className="field">Month
          <select className="input" name="fee" value={fee} onChange={(e) => { setFee(e.target.value); setAmount(String(a.months.find((m) => m.id === e.target.value)!.balance)) }}>
            {a.months.map((m) => <option key={m.id} value={m.id}>{m.label} · {pkr(m.balance)}</option>)}
          </select>
        </label>
        <label className="field">Amount (PKR)<input className="input" name="amount" inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field">Paid on<input className="input" type="date" name="paid_on" required max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></label>
        <label className="field">Receipt or challan number<input className="input" name="reference" required maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
        <button className="btn btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save verified payment'}</button>
      </form>
      {result && !result.ok && <p className="notice notice-red" role="alert">{result.error}</p>}
    </section>
  )
}
