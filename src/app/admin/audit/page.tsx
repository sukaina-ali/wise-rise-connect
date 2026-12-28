import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { formatWhen } from '@/lib/dates'
import { userClient } from '@/lib/supabase/server'

const SIZE = 50

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole('admin')
  const page = Math.max(1, Math.min(10_000, Number.parseInt((await searchParams).page ?? '1') || 1))
  const supabase = await userClient()
  const { data, error } = await supabase.from('audit_log').select('id,department,text,created_at')
    .order('created_at', { ascending: false }).order('id').range((page - 1) * SIZE, page * SIZE)
  if (error) throw new Error('Could not read the audit log')
  return (
    <>
      <PageHeader title="Audit log" sub="Every approval and important change" />
      {data.length === 0 ? <div className="card body-text muted">Nothing recorded here.</div> : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th style={{ width: '18%' }}>When</th><th style={{ width: '22%' }}>Department</th><th style={{ width: '60%' }}>What happened</th></tr></thead>
            <tbody>{data.slice(0, SIZE).map((a) => <tr key={a.id}><td className="muted">{formatWhen(a.created_at)}</td><td>{a.department}</td><td className="cell-wide">{a.text}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <div className="button-row">
        {page > 1 && <Link className="btn btn-secondary" href={`/admin/audit?page=${page - 1}`}>Newer</Link>}
        {data.length > SIZE && <Link className="btn btn-secondary" href={`/admin/audit?page=${page + 1}`}>Older</Link>}
      </div>
    </>
  )
}
