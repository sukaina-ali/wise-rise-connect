import 'server-only'
import { dayInKarachi } from '../dates'
import { fetchAll } from '../supabase/fetch-all'
import { serviceClient } from '../supabase/admin'
import { feeMessage, monthName } from './messages'
import { LEVELS, overdueAccount, pkr, priority, type Fee, type PriorityLevel } from './rules'

type Guardian = { id: string; name: string; phone_e164: string; language: 'ur' | 'en'; profile_id: string | null }
type StudentRow = {
  id: string; name: string; class: string; section: string
  families: { guardians: Guardian[] }
  fees: (Fee & { payment_claims: { closed_at: string | null }[] })[]
  messages: { created_at: string }[]
}
export type Draft = { action: string; kind: 'fee_reminder' | 'receipt_request' | 'escalation'; text: string }
export type Account = {
  id: string; name: string; class: string; section: string; guardian: { id: string; name: string }
  balance: number; detail: string; days: number; reminders: number; level: PriorityLevel; why: string
  months: { id: string; label: string; balance: number }[]; draft: Draft
}

/** The person to contact: whoever uses the app, or the first phone number on file. */
export function mainGuardian<T extends { profile_id: string | null; phone_e164: string }>(guardians: T[]) {
  return [...guardians].sort((a, b) => Number(!!b.profile_id) - Number(!!a.profile_id) || a.phone_e164.localeCompare(b.phone_e164))[0]
}

const short = (month: string) => monthName(month).slice(0, 3)

/** Every overdue account in one school, most urgent first. Check the person is an admin of this school before calling. */
export async function overdueAccounts(school: string, today: string, studentId?: string): Promise<Account[]> {
  const db = serviceClient()
  const students = await fetchAll<StudentRow>((from, to) => {
    let query = db.from('students')
      .select('id,name,class,section,families(guardians(id,name,phone_e164,language,profile_id)),fees(id,month,amount_due,late_fee,due_date,payments(amount,paid_on),payment_claims(closed_at)),messages(created_at)')
      .eq('school_id', school).eq('messages.kind', 'fee_reminder').not('messages.opened_at', 'is', null)
    if (studentId) query = query.eq('id', studentId)
    return query.order('id').range(from, to).overrideTypes<StudentRow[], { merge: false }>()
  })

  const accounts = students.flatMap((s): Account[] => {
    const account = overdueAccount(s.fees, today)
    const guardian = mainGuardian(s.families.guardians)
    if (!account || !guardian) return []
    const { months, balance, days } = account
    const oldest = s.fees.find((f) => f.id === months[0].id)!.due_date
    const reminders = s.messages.filter((m) => dayInKarachi(new Date(m.created_at)) > oldest).length
    const openClaim = months.some((m) => s.fees.find((f) => f.id === m.id)!.payment_claims.some((c) => !c.closed_at))
    const { level, why } = priority({ balance, days, reminders, openClaim })
    const first = months[0], last = months[months.length - 1]
    const detail = months.length > 1
      ? `${short(first.month)}–${short(last.month)} fees, ${months.length} months`
      : `${short(first.month)} fee ${first.amount.toLocaleString('en-US')} + late fee ${first.lateFee}${first.paid ? `, ${first.paid.toLocaleString('en-US')} paid` : ''}`
    const facts = { guardian: guardian.name, student: s.name, class: s.class, section: s.section, balance, months: months.map((m) => m.month) }
    const draft: Draft = level === 'Escalate'
      ? { action: 'Escalation to the principal', kind: 'escalation', text: `No reminder drafted. ${s.name}’s account is ${days} days overdue, with ${pkr(balance)} owed after ${reminders} ${reminders === 1 ? 'reminder' : 'reminders'}. It goes to the principal, who decides what happens next, including any concession or instalment plan.` }
      : level === 'Check receipt'
        ? { action: 'Receipt request', kind: 'receipt_request', text: feeMessage('receipt', guardian.language, facts) }
        : { action: 'Fee reminder', kind: 'fee_reminder', text: feeMessage('reminder', guardian.language, facts) }
    return [{
      id: s.id, name: s.name, class: s.class, section: s.section, guardian: { id: guardian.id, name: guardian.name }, balance, detail, days, reminders, level, why,
      months: months.map((m) => ({ id: m.id, label: `${monthName(m.month)} ${m.month.slice(0, 4)}`, balance: m.balance })), draft,
    }]
  })
  return accounts.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.balance - a.balance || a.name.localeCompare(b.name))
}
