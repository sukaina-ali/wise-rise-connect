import { monthName } from './messages'
import { feeState, pkr, type Fee } from './rules'

export type ChildFees = { name: string; fees: (Fee & { claimed: boolean })[] }
export type FeeCard = { tone: 'green' | 'amber' | 'red'; title: string; lines: string[]; notes: string[]; claimable: string[]; checking: boolean }

const day = (date: string) => `${Number(date.slice(8))} ${monthName(date).slice(0, 3)}`

/** The fee card on the parent's Home. It uses the same rules as the office. Null when there are no fee records. */
export function feeCard(children: ChildFees[], today: string): FeeCard | null {
  const all = children.flatMap((c) => c.fees.map((fee) => ({ first: c.name.split(' ')[0], fee, state: feeState(fee, today) })))
  if (!all.length) return null
  const open = all.filter((x) => x.state.balance > 0).sort((a, b) => (a.state.month < b.state.month ? -1 : 1))
  const total = open.reduce((n, x) => n + x.state.balance, 0)
  const overdue = open.some((x) => x.state.status === 'overdue')
  const settled = children.flatMap((c) => {
    const latest = [...c.fees].sort((a, b) => (a.month < b.month ? 1 : -1))[0]
    if (!latest || open.some((x) => c.fees.includes(x.fee))) return []
    return [`${c.name.split(' ')[0]}: ${monthName(latest.month)} paid and verified`]
  })
  const shared = {
    claimable: open.filter((x) => !x.fee.claimed).map((x) => x.fee.id),
    checking: open.some((x) => x.fee.claimed),
  }
  if (!open.length) return { ...shared, tone: 'green', title: 'Fees paid', lines: ['Nothing due'], notes: settled }

  if (children.length > 1) {
    return {
      ...shared, tone: overdue ? 'red' : 'amber', title: `Family fees · ${pkr(total)} due`,
      lines: open.map(({ first, fee, state }) => {
        const base = state.balance - state.lateFee
        if (state.status === 'due') return `${first}: ${pkr(state.balance)} due by ${day(fee.due_date)}`
        return base > 0 && state.lateFee ? `${first}: ${pkr(base)} overdue + ${pkr(state.lateFee)} late fee` : `${first}: ${pkr(state.balance)} overdue`
      }),
      notes: settled,
    }
  }
  const lateFees = open.reduce((n, x) => n + x.state.lateFee, 0)
  return {
    ...shared, tone: overdue ? 'red' : 'amber', title: overdue ? 'Fees overdue' : 'Fees due',
    lines: open.map(({ fee, state }) => `${monthName(fee.month)} fee ${pkr(state.amount)} ${state.status === 'overdue' ? 'was' : 'is'} due ${day(fee.due_date)}`),
    notes: [lateFees ? `Late fee ${pkr(lateFees)} · total now ${pkr(total)}` : `Total ${pkr(total)}`],
  }
}
