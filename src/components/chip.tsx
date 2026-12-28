import type { ReactNode } from 'react'

export type Tone = 'green' | 'amber' | 'red' | 'grey' | 'teal' | 'solid-red'

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{children}</span>
}
