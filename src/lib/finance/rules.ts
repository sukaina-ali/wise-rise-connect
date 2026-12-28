export type Fee = { id: string; month: string; amount_due: number; late_fee: number; due_date: string; payments: { amount: number; paid_on: string }[] }
export type FeeState = { id: string; month: string; amount: number; paid: number; lateFee: number; balance: number; status: 'paid' | 'due' | 'overdue'; daysOverdue: number }
export type PriorityLevel = 'Check receipt' | 'Escalate' | 'High' | 'Medium' | 'Low'

export const pkr = (amount: number) => `PKR ${amount.toLocaleString('en-US')}`
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
const sum = (payments: { amount: number }[]) => payments.reduce((total, p) => total + p.amount, 0)

/** Works out one month from the fee record and verified payments. Nothing here is ever stored. */
export function feeState(fee: Fee, today: string): FeeState {
  const late = today > fee.due_date && sum(fee.payments.filter((p) => p.paid_on <= fee.due_date)) < fee.amount_due
  const lateFee = late ? fee.late_fee : 0
  const paid = sum(fee.payments)
  const balance = Math.max(0, fee.amount_due + lateFee - paid)
  const overdue = balance > 0 && today > fee.due_date
  return {
    id: fee.id, month: fee.month, amount: fee.amount_due, paid, lateFee, balance,
    status: balance === 0 ? 'paid' : overdue ? 'overdue' : 'due',
    daysOverdue: overdue ? daysBetween(fee.due_date, today) : 0,
  }
}

/** Adds up a student's overdue months. Days are counted from the oldest one. */
export function overdueAccount(fees: Fee[], today: string) {
  const months = fees.map((f) => feeState(f, today)).filter((f) => f.status === 'overdue').sort((a, b) => (a.month < b.month ? -1 : 1))
  if (!months.length) return null
  return { months, balance: months.reduce((total, m) => total + m.balance, 0), days: months[0].daysOverdue }
}

/**
 * The priority rule. The first line that fits decides:
 * 1. Check receipt: the parent says they paid, and no verified payment covers it yet.
 * 2. Escalate: more than 60 days overdue, or 3 or more reminders.
 * 3. High: more than 30 days, or 2 reminders, or PKR 15,000 or more.
 * 4. Medium: more than 14 days, or 1 reminder, or PKR 9,000 or more.
 * 5. Low: everything else.
 */
export function priority({ balance, days, reminders, openClaim }: { balance: number; days: number; reminders: number; openClaim: boolean }): { level: PriorityLevel; why: string } {
  const sent = reminders === 0 ? 'no reminder yet' : `${reminders} ${reminders === 1 ? 'reminder' : 'reminders'} opened in WhatsApp`
  const facts = `${days} ${days === 1 ? 'day' : 'days'} overdue, ${pkr(balance)} owed and ${sent}.`
  if (openClaim) return { level: 'Check receipt', why: `The parent says they paid, but there is no verified payment, so the account stays unpaid. ${facts}` }
  const level = days > 60 || reminders >= 3 ? 'Escalate'
    : days > 30 || reminders === 2 || balance >= 15_000 ? 'High'
    : days > 14 || reminders === 1 || balance >= 9_000 ? 'Medium' : 'Low'
  return { level, why: facts }
}

export const LEVELS: PriorityLevel[] = ['Escalate', 'High', 'Check receipt', 'Medium', 'Low']
