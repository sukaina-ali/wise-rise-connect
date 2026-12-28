import { describe, expect, it } from 'vitest'
import { feeState, overdueAccount, priority, type Fee } from '@/lib/finance/rules'

const fee = (month: string, payments: Fee['payments'] = [], id = month): Fee =>
  ({ id, month: `${month}-01`, amount_due: 8500, late_fee: 500, due_date: `${month}-05`, payments })
const pay = (amount: number, paid_on: string) => ({ amount, paid_on })

describe('one month of fees', () => {
  it('is due, with no late fee, up to and including the 5th', () => {
    expect(feeState(fee('2026-12'), '2026-12-05')).toMatchObject({ status: 'due', balance: 8500, lateFee: 0, daysOverdue: 0 })
  })
  it('is overdue with a PKR 500 late fee from the 6th', () => {
    expect(feeState(fee('2026-12'), '2026-12-06')).toMatchObject({ status: 'overdue', balance: 9000, lateFee: 500, daysOverdue: 1 })
  })
  it('is paid, with no late fee, when paid in full on time', () => {
    expect(feeState(fee('2026-12', [pay(8500, '2026-12-05')]), '2026-12-28')).toMatchObject({ status: 'paid', balance: 0, lateFee: 0 })
  })
  it('still owes the late fee when the month is paid late without it', () => {
    expect(feeState(fee('2026-12', [pay(8500, '2026-12-10')]), '2026-12-28')).toMatchObject({ status: 'overdue', balance: 500 })
    expect(feeState(fee('2026-12', [pay(9000, '2026-12-10')]), '2026-12-28')).toMatchObject({ status: 'paid', balance: 0 })
  })
  it('charges the late fee when only part was paid on time', () => {
    expect(feeState(fee('2026-12', [pay(5000, '2026-12-03')]), '2026-12-28')).toMatchObject({ status: 'overdue', balance: 4000 })
  })
})

describe('an account', () => {
  it('adds up the overdue months and counts days from the oldest', () => {
    const fees = [fee('2026-10'), fee('2026-11', [pay(8500, '2026-11-01')]), fee('2026-12'), fee('2027-01')]
    expect(overdueAccount(fees, '2026-12-28')).toMatchObject({ balance: 18000, days: 84, months: [{ id: '2026-10' }, { id: '2026-12' }] })
  })
  it('is null when nothing is overdue', () => {
    expect(overdueAccount([fee('2026-12')], '2026-12-04')).toBeNull()
  })
})

describe('priority', () => {
  const base = { balance: 7500, days: 5, reminders: 0, openClaim: false }
  const level = (change: Partial<typeof base>) => priority({ ...base, ...change }).level

  it('asks for the receipt whenever the parent says they paid', () => {
    expect(level({ days: 90, reminders: 5, openClaim: true })).toBe('Check receipt')
  })
  it('escalates after 60 days or 3 reminders', () => {
    expect([level({ days: 60 }), level({ days: 61 }), level({ reminders: 3 })]).toEqual(['High', 'Escalate', 'Escalate'])
  })
  it('is high after 30 days, 2 reminders, or from PKR 15,000', () => {
    expect([level({ days: 30 }), level({ days: 31 }), level({ reminders: 2 }), level({ balance: 15000 })]).toEqual(['Medium', 'High', 'High', 'High'])
  })
  it('is medium after 14 days, 1 reminder, or from PKR 9,000', () => {
    expect([level({ days: 14 }), level({ days: 15 }), level({ reminders: 1 }), level({ balance: 9000 })]).toEqual(['Low', 'Medium', 'Medium', 'Medium'])
  })
  it('explains itself in plain words', () => {
    expect(priority({ balance: 27000, days: 84, reminders: 3, openClaim: false }).why).toBe('84 days overdue, PKR 27,000 owed and 3 reminders opened in WhatsApp.')
    expect(priority({ ...base, days: 1, reminders: 1 }).why).toBe('1 day overdue, PKR 7,500 owed and 1 reminder opened in WhatsApp.')
    expect(priority(base).why).toBe('5 days overdue, PKR 7,500 owed and no reminder yet.')
    expect(priority({ ...base, openClaim: true }).why).toContain('no verified payment')
  })
})
