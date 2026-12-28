'use client'

import './globals.css'
import { PageError } from '@/components/states'

/** Shown when even the outer page can't load, so it brings its own html and body. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return <html lang="en"><body><main className="center-page"><PageError retry={reset} /></main></body></html>
}
