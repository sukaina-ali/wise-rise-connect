import { describe, expect, it } from 'vitest'
import { buildDemoData } from '@/lib/demo/seed'

const ids = { admin: 'admin-id', parent: 'parent-id' }

describe.each(['2026-12-28', '2027-01-03', '2027-03-31'])('demo data built on %s', (today) => {
  const data = buildDemoData({ today, ids })
  const student = (name: string) => data.students.find((s) => s.name === name)!
  const paid = (feeId: string) => data.payments.filter((p) => p.fee_id === feeId).reduce((sum, p) => sum + p.amount, 0)
  const unpaid = data.fees.filter((f) => paid(f.id) < f.amount_due)

  it('has six students in each section of classes 3 to 8, all with different names', () => {
    expect(data.students).toHaveLength(108)
    expect(new Set(data.students.map((s) => s.name)).size).toBe(108)
    for (const cls of ['3', '4', '5', '6', '7', '8']) for (const section of ['A', 'B', 'C']) {
      expect(data.students.filter((s) => s.class === cls && s.section === section).map((s) => s.roll_no)).toEqual(['01', '02', '03', '04', '05', '06'])
    }
  })
  it('shows class 5-B as in the design', () => {
    expect(data.students.filter((s) => s.class === '5' && s.section === 'B').map((s) => s.name))
      .toEqual(['Ali Raza', 'Saad Qureshi', 'Areeba Khan', 'Daniyal Butt', 'Ayesha Malik', 'Hassan Ali'])
  })
  it('links Ali and Sara to the demo parent', () => {
    expect(student('Ali Raza').family_id).toBe(student('Sara Raza').family_id)
    expect(student('Sara Raza')).toMatchObject({ class: '3', section: 'A' })
    expect(data.guardians.filter((g) => g.profile_id === 'parent-id').map((g) => g.family_id)).toEqual([student('Ali Raza').family_id])
  })
  it('has the six overdue accounts from the design, and Sara is paid', () => {
    const months = (name: string) => unpaid.filter((f) => f.student_id === student(name).id).length
    expect(['Maryam Iqbal', 'Hamza Siddiqui', 'Ali Raza', 'Zainab Shah', 'Usman Tariq', 'Bilal Ahmed'].map(months)).toEqual([3, 2, 1, 1, 1, 1])
    expect(unpaid).toHaveLength(9)
    expect(unpaid.every((f) => f.due_date < today)).toBe(true)
  })
  it('uses fake phone numbers, at most two guardians, and no repeated ids', () => {
    expect(data.guardians.every((g) => /^\+92399\d{7}$/.test(g.phone_e164))).toBe(true)
    expect(new Set(data.guardians.map((g) => g.phone_e164)).size).toBe(data.guardians.length)
    for (const f of data.families) {
      const n = data.guardians.filter((g) => g.family_id === f.id).length
      expect(n === 1 || n === 2).toBe(true)
    }
    const all = Object.values(data).flat().map((row) => row.id)
    expect(new Set(all).size).toBe(all.length)
  })
  it('never dates anything in the future, and gives every row in a table the same columns', () => {
    const end = `${today}T23:59:59+05:00`
    expect(data.audit_log.every((a) => Date.parse(a.created_at) <= Date.parse(end))).toBe(true)
    expect(data.payments.every((p) => Date.parse(p.verified_at) <= Date.parse(end))).toBe(true)
    for (const rows of Object.values(data)) expect(new Set(rows.map((r) => Object.keys(r).sort().join())).size).toBe(1)
  })
})
