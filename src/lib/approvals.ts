import 'server-only'
import type { Profile } from './auth'
import { serviceClient } from './supabase/admin'

export type NewApproval = {
  department: string; action: string; record: string; subjectType: string; subjectId: string; draft: string; reason: string
  payload?: { message?: { kind: string; guardian_id: string; student_id: string } } & Record<string, unknown>
}

/** Puts a draft in the queue. False means this record already has a draft waiting. */
export async function sendForApproval(admin: Profile, a: NewApproval) {
  const { data, error } = await serviceClient().rpc('create_approval', {
    p_school: admin.school_id, p_actor: admin.id, p_department: a.department, p_action: a.action, p_record: a.record,
    p_subject_type: a.subjectType, p_subject: a.subjectId, p_draft: a.draft, p_reason: a.reason, p_payload: a.payload ?? {},
  })
  if (error) throw new Error(`Could not save the draft: ${error.message}`)
  return data !== null
}
