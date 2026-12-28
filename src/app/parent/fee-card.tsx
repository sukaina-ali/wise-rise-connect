'use client'

import { useState, useTransition } from 'react'
import type { FeeCard as Card } from '@/lib/finance/parent-card'
import { sayPaid } from './actions'

export function FeeCard({ card }: { card: Card }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  return (
    <section className={`fee-card fee-${card.tone}`}>
      <h2>{card.title}</h2>
      {card.lines.map((line) => <strong key={line}>{line}</strong>)}
      {card.notes.map((note) => <p key={note}>{note}</p>)}
      {card.checking && <p><b>The school is checking your payment.</b> This card changes once it is verified.</p>}
      {error && <p role="alert">{error}</p>}
      {card.claimable.length > 0 && (
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => start(async () => setError((await sayPaid(card.claimable)).error ?? ''))}>
          {pending ? 'Telling the school…' : 'I have paid'}
        </button>
      )}
    </section>
  )
}
