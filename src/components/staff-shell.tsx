'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type ReactNode } from 'react'

export type NavGroup = { heading: string; links: { href: string; label: string; badge?: number }[] }

export function StaffShell({ app, groups, foot, children }: { app: string; groups: NavGroup[]; foot: ReactNode; children: ReactNode }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  return (
    <div className="staff">
      <nav aria-label="Main" className={open ? 'side side-open' : 'side'}>
        <div className="side-top">
          <div className="logo logo-side" aria-hidden="true">WR</div>
          <div className="side-name">Wise and Rise<br />{app}</div>
          <button type="button" className="side-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
        </div>
        <div className="side-links">
          {groups.map((group) => (
            <div key={group.heading} className="side-group">
              <div className="side-heading">{group.heading}</div>
              {group.links.map((link) => (
                <Link key={link.href} href={link.href} className="side-link" onClick={() => setOpen(false)}
                  aria-current={path === link.href ? 'page' : undefined}>
                  {link.label}
                  {!!link.badge && <span>{link.badge}</span>}
                </Link>
              ))}
            </div>
          ))}
          <div className="side-foot">{foot}</div>
        </div>
      </nav>
      <main className="staff-main">{children}</main>
    </div>
  )
}
