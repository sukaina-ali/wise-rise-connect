'use client'

import { PageError } from '@/components/states'

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="center-page"><PageError retry={reset} /></main>
}
