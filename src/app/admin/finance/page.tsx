import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { overdueAccounts } from '@/lib/finance/accounts'
import { userClient } from '@/lib/supabase/server'
import { FinanceTable } from './finance-table'
import { ImportList } from './import-list'

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ class?: string; section?: string }> }) {
  const admin = await requireRole('admin')
  const today = dayInKarachi(new Date())
  const supabase = await userClient()
  const [accounts, waiting, query] = await Promise.all([
    overdueAccounts(admin.school_id, today),
    supabase.from('approvals').select('subject_id').eq('status', 'pending').eq('subject_type', 'fee_account'),
    searchParams,
  ])
  if (waiting.error) throw new Error('Could not read the approval queue')
  return (
    <>
      <PageHeader title="Finance" sub="Overdue fee accounts, ranked for follow-up" />
      <FinanceTable key={`${query.class}-${query.section}`} accounts={accounts} waiting={waiting.data.map((w) => w.subject_id)} today={today} startClass={query.class ?? 'all'} startSection={query.section ?? 'all'} />
      <ImportList />
    </>
  )
}
