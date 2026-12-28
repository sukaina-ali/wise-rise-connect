import type { ReactNode } from 'react'
import { hoursOverride } from '@/lib/calls/service'

/** Shown at once, before the page's records have loaded. */
export default function CallsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {hoursOverride() && <p className="notice notice-amber">Calling hours are switched off for testing. Normally calls are allowed only from 9 am to 9 pm.</p>}
      {children}
    </>
  )
}
