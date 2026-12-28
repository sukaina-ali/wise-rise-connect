'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

const TABS = [['/parent', 'Home'], ['/parent/ask', 'Ask'], ['/parent/results', 'Results'], ['/parent/meetings', 'Meetings'], ['/parent/calls', 'Calls']]

export function ParentTabs() {
  const path = usePathname(), child = useSearchParams().get('child')
  return (
    <nav className="parent-tabs" aria-label="Parent app">
      {TABS.map(([href, label]) => <Link key={href} href={child ? `${href}?child=${child}` : href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}
    </nav>
  )
}
