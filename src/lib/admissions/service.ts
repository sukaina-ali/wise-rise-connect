import 'server-only'
import { limitedAsk } from '../calls/service'
import { serviceClient } from '../supabase/admin'
import { FollowUpError, writeFollowUp } from './follow-up'

/** Writes a follow-up from the approved admissions document and keeps the checked words on the server. */
export async function draftFollowUp(admin: { id: string; school_id: string }, id: string) {
  const db = serviceClient()
  const [enquiry, document, waiting] = await Promise.all([
    db.from('enquiries').select('guardian_name,child_name,class,note,status,draft,draft_source').eq('school_id', admin.school_id).eq('id', id).maybeSingle(),
    db.from('documents').select('title,content').eq('school_id', admin.school_id).eq('status', 'approved').eq('is_test', false).ilike('title', '%admission%').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('approvals').select('id').eq('school_id', admin.school_id).eq('subject_type', 'enquiry').eq('subject_id', id).eq('status', 'pending').maybeSingle(),
  ])
  if (enquiry.error || document.error || waiting.error) throw new Error('Could not read the enquiry')
  const e = enquiry.data
  if (!e) throw new FollowUpError('This enquiry was not found. Please reload the page.')
  // While a draft waits in Approvals, the screen shows those words and no new ones are written.
  if (waiting.data) return { text: e.draft as string, source: e.draft_source as string }
  if (e.status === 'closed') throw new FollowUpError('This enquiry is closed. Change its status to write a follow-up.')
  if (!document.data) throw new FollowUpError('There is no approved admissions document. Add one in Parent communication, with “Admissions” in its title.')
  const text = await writeFollowUp({ guardian: e.guardian_name, child: e.child_name, cls: e.class, note: e.note }, document.data, limitedAsk(admin.id))
  const { error } = await db.rpc('save_follow_up', { p_school: admin.school_id, p_enquiry: id, p_draft: text, p_source: document.data.title })
  if (error) throw new Error(`Could not save the follow-up: ${error.code}`)
  return { text, source: document.data.title as string }
}
