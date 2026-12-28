-- Marks, report card comments, results, meetings and notices.
create table public.marks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  subject text not null check (subject in ('English', 'Maths', 'Science', 'Urdu')),
  term text not null,
  score int not null check (score between 0 and 100),
  unique (student_id, subject, term)
);
create index on public.marks (school_id);

-- One set holds the comments of one class in one subject. The admin approves the whole set.
create table public.comment_sets (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  teacher_id uuid references public.teachers (id) on delete set null,
  class text not null,
  section text not null,
  subject text not null,
  term text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'published')),
  created_at timestamptz not null default now(),
  unique (school_id, class, section, subject, term)
);
create table public.comments (
  set_id uuid not null references public.comment_sets (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  body text not null check (length(body) between 1 and 400),
  primary key (set_id, student_id)
);
create index on public.comments (student_id);

-- The AI summary of one child's marks, kept until the marks change.
create table public.result_summaries (
  student_id uuid not null references public.students (id) on delete cascade,
  term text not null,
  marks_key text not null,
  body text not null,
  primary key (student_id, term)
);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  teacher_id uuid references public.teachers (id) on delete cascade, -- empty means the school office
  mode text not null check (mode in ('in_person', 'online')),
  starts_at timestamptz not null,
  reason text not null check (length(reason) between 1 and 200),
  status text not null default 'requested' check (status in ('requested', 'approved', 'declined')),
  link text check (link ~ '^https://' and length(link) <= 300),
  created_at timestamptz not null default now(),
  check (status <> 'approved' or mode <> 'online' or link is not null)
);
create unique index one_meeting_per_slot on public.meetings (school_id, (coalesce(teacher_id, '00000000-0000-0000-0000-000000000000')), starts_at) where status <> 'declined';
create index on public.meetings (guardian_id);
create index on public.meetings (teacher_id);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class text, -- empty means the whole school
  section text,
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 600),
  source text,
  status text not null default 'draft' check (status in ('draft', 'sent', 'published', 'rejected')),
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check ((class is null) = (section is null))
);
create index on public.notices (school_id, status, published_at desc);

create function app_private.teaches_student(target uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.my_teacher() is not null and exists (select 1 from public.students s where s.id = target and app_private.teaches(s.school_id, s.class, s.section)) $$;
create function app_private.my_child_in(p_school uuid, p_class text, p_section text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students where family_id = app_private.my_family() and school_id = p_school and (p_class is null or (class = p_class and section = p_section))) $$;
create function app_private.can_read_comment(p_set uuid, p_student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comment_sets c where c.id = p_set and (c.school_id = app_private.admin_school() or app_private.teaches(c.school_id, c.class, c.section)
    or (c.status = 'published' and exists (select 1 from public.students s where s.id = p_student and s.family_id = app_private.my_family())))) $$;
revoke execute on function app_private.teaches_student(uuid), app_private.my_child_in(uuid, text, text), app_private.can_read_comment(uuid, uuid) from public, anon;
grant execute on function app_private.teaches_student(uuid), app_private.my_child_in(uuid, text, text), app_private.can_read_comment(uuid, uuid) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['marks', 'comment_sets', 'comments', 'result_summaries', 'meetings', 'notices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
create policy "own school, own class or own child" on public.marks for select to authenticated using (app_private.can_see_student(student_id) or app_private.teaches_student(student_id));
create policy "own child" on public.result_summaries for select to authenticated using (app_private.can_see_student(student_id));
create policy "own school, own class, or published for your child" on public.comment_sets for select to authenticated
  using (school_id = (select app_private.admin_school()) or app_private.teaches(school_id, class, section) or (status = 'published' and app_private.my_child_in(school_id, class, section)));
create policy "own school, own class, or published for your child" on public.comments for select to authenticated using (app_private.can_read_comment(set_id, student_id));
create policy "the office, the teacher or the guardian" on public.meetings for select to authenticated
  using (school_id = (select app_private.admin_school()) or teacher_id = (select app_private.my_teacher()) or guardian_id = (select app_private.my_guardian()));
create policy "admins, or published for your child" on public.notices for select to authenticated
  using (school_id = (select app_private.admin_school()) or (status = 'published' and app_private.my_child_in(school_id, class, section)));

-- The set this teacher may work on now, locked for this change.
create function app_private.open_set(p_school uuid, p_teacher uuid, p_class text, p_section text, p_subject text, p_term text) returns public.comment_sets
language plpgsql set search_path = '' as $$
declare c public.comment_sets;
begin
  if not exists (select 1 from public.timetable_slots where school_id = p_school and teacher_id = p_teacher and class = p_class and section = p_section and subject = p_subject) then
    raise exception 'This teacher does not take this class for this subject'; end if;
  insert into public.comment_sets (school_id, teacher_id, class, section, subject, term) values (p_school, p_teacher, p_class, p_section, p_subject, p_term)
    on conflict (school_id, class, section, subject, term) do nothing;
  select * into c from public.comment_sets where school_id = p_school and class = p_class and section = p_section and subject = p_subject and term = p_term for update;
  if c.status = 'sent' then raise exception 'These comments are waiting for approval'; end if;
  if c.status = 'published' then raise exception 'These comments are published'; end if;
  return c;
end $$;

-- p_rows is {"student id": score}. Gives back how many marks changed. A changed mark removes the comment written for the old one.
create function public.save_marks(p_school uuid, p_teacher uuid, p_actor uuid, p_class text, p_section text, p_subject text, p_term text, p_rows jsonb) returns int
language plpgsql set search_path = '' as $$
declare c public.comment_sets; v_changed uuid[];
begin
  c := app_private.open_set(p_school, p_teacher, p_class, p_section, p_subject, p_term);
  if exists (select 1 from jsonb_object_keys(p_rows) k where not exists (select 1 from public.students s where s.id = k::uuid and s.school_id = p_school and s.class = p_class and s.section = p_section)) then
    raise exception 'A child is not in this class'; end if;
  with saved as (
    insert into public.marks (school_id, student_id, subject, term, score) select p_school, key::uuid, p_subject, p_term, value::int from jsonb_each_text(p_rows)
      on conflict (student_id, subject, term) do update set score = excluded.score where public.marks.score <> excluded.score returning student_id)
  select coalesce(array_agg(student_id), '{}') into v_changed from saved;
  delete from public.comments where set_id = c.id and student_id = any (v_changed);
  if cardinality(v_changed) > 0 then
    insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Teacher · results', format('Marks saved: %s, Class %s-%s, %s changed', p_subject, p_class, p_section, cardinality(v_changed)));
  end if;
  return cardinality(v_changed);
end $$;

-- p_rows is {"student id": "comment"}. An empty comment is removed.
create function public.save_comments(p_school uuid, p_teacher uuid, p_class text, p_section text, p_subject text, p_term text, p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
declare c public.comment_sets;
begin
  c := app_private.open_set(p_school, p_teacher, p_class, p_section, p_subject, p_term);
  if exists (select 1 from jsonb_object_keys(p_rows) k where not exists (select 1 from public.marks m join public.students s on s.id = m.student_id
    where m.student_id = k::uuid and m.subject = p_subject and m.term = p_term and s.school_id = p_school and s.class = p_class and s.section = p_section)) then raise exception 'A child is not in this class, or has no mark'; end if;
  delete from public.comments where set_id = c.id and student_id in (select key::uuid from jsonb_each_text(p_rows) where btrim(value) = '');
  insert into public.comments (set_id, student_id, body) select c.id, key::uuid, btrim(value) from jsonb_each_text(p_rows) where btrim(value) <> ''
    on conflict (set_id, student_id) do update set body = excluded.body;
end $$;

create function public.send_comments(p_school uuid, p_teacher uuid, p_actor uuid, p_class text, p_section text, p_subject text, p_term text) returns void
language plpgsql set search_path = '' as $$
declare c public.comment_sets; v_count int; v_missing int; v_draft text; v_name text;
begin
  c := app_private.open_set(p_school, p_teacher, p_class, p_section, p_subject, p_term);
  select count(*), count(*) filter (where x.body is null), string_agg(s.name || ': ' || x.body, E'\n' order by s.roll_no, s.name) into v_count, v_missing, v_draft
    from public.students s join public.marks m on m.student_id = s.id and m.subject = p_subject and m.term = p_term left join public.comments x on x.set_id = c.id and x.student_id = s.id
    where s.school_id = p_school and s.class = p_class and s.section = p_section;
  if v_count = 0 or v_missing > 0 then raise exception 'Every child with a mark needs a comment first'; end if;
  select name into v_name from public.teachers where id = p_teacher;
  update public.comment_sets set status = 'sent', teacher_id = p_teacher where id = c.id;
  if public.create_approval(p_school, p_actor, 'Teacher · results', 'Report card comments', format('%s %s · Class %s-%s · %s students', p_subject, lower(split_part(p_term, ' ', 1)), p_class, p_section, v_count),
    'comment_set', c.id, v_draft, format('Drafted by AI from marks, reviewed by %s.', v_name), '{}') is null then raise exception 'These comments are waiting for approval'; end if;
end $$;

-- To correct something after publishing. Parents stop seeing the comments until the set is approved again.
create function public.take_back_comments(p_school uuid, p_teacher uuid, p_actor uuid, p_class text, p_section text, p_subject text, p_term text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.timetable_slots where school_id = p_school and teacher_id = p_teacher and class = p_class and section = p_section and subject = p_subject) then
    raise exception 'This teacher does not take this class for this subject'; end if;
  update public.comment_sets set status = 'draft' where school_id = p_school and class = p_class and section = p_section and subject = p_subject and term = p_term and status = 'published';
  if not found then return false; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Teacher · results', format('Published comments taken back to correct: %s, Class %s-%s', p_subject, p_class, p_section));
  return true;
end $$;

create function app_private.meeting_label(m public.meetings) returns text language sql stable set search_path = '' as $$
  select format('%s about %s with %s, %s', g.name, s.name, coalesce(t.name, 'the school office'), to_char(m.starts_at at time zone 'Asia/Karachi', 'Dy FMDD Mon, FMHH12:MI am'))
    from public.guardians g, public.students s left join public.teachers t on t.id = m.teacher_id where g.id = m.guardian_id and s.id = m.student_id $$;

create function public.request_meeting(p_guardian uuid, p_student uuid, p_teacher uuid, p_mode text, p_starts timestamptz, p_reason text) returns uuid
language plpgsql set search_path = '' as $$
declare s public.students; m public.meetings;
begin
  select st.* into s from public.students st join public.guardians g on g.family_id = st.family_id where st.id = p_student and g.id = p_guardian;
  if not found then raise exception 'This child is not in this family'; end if;
  if p_starts <= now() then raise exception 'This time has passed'; end if;
  if p_teacher is not null and not exists (select 1 from public.teachers t where t.id = p_teacher and t.school_id = s.school_id and ((t.class = s.class and t.section = s.section)
    or exists (select 1 from public.timetable_slots x where x.teacher_id = t.id and x.class = s.class and x.section = s.section))) then raise exception 'This teacher does not teach this child'; end if;
  perform 1 from public.guardians where id = p_guardian for update;
  if (select count(*) from public.meetings where guardian_id = p_guardian and status = 'requested') >= 5 then raise exception 'Too many open requests'; end if;
  insert into public.meetings (school_id, guardian_id, student_id, teacher_id, mode, starts_at, reason) values (s.school_id, p_guardian, p_student, p_teacher, p_mode, p_starts, p_reason) returning * into m;
  insert into public.audit_log (school_id, actor_id, department, text) values (s.school_id, (select profile_id from public.guardians where id = p_guardian), 'Meetings', 'Meeting requested: ' || app_private.meeting_label(m));
  return m.id;
end $$;

-- p_teacher is empty when the office decides. False means somebody already decided.
create function public.decide_meeting(p_school uuid, p_teacher uuid, p_actor uuid, p_id uuid, p_decision text, p_link text) returns boolean
language plpgsql set search_path = '' as $$
declare m public.meetings;
begin
  if p_decision not in ('approved', 'declined') then raise exception 'Choose approved or declined'; end if;
  select * into m from public.meetings where id = p_id and school_id = p_school and (p_teacher is null or teacher_id = p_teacher) for update;
  if not found then raise exception 'Meeting not found'; end if;
  if m.status <> 'requested' then return false; end if;
  if p_decision = 'approved' and m.starts_at <= now() then raise exception 'This time has passed'; end if;
  if p_decision = 'approved' and m.mode = 'online' and p_link is null then raise exception 'An online meeting needs a link'; end if;
  update public.meetings set status = p_decision, link = case when p_decision = 'approved' and mode = 'online' then p_link end where id = m.id;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Meetings', format('Meeting %s: %s', p_decision, app_private.meeting_label(m)));
  return true;
end $$;

-- A new draft replaces this person's earlier one that was never sent.
create function public.save_notice_draft(p_school uuid, p_actor uuid, p_title text, p_body text, p_source text, p_class text, p_section text) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  delete from public.notices where school_id = p_school and created_by is not distinct from p_actor and status = 'draft';
  insert into public.notices (school_id, title, body, source, class, section, created_by) values (p_school, p_title, p_body, p_source, p_class, p_section, p_actor) returning id into v_id;
  return v_id;
end $$;

create function public.send_notice(p_school uuid, p_actor uuid, p_notice uuid) returns boolean language plpgsql set search_path = '' as $$
declare n public.notices;
begin
  update public.notices set status = 'sent' where id = p_notice and school_id = p_school and status = 'draft' returning * into n;
  if not found then return false; end if;
  perform public.create_approval(p_school, p_actor, 'Parent communication', 'Notice draft', format('%s · %s', n.title, case when n.class is null then 'whole school' else format('Class %s-%s', n.class, n.section) end),
    'notice', n.id, n.title || E'\n' || n.body, format('Drafted by AI from the approved document: %s.', n.source), '{}');
  return true;
end $$;

-- Approving publishes comments and notices. Rejecting gives comments back to the teacher.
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
  if a.subject_type = 'comment_set' then
    update public.comment_sets set status = case when p_decision = 'approved' then 'published' else 'draft' end where id = a.subject_id and status = 'sent';
  elsif a.subject_type = 'notice' then
    update public.notices set status = case when p_decision = 'approved' then 'published' else 'rejected' end, published_at = case when p_decision = 'approved' then now() end where id = a.subject_id and status = 'sent';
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
  allowed constant text[] := array['teachers', 'timetable_slots', 'teacher_absences', 'enquiries', 'tasks', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'calls', 'documents', 'doc_chunks', 'marks', 'comment_sets', 'comments', 'meetings', 'notices', 'audit_log'];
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
  delete from public.comment_sets where school_id = demo;
  delete from public.notices where school_id = demo;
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
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('save_marks', 'save_comments', 'send_comments', 'take_back_comments', 'request_meeting', 'decide_meeting', 'save_notice_draft', 'send_notice') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  revoke execute on function app_private.open_set(uuid, uuid, text, text, text, text), app_private.meeting_label(public.meetings) from public, anon, authenticated;
  grant execute on function app_private.open_set(uuid, uuid, text, text, text, text), app_private.meeting_label(public.meetings) to service_role;
end $$;
