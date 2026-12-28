'use client'

export function PageLoading() {
  return (
    <div className="stack-16" role="status" aria-label="Loading">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-row" />
      <div className="skeleton skeleton-block" />
    </div>
  )
}

export function PageError({ retry }: { retry: () => void }) {
  return (
    <div className="card stack-16" role="alert">
      <h1 className="title">This page did not load</h1>
      <p className="body-text">Nothing was changed. Check your connection and try again.</p>
      <div><button type="button" className="btn btn-primary" onClick={retry}>Try again</button></div>
    </div>
  )
}
