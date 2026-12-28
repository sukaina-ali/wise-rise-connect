-- Absent teachers and who covers their lessons.
create table public.teacher_absences (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  day date not null,
  period int check (period between 1 and 6), -- empty means the whole day
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (teacher_id, day, period)
);
create index on public.teacher_absences (school_id, day);

create table public.cover_proposals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  absent_id uuid not null references public.teachers (id) on delete cascade,
  substitute_id uuid not null references public.teachers (id) on delete cascade,
  day date not null,
  period int not null check (period between 1 and 6),
  class text not null,
  section text not null,
  subject text not null,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create unique index one_cover_per_lesson on public.cover_proposals (school_id, day, period, class, section) where status = 'approved';
create unique index one_class_per_substitute on public.cover_proposals (substitute_id, day, period) where status = 'approved';
create unique index one_waiting_cover_per_lesson on public.cover_proposals (school_id, day, period, class, section) where status = 'proposed';

alter table public.teacher_absences enable row level security;
alter table public.cover_proposals enable row level security;
revoke all on public.teacher_absences, public.cover_proposals from anon, authenticated;
grant select on public.teacher_absences, public.cover_proposals to authenticated;
grant all on public.teacher_absences, public.cover_proposals to service_role;
create policy "admins" on public.teacher_absences for select to authenticated using (school_id = (select app_private.admin_school()));
create policy "admins, or the approved substitute" on public.cover_proposals for select to authenticated
  using (school_id = (select app_private.admin_school()) or (status = 'approved' and substitute_id = (select app_private.my_teacher())));

-- Why this teacher can't take this period, or nothing when they are free. The same rule as src/lib/teaching/cover.ts.
create function app_private.why_not_free(p_teacher uuid, p_day date, p_period int) returns text language plpgsql stable set search_path = '' as $$
declare s public.timetable_slots; c public.cover_proposals; v_weekday int := extract(isodow from p_day);
begin
  if exists (select 1 from public.teacher_absences where teacher_id = p_teacher and day = p_day and period is null) then return 'On leave today'; end if;
  if exists (select 1 from public.teacher_absences where teacher_id = p_teacher and day = p_day and period = p_period) then return 'Absent in period ' || p_period; end if;
  if not exists (select 1 from public.timetable_slots where teacher_id = p_teacher and weekday = v_weekday) then return 'No availability record for today, so not assumed free'; end if;
  select * into s from public.timetable_slots where teacher_id = p_teacher and weekday = v_weekday and period = p_period;
  if not found then return format('No availability record for period %s, so not assumed free', p_period); end if;
  if s.class is not null then return 'Already teaching in period ' || p_period; end if;
  select * into c from public.cover_proposals where substitute_id = p_teacher and day = p_day and period = p_period and status = 'approved';
  if found then return format('Already covering %s-%s in period %s', c.class, c.section, p_period); end if;
  return null;
end $$;

create function public.record_absence(p_school uuid, p_actor uuid, p_teacher uuid, p_day date, p_period int) returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid; v_name text;
begin
  select name into v_name from public.teachers where id = p_teacher and school_id = p_school;
  if not found then raise exception 'Teacher not found'; end if;
  if p_day <> (now() at time zone 'Asia/Karachi')::date then raise exception 'Absences are recorded for today only'; end if;
  insert into public.teacher_absences (school_id, teacher_id, day, period, created_by) values (p_school, p_teacher, p_day, p_period, p_actor)
    on conflict (teacher_id, day, period) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.teacher_absences where teacher_id = p_teacher and day = p_day and period is not distinct from p_period;
    return v_id;
  end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Absence',
    format('Absence recorded: %s, %s', v_name, case when p_period is null then 'the whole day' else 'period ' || p_period end));
  return v_id;
end $$;

-- 'sent', or 'waiting' when this lesson already has a proposal in the queue.
create function public.propose_cover(p_school uuid, p_actor uuid, p_teacher uuid, p_day date, p_period int, p_substitute uuid, p_time text, p_why text) returns text
language plpgsql set search_path = '' as $$
declare v_absent text; v_sub text; s public.timetable_slots; v_no text; v_id uuid; v_record text;
begin
  select name into v_absent from public.teachers where id = p_teacher and school_id = p_school;
  select name into v_sub from public.teachers where id = p_substitute and school_id = p_school;
  if v_absent is null or v_sub is null or p_teacher = p_substitute then raise exception 'Teacher not found'; end if;
  if p_day <> (now() at time zone 'Asia/Karachi')::date then raise exception 'Cover is arranged for today only'; end if;
  if not exists (select 1 from public.teacher_absences where teacher_id = p_teacher and day = p_day and (period is null or period = p_period)) then
    raise exception '% is not recorded as absent in period %', v_absent, p_period; end if;
  select * into s from public.timetable_slots where teacher_id = p_teacher and weekday = extract(isodow from p_day) and period = p_period and class is not null;
  if not found then raise exception '% has no class in period %', v_absent, p_period; end if;
  if exists (select 1 from public.cover_proposals where school_id = p_school and day = p_day and period = p_period and class = s.class and section = s.section and status = 'approved') then
    raise exception 'This lesson is already covered'; end if;
  v_no := app_private.why_not_free(p_substitute, p_day, p_period);
  if v_no is not null then raise exception '% can’t take this lesson. %', v_sub, v_no; end if;
  insert into public.cover_proposals (school_id, absent_id, substitute_id, day, period, class, section, subject) values (p_school, p_teacher, p_substitute, p_day, p_period, s.class, s.section, s.subject)
    on conflict (school_id, day, period, class, section) where status = 'proposed' do nothing returning id into v_id;
  if v_id is null then return 'waiting'; end if;
  v_record := format('%s covers %s-%s %s, period %s', v_sub, s.class, s.section, s.subject, p_period);
  perform public.create_approval(p_school, p_actor, 'Absence', 'Substitute proposal', v_record, 'cover_proposal', v_id,
    format('%s is absent today. Proposed cover for Class %s-%s %s in period %s (%s): %s.', v_absent, s.class, s.section, s.subject, p_period, p_time, v_sub), p_why, '{}');
  return 'sent';
end $$;

-- Checks once more, at the moment of approval, that the substitute is still free.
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
  allowed constant text[] := array['teachers', 'timetable_slots', 'teacher_absences', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'calls', 'documents', 'doc_chunks', 'audit_log'];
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
  revoke execute on function app_private.why_not_free(uuid, date, int) from public, anon, authenticated;
  grant execute on function app_private.why_not_free(uuid, date, int) to service_role;
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('record_absence', 'propose_cover') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
