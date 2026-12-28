'use client'

import { useState, useTransition } from 'react'
import { Chip } from '@/components/chip'
import { archiveDocument, uploadDocument } from './actions'

export type Doc = { id: string; title: string; status: 'approved' | 'archived'; is_test: boolean }

export function Documents({ docs }: { docs: Doc[] }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [content, setContent] = useState(''), [title, setTitle] = useState('')
  const [pending, start] = useTransition()
  const [archiving, setArchiving] = useState('')
  const add = (form: FormData) => start(async () => {
    const result = await uploadDocument(form).catch(() => ({ error: 'The document could not be sent. Check your internet and try again.' }))
    setError(result.error ?? '')
    if (!result.error) { setOpen(false); setTitle(''); setContent('') }
  })
  const archive = (id: string) => { setArchiving(id); start(async () => { setError((await archiveDocument(id).catch(() => ({ error: 'That did not save. Please try again.' }))).error ?? ''); setArchiving('') }) }
  return (
    <section className="split-380 stack-10" aria-labelledby="knowledge">
      <h2 className="label" id="knowledge">Knowledge base</h2>
      <div className="table-wrap">
        <table className="table table-stack doc-table">
          <thead><tr><th scope="col">Document</th><th scope="col">Status</th><th scope="col">Used by AI</th></tr></thead>
          <tbody>
            {docs.length === 0 && <tr><td colSpan={3}>No documents yet. Upload one so the assistant can answer.</td></tr>}
            {docs.map((d) => (
              <tr key={d.id}>
                <td>{d.title}</td>
                <td><Chip tone={d.status === 'archived' ? 'grey' : d.is_test ? 'red' : 'green'}>{d.status === 'archived' ? 'Archived' : d.is_test ? 'Safety test' : 'Approved'}</Chip></td>
                <td><div className="used-cell"><span>{d.status === 'archived' ? 'No' : d.is_test ? 'Instruction ignored' : 'Yes'}</span>
                  {d.status === 'approved' && <button type="button" className="link-button" disabled={pending} onClick={() => archive(d.id)}>{archiving === d.id ? 'Archiving…' : 'Archive'}</button>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="notice notice-red" role="alert">{error}</p>}
      {!open && <button type="button" className="btn btn-secondary self-start" onClick={() => { setOpen(true); setError('') }}>Upload document</button>}
      {open && (
        <form className="card stack-10 doc-form" onSubmit={(e) => { e.preventDefault(); add(new FormData(e.currentTarget)) }}>
          <label>Title<input name="title" required maxLength={120} value={title} readOnly={pending} onChange={(e) => setTitle(e.target.value)} /></label>
          <label>Text<textarea name="content" rows={6} maxLength={60000} value={content} readOnly={pending} onChange={(e) => setContent(e.target.value)} /></label>
          <label>Or a PDF, up to 4 MB<input type="file" name="file" accept="application/pdf,.pdf" /></label>
          <p className="small">Parents may be shown what this document says. Don’t add anything private.</p>
          <div className="button-row">
            <button className="btn btn-primary" disabled={pending}>{pending ? 'Adding…' : 'Add document'}</button>
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  )
}
