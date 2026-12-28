'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { addDays, dayInKarachi } from '@/lib/dates'
import { normalisePhone } from '@/lib/finance/import'
import { serviceClient } from '@/lib/supabase/admin'

export type Result = { error?: string }
export type EnquiryForm = { guardian: string; phone: string; child: string; cls: string; note: string }
const TRY_AGAIN = 'That did not save. Nothing was changed. Please try again.'
const TASK_DAYS = 2

async function change(name: string, args: Record<string, unknown>): Promise<{ data?: unknown; error?: string }> {
  const admin = await requireRole('admin')
  const { data, error } = await serviceClient().rpc(name, { p_school: admin.school_id, p_actor: admin.id, ...args })
  if (error) { console.error(`[admissions] ${name} failed:`, error.code); return { error: TRY_AGAIN } }
  revalidatePath('/admin', 'layout')
  return { data }
}

export async function addEnquiry(form: EnquiryForm): Promise<Result> {
  const [guardian, child, note] = [form.guardian, form.child, form.note].map((text) => String(text ?? '').replace(/\s+/g, ' ').trim())
  const phone = normalisePhone(String(form.phone ?? ''))
  if (!guardian || !child || guardian.length > 80 || child.length > 80) return { error: 'Enter the guardian’s name and the child’s name, up to 80 letters each.' }
  if (!phone) return { error: 'Enter a Pakistani mobile phone number, such as 0300 1234567.' }
  if (!/^[3-8]$/.test(form.cls)) return { error: 'Choose a class from 3 to 8.' }
  if (note.length > 300) return { error: 'The notes can have up to 300 letters.' }
  const { error } = await change('add_enquiry', { p_guardian: guardian, p_phone: phone, p_child: child, p_class: form.cls, p_note: note })
  return error ? { error } : {}
}

export async function sendFollowUp(id: string): Promise<Result> {
  const { data, error } = await change('send_follow_up', { p_enquiry: id })
  return error ? { error } : data ? {} : { error: 'A follow-up for this enquiry already waits in Approvals.' }
}

export async function addTask(id: string): Promise<Result> {
  const { error } = await change('add_follow_up_task', { p_enquiry: id, p_due: addDays(dayInKarachi(new Date()), TASK_DAYS) })
  return error ? { error } : {}
}

export async function setStatus(id: string, status: string): Promise<Result> {
  if (!['new', 'contacted', 'visit', 'closed'].includes(status)) return { error: 'Choose a status.' }
  const { error } = await change('set_enquiry_status', { p_enquiry: id, p_status: status })
  return error ? { error } : {}
}
