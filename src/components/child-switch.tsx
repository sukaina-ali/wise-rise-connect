import Link from 'next/link'

export type Child = { id: string; name: string; class: string; section: string }

export function ChildSwitch({ items, selected, path }: { items: Child[]; selected: string | null; path: string }) {
  return (
    <nav className="child-switch" aria-label="Choose a child">
      <Link href={path} aria-current={selected ? undefined : 'true'}>All</Link>
      {items.map((c) => (
        <Link key={c.id} href={`${path}?child=${c.id}`} aria-current={selected === c.id ? 'true' : undefined}>
          {c.name.split(' ')[0]} · {c.class}-{c.section}
        </Link>
      ))}
    </nav>
  )
}
