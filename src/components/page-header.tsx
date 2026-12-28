import { SignOut } from './sign-out'

export function PageHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="title">{title}</h1>
        <p>{sub}</p>
      </div>
      <SignOut />
    </header>
  )
}
