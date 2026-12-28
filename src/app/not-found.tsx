import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="center-page">
      <div className="card login-card">
        <div className="logo logo-login" aria-hidden="true">WR</div>
        <h1 className="title">Page not found</h1>
        <p className="login-intro">This address does not lead anywhere.</p>
        <Link className="btn btn-primary" href="/">Go to the start page</Link>
      </div>
    </main>
  )
}
