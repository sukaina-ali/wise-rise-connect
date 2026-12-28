'use server'

import { revalidatePath } from 'next/cache'
import { sendForApproval } from '@/lib/approvals'
import { requireRole } from '@/lib/auth'
import { dayInKarachi } from '@/lib/dates'
import { overdueAccounts } from '@/lib/finance/accounts'
import { readFeeList, type SkippedRow } from '@/lib/finance/import'
import { pkr } from '@/lib/finance/rules'
import { serviceClient } from '@/lib/supabase/admin'

export type Result = { ok: true } | { ok: false; error: string }
const TRY_AGAIN = 'That did not save. Nothing was changed. Please try again.'

export async function sendDraft(studentId: string): Promise<Result> {
  const admin = await requireRole('admin')
  try {
    // Worked out again here, so the queue always holds today's amount and not whatever the page was showing.
    const [a] = await overdueAccounts(admin.school_id, dayInKarachi(new Date()), studentId)
    if (!a) return { ok: false, error: 'This account is no longer overdue.' }
    const { action, kind, text } = a.draft
    await sendForApproval(admin, {
      department: 'Finance', action, record: `${a.name}, Class ${a.class}-${a.section}, ${pkr(a.balance)}`, subjectType: 'fee_account', subjectId: a.id, draft: text, reason: a.why,
      payload: kind === 'escalation' ? { balance: a.balance } : { balance: a.balance, message: { kind, guardian_id: a.guardian.id, student_id: a.id } },
    })
    revalidatePath('/admin', 'layout')
    return { ok: true }
  } catch (error) {
    console.error('[finance] draft failed:', (error as Error).message)
    return { ok: false, error: TRY_AGAIN }
  }
}

/** The office looked and found no payment, so the account is followed up as before. No balance changes. */
export async function noPaymentFound(studentId: string): Promise<Result> {
  const admin = await requireRole('admin')
  const { data, error } = await serviceClient().rpc('close_claims', { p_school: admin.school_id, p_actor: admin.id, p_student: studentId })
  if (error) { console.error('[finance] claim not closed:', error.code); return { ok: false, error: TRY_AGAIN } }
  revalidatePath('/admin', 'layout')
  return data ? { ok: true } : { ok: false, error: 'This was already answered. Please reload the page.' }
}

export async function recordPayment(_: Result | null, form: FormData): Promise<Result> {
  const admin = await requireRole('admin')
  const amount = Number(form.get('amount')), paidOn = String(form.get('paid_on')), reference = String(form.get('reference') ?? '').trim().slice(0, 80)
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Enter the amount in whole rupees.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > dayInKarachi(new Date())) return { ok: false, error: 'Choose the day it was paid. It can’t be in the future.' }
  if (!reference) return { ok: false, error: 'Enter the receipt or challan number.' }
  const { error } = await serviceClient().rpc('record_payment', {
    p_school: admin.school_id, p_actor: admin.id, p_fee: String(form.get('fee')), p_amount: amount, p_paid_on: paidOn, p_reference: reference,
  })
  if (error) {
    if (error.code === '23505') return { ok: false, error: 'A payment with this receipt number is already recorded for this month.' }
    if (error.message.includes('more than is owed')) return { ok: false, error: 'This is more than is owed for this month.' }
    console.error('[finance] payment failed:', error.code)
    return { ok: false, error: TRY_AGAIN }
  }
  revalidatePath('/admin', 'layout')
  return { ok: true }
}

export type ImportResult = { error?: string; saved?: number; newStudents?: number; skipped?: SkippedRow[] }

export async function importFeeList(_: ImportResult, form: FormData): Promise<ImportResult> {
  const admin = await requireRole('admin')
  const file = form.get('file')
  if (!(file instanceof File) || !file.size) return { error: 'Choose a CSV file first.' }
  if (file.size > 900_000) return { error: 'This file is too big. Please split it.' }
  let list
  try {
    list = readFeeList(await file.text())
  } catch (error) {
    return { error: (error as Error).message }
  }
  const { data, error } = await serviceClient().rpc('import_fee_rows', {
    p_school: admin.school_id, p_actor: admin.id, p_rows: list.rows, p_skipped: list.skipped.length,
  })
  if (error) {
    console.error('[finance] import failed:', error.code)
    return { error: TRY_AGAIN }
  }
  const late = (data.skipped as { line: number; reason: string }[]).map((s) => ({ line: s.line, reasons: [s.reason] }))
  revalidatePath('/admin', 'layout')
  return { saved: data.saved, newStudents: data.new_students, skipped: [...list.skipped, ...late].sort((a, b) => a.line - b.line) }
}
