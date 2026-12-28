-- Admission enquiries and their follow-up tasks. Only admins can read them, and only server code writes.
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  guardian_name text not null check (length(guardian_name) between 1 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+923\d{9}$'),
  child_name text not null check (length(child_name) between 1 and 80),
  class text not null check (class in ('3', '4', '5', '6', '7', '8')),
  note text not null default '' check (length(note) <= 300),
  status text not null default 'new' check (status in ('new', 'contacted', 'visit', 'closed')), -- "Follow-up due" is worked out from the open task
  draft text,        -- the last follow-up that passed the checks
  draft_source text, -- the document it was written from
  created_at timestamptz not null default now()
);
create index on public.enquiries (school_id, created_at desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  due_on date not null,
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index one_open_task_per_enquiry on public.tasks (enquiry_id) where done_at is null;

alter table public.enquiries enable row level security;
alter table public.tasks enable row level security;
revoke all on public.enquiries, public.tasks from anon, authenticated;
grant select on public.enquiries, public.tasks to authenticated;
grant all on public.enquiries, public.tasks to service_role;
create policy "admins" on public.enquiries for select to authenticated using (school_id = (select app_private.admin_school()));
create policy "admins" on public.tasks for select to authenticated using (school_id = (select app_private.admin_school()));

create function app_private.enquiry_label(e public.enquiries) returns text language sql immutable set search_path = '' as $$
  select format('%s · %s, Class %s', e.guardian_name, e.child_name, e.class) $$;

create function public.add_enquiry(p_school uuid, p_actor uuid, p_guardian text, p_phone text, p_child text, p_class text, p_note text) returns uuid
language plpgsql set search_path = '' as $$
declare e public.enquiries;
begin
  insert into public.enquiries (school_id, guardian_name, phone_e164, child_name, class, note) values (p_school, p_guardian, p_phone, p_child, p_class, p_note) returning * into e;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Admissions', 'Enquiry recorded: ' || app_private.enquiry_label(e));
  return e.id;
end $$;

-- Called only with words that passed the checks in src/lib/admissions/follow-up.ts.
create function public.save_follow_up(p_school uuid, p_enquiry uuid, p_draft text, p_source text) returns void language plpgsql set search_path = '' as $$
begin
  update public.enquiries set draft = p_draft, draft_source = p_source where id = p_enquiry and school_id = p_school;
  if not found then raise exception 'Enquiry not found'; end if;
end $$;

-- True when it was sent, false when a draft for this enquiry already waits.
create function public.send_follow_up(p_school uuid, p_actor uuid, p_enquiry uuid) returns boolean language plpgsql set search_path = '' as $$
declare e public.enquiries;
begin
  select * into e from public.enquiries where id = p_enquiry and school_id = p_school for update;
  if not found then raise exception 'Enquiry not found'; end if;
  if e.draft is null then raise exception 'No checked draft to send'; end if;
  return public.create_approval(p_school, p_actor, 'Admissions', 'Enquiry follow-up', app_private.enquiry_label(e), 'enquiry', e.id, e.draft,
    format('%s asked about admission. Written from: %s.', e.guardian_name, e.draft_source), jsonb_build_object('enquiry', true)) is not null;
end $$;

create function public.add_follow_up_task(p_school uuid, p_actor uuid, p_enquiry uuid, p_due date) returns void language plpgsql set search_path = '' as $$
declare e public.enquiries;
begin
  select * into e from public.enquiries where id = p_enquiry and school_id = p_school;
  if not found then raise exception 'Enquiry not found'; end if;
  insert into public.tasks (school_id, enquiry_id, due_on, created_by) values (p_school, p_enquiry, p_due, p_actor) on conflict (enquiry_id) where done_at is null do nothing;
  if found then insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Admissions', format('Follow-up task created: %s, due %s', app_private.enquiry_label(e), p_due)); end if;
end $$;

-- The office says where the enquiry stands. That also finishes its open task.
create function public.set_enquiry_status(p_school uuid, p_actor uuid, p_enquiry uuid, p_status text) returns void language plpgsql set search_path = '' as $$
declare e public.enquiries;
begin
  update public.enquiries set status = p_status where id = p_enquiry and school_id = p_school returning * into e;
  if not found then raise exception 'Enquiry not found'; end if;
  update public.tasks set done_at = now() where enquiry_id = p_enquiry and done_at is null;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Admissions',
    format('Enquiry marked %s: %s', case p_status when 'visit' then 'visit scheduled' else p_status end, app_private.enquiry_label(e)));
end $$;

-- An enquiry has no guardian record yet, so the approval itself remembers when its message was opened.
create or replace function public.open_message(p_school uuid, p_actor uuid, p_approval uuid) returns void
language plpgsql set search_path = '' as $$
declare a public.approvals; v_first boolean;
begin
  select * into a from public.approvals where id = p_approval and school_id = p_school for update;
  if not found then raise exception 'Approval not found'; end if;
  if a.subject_type = 'enquiry' then
    update public.approvals set payload = payload || jsonb_build_object('opened_at', now()) where id = a.id and status = 'approved' and not payload ? 'opened_at';
  else
    update public.messages set opened_at = now() where approval_id = p_approval and opened_at is null;
  end if;
  v_first := found;
  if v_first then
    insert into public.audit_log (school_id, actor_id, department, text)
      values (p_school, p_actor, a.department, format('Opened in WhatsApp: %s · %s', a.action, a.record_label));
  end if;
end $$;

-- Approving a follow-up makes a new enquiry Contacted. A later status, such as a booked visit, is kept.
create or replace function public.decide_approval(p_school uuid, p_actor uuid, p_id uuid, p_decision public.approval_status) returns jsonb
language plpgsql set search_path = '' as $$
declare a public.approvals; m jsonb; c public.cover_proposals; v_name text; v_no text;
begin
  if p_decision = 'pending' then raise exception 'Choose approved or rejected'; end if;
  select * into a from public.approvals where id = p_id and school_id = p_school for update;
  if not found then raise exception 'Approval not found'; end if;
  if a.call_id is not null and p_decision = 'approved' then raise exception 'A call is approved with approve_call, which checks the calling rules'; end if;
  if a.status <> 'pending' then return jsonb_build_object('changed', false, 'status', a.status); end if;
  update public.approvals set status = p_decision, decided_by = p_actor, decided_at = now() where id = p_id;
  if a.subject_type = 'cover_proposal' then
    select * into c from public.cover_proposals where id = a.subject_id for update;
    if p_decision = 'approved' then
      -- The substitute's row is locked, so two approvals can't both find them free.
      select name into v_name from public.teachers where id = c.substitute_id for update;
      v_no := case when c.day <> (now() at time zone 'Asia/Karachi')::date then 'This proposal was for another day' else app_private.why_not_free(c.substitute_id, c.day, c.period) end;
      if v_no is not null then raise exception 'Not approved: % is no longer free. %.', v_name, v_no; end if;
      if exists (select 1 from public.cover_proposals where school_id = c.school_id and day = c.day and period = c.period and class = c.class and section = c.section and status = 'approved') then
        raise exception 'Not approved: this lesson is already covered.'; end if;
    end if;
    update public.cover_proposals set status = p_decision::text where id = c.id;
  end if;
  if a.subject_type = 'enquiry' and p_decision = 'approved' then
    update public.enquiries set status = 'contacted' where id = a.subject_id and status = 'new';
  end if;
  m := a.payload -> 'message';
  if p_decision = 'approved' and m is not null then
    insert into public.messages (guardian_id, student_id, kind, body, approval_id)
      values ((m ->> 'guardian_id')::uuid, (m ->> 'student_id')::uuid, m ->> 'kind', a.draft, a.id);
  end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, a.department,
    format('%s by administrator: %s · %s', initcap(p_decision::text), a.action, a.record_label));
  return jsonb_build_object('changed', true, 'status', p_decision);
end $$;

create or replace function public.load_demo_data(p_data jsonb) returns void language plpgsql set search_path = '' as $$
declare
  demo constant uuid := '00000000-0000-4000-8000-000000000001';
  allowed constant text[] := array['teachers', 'timetable_slots', 'teacher_absences', 'enquiries', 'tasks', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'calls', 'documents', 'doc_chunks', 'audit_log'];
  t text; cols text;
begin
  perform pg_advisory_xact_lock(727275);
  perform set_config('app.loading_demo', 'on', true);
  if exists (select 1 from jsonb_object_keys(p_data) k where k <> all (allowed)) then
    raise exception 'Unknown table in demo data';
  end if;
  delete from public.approvals where school_id = demo;
  delete from public.calls where school_id = demo;
  delete from public.audit_log where school_id = demo;
  delete from public.documents where school_id = demo;
  delete from public.students where school_id = demo;
  delete from public.families where school_id = demo;
  delete from public.teachers where school_id = demo;
  delete from public.enquiries where school_id = demo;
  foreach t in array allowed loop
    continue when coalesce(jsonb_array_length(p_data -> t), 0) = 0;
    select string_agg(quote_ident(k), ',') into cols from jsonb_object_keys(p_data -> t -> 0) k;
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t)
      using p_data -> t;
  end loop;
  perform set_config('app.loading_demo', 'off', true);
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('add_enquiry', 'save_follow_up', 'send_follow_up', 'add_follow_up_task', 'set_enquiry_status', 'open_message') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  revoke execute on function app_private.enquiry_label(public.enquiries) from public, anon, authenticated;
  grant execute on function app_private.enquiry_label(public.enquiries) to service_role;
end $$;
