'use client'

import { useActionState } from 'react'
import { importFeeList, type ImportResult } from './actions'

export function ImportList() {
  const [result, action, pending] = useActionState<ImportResult, FormData>(importFeeList, {})
  const rows = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`
  return (
    <section className="card stack-12">
      <h2 className="label">Import a fee list</h2>
      <p className="small">Good rows are saved. Rows with a mistake are skipped and listed here with the reason. Importing the same file again does not create duplicates.</p>
      <form action={action} className="form-row">
        <label className="field">Fee list (CSV file)<input className="input input-file" type="file" name="file" accept=".csv,text/csv" required /></label>
        <button className="btn btn-primary" disabled={pending}>{pending ? 'Importing…' : 'Import fee list'}</button>
      </form>
      {result.error && <p className="notice notice-red" role="alert">{result.error}</p>}
      {result.saved !== undefined && (
        <div className="stack-12" role="status">
          <p className="body-text"><b>{rows(result.saved)} saved</b>{!!result.newStudents && <> · {result.newStudents} new {result.newStudents === 1 ? 'student' : 'students'}</>}</p>
          {!!result.skipped?.length && (
            <div className="notice notice-amber">
              <b>{rows(result.skipped.length)} skipped</b>
              <ul>{result.skipped.map((s) => <li key={s.line}>Line {s.line}: {s.reasons.join('; ')}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
