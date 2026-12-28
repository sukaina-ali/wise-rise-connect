-- Teachers, their timetable, and attendance with its absence calls.
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null,
  subject text not null,
  class text, -- the class they look after, if any
  section text,
  profile_id uuid unique references public.profiles (id) on delete set null,
  check ((class is null) = (section is null))
);
create unique index one_class_teacher on public.teachers (school_id, class, section);

-- A row without a class says "recorded as free". No row at all means nobody knows, which is never treated as free.
create table public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  weekday int not null check (weekday between 1 and 7),
  period int not null check (period between 1 and 6),
  class text,
  section text,
  subject text,
  check ((class is null) = (section is null) and (class is null) = (subject is null)),
  unique (teacher_id, weekday, period)
);
create unique index one_lesson_per_class on public.timetable_slots (school_id, weekday, period, class, section) where class is not null;

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  class text not null,
  section text not null,
  day date not null,
  absent boolean not null,
  locked boolean not null default true,
  submitted_by uuid references public.profiles (id) on delete set null,
  submitted_at timestamptz not null default now(),
  unique (student_id, day)
);
create index on public.attendance (school_id, day, class, section);

-- One absence can never have two calls.
alter table public.calls add column attendance_id uuid unique references public.attendance (id) on delete set null;
alter table public.approvals add column call_id uuid references public.calls (id) on delete cascade;
create index on public.approvals (call_id) where call_id is not null;

create function app_private.my_teacher() returns uuid language sql stable security definer set search_path = '' as
$$ select t.id from public.teachers t join public.profiles p on p.id = t.profile_id where p.id = auth.uid() and p.role = 'teacher' and p.school_id = t.school_id $$;
create function app_private.teaches(p_school uuid, p_class text, p_section text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teachers t where t.id = app_private.my_teacher() and t.school_id = p_school
    and ((t.class = p_class and t.section = p_section)
      or exists (select 1 from public.timetable_slots s where s.teacher_id = t.id and s.class = p_class and s.section = p_section)))
$$;
revoke execute on function app_private.my_teacher(), app_private.teaches(uuid, text, text) from public;
grant execute on function app_private.my_teacher(), app_private.teaches(uuid, text, text) to authenticated, service_role;

alter table public.teachers enable row level security;
alter table public.timetable_slots enable row level security;
alter table public.attendance enable row level security;
revoke all on public.teachers, public.timetable_slots, public.attendance from anon, authenticated;
grant select on public.teachers, public.timetable_slots, public.attendance to authenticated;
grant all on public.teachers, public.timetable_slots, public.attendance to service_role;
create policy "admins, or yourself" on public.teachers for select to authenticated
  using (school_id = (select app_private.admin_school()) or id = (select app_private.my_teacher()));
create policy "admins, or your own" on public.timetable_slots for select to authenticated
  using (school_id = (select app_private.admin_school()) or teacher_id = (select app_private.my_teacher()));
create policy "admins, or your own classes" on public.attendance for select to authenticated
  using (school_id = (select app_private.admin_school()) or ((select app_private.my_teacher()) is not null and app_private.teaches(school_id, class, section)));
create policy "a teacher's own classes" on public.students for select to authenticated
  using ((select app_private.my_teacher()) is not null and app_private.teaches(school_id, class, section));

-- Saves the whole class and locks it. In the same step, every absent child gets one call to approve.
create function public.submit_attendance(p_school uuid, p_actor uuid, p_class text, p_section text, p_day date, p_absent uuid[]) returns jsonb
language plpgsql set search_path = '' as $$
declare v_teacher text; r record; g record; v_call uuid; v_last public.approvals; v_new jsonb := '[]'; v_label text;
begin
  select name into v_teacher from public.teachers where school_id = p_school and profile_id = p_actor and class = p_class and section = p_section;
  if not found then raise exception 'Only the class teacher can submit this class'; end if;
  if p_day <> (now() at time zone 'Asia/Karachi')::date then raise exception 'Attendance is for today only'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_school::text || p_class || p_section || p_day, 2));
  if exists (select 1 from public.attendance where school_id = p_school and class = p_class and section = p_section and day = p_day and locked) then
    return jsonb_build_object('result', 'locked', 'calls', v_new);
  end if;
  if exists (select 1 from unnest(p_absent) a where not exists
    (select 1 from public.students s where s.id = a and s.school_id = p_school and s.class = p_class and s.section = p_section)) then raise exception 'A child is not in this class'; end if;

  insert into public.attendance (school_id, student_id, class, section, day, absent, submitted_by)
    select p_school, s.id, p_class, p_section, p_day, s.id = any (p_absent), p_actor from public.students s where s.school_id = p_school and s.class = p_class and s.section = p_section
    on conflict (student_id, day) do update set absent = excluded.absent, locked = true, submitted_by = excluded.submitted_by, submitted_at = now(), class = excluded.class, section = excluded.section;

  -- Marked absent by mistake before, and present now: the call must not go out.
  for r in select a.id, a.record_label from public.approvals a join public.calls c on c.id = a.call_id join public.attendance t on t.id = c.attendance_id
    where a.status = 'pending' and t.school_id = p_school and t.class = p_class and t.section = p_section and t.day = p_day and not t.absent for update of a
  loop
    update public.approvals set status = 'rejected', decided_by = p_actor, decided_at = now(), reason = 'Withdrawn: the teacher now marked this child present.', payload = payload || '{"withdrawn": true}' where id = r.id;
    insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Attendance', 'Absence call withdrawn, the child is present: ' || r.record_label);
  end loop;

  for r in select t.id, t.student_id, s.name, s.family_id from public.attendance t join public.students s on s.id = t.student_id
    where t.school_id = p_school and t.class = p_class and t.section = p_section and t.day = p_day and t.absent order by s.roll_no, s.id
  loop
    v_label := format('%s · Class %s-%s', r.name, p_class, p_section);
    select id, opted_out into g from public.guardians where family_id = r.family_id order by (profile_id is not null) desc, phone_e164 limit 1;
    if g.id is null or g.opted_out then
      insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Attendance',
        format('No absence call for %s: %s. Please contact the family another way', v_label, case when g.id is null then 'no guardian on record' else 'the guardian opted out of automated calls' end));
      continue;
    end if;
    insert into public.calls (school_id, guardian_id, student_id, reason, status, attendance_id) values (p_school, g.id, r.student_id, 'absent', 'draft', r.id)
      on conflict (attendance_id) do nothing returning id into v_call;
    if v_call is null then
      select id into v_call from public.calls where attendance_id = r.id and ringing_at is null and status in ('draft', 'blocked');
      select * into v_last from public.approvals where call_id = v_call order by created_at desc limit 1;
      -- Already waiting, already approved, or the office said no. Only a withdrawn one is asked again.
      continue when v_call is null or not (v_last.payload ? 'withdrawn');
    end if;
    insert into public.approvals (school_id, department, action, record_label, subject_type, subject_id, draft, reason, created_by, call_id)
      values (p_school, 'Attendance', 'AI absence call', v_label, 'absence_call', r.id, '', format('Marked absent by %s at %s.', v_teacher, lower(to_char(now() at time zone 'Asia/Karachi', 'FMHH12:MI am'))), p_actor, v_call);
    v_new := v_new || jsonb_build_object('call', v_call, 'student', r.student_id);
  end loop;

  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Attendance',
    format('Class %s-%s attendance submitted: %s', p_class, p_section, case when cardinality(p_absent) = 0 then 'all present'
      else (select count(*) from public.attendance where school_id = p_school and class = p_class and section = p_section and day = p_day and absent) || ' absent' end));
  return jsonb_build_object('result', 'submitted', 'calls', v_new);
end $$;

create function public.reopen_attendance(p_school uuid, p_actor uuid, p_class text, p_section text, p_day date) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.attendance set locked = false where school_id = p_school and class = p_class and section = p_section and day = p_day and locked;
  if not found then return false; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Attendance', format('Class %s-%s attendance reopened', p_class, p_section));
  return true;
end $$;

-- As before, and for an absence call: only today's absence, still marked, and not already turned down.
create or replace function public.approve_call(p_school uuid, p_actor uuid, p_call uuid, p_script text) returns boolean
language plpgsql set search_path = '' as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_call and school_id = p_school and kind = 'ai' for update;
  if not found then raise exception 'Call not found'; end if;
  if c.script is distinct from p_script then raise exception 'The script changed since you opened it'; end if;
  if c.checked_at is null then raise exception 'This script has not passed its checks'; end if;
  if c.status not in ('draft', 'blocked') then return false; end if;
  if c.attendance_id is not null then
    if not exists (select 1 from public.attendance where id = c.attendance_id and absent and locked and day = (now() at time zone 'Asia/Karachi')::date) then
      raise exception 'The absence changed, or it was not today'; end if;
    update public.approvals set status = 'approved', decided_by = p_actor, decided_at = now(), draft = c.script where call_id = p_call and status = 'pending';
    if not found then raise exception 'This call was rejected'; end if;
  end if;
  update public.calls set status = 'approved', approved_at = now(), approved_by = p_actor, block_reasons = '{}' where id = p_call;
  insert into public.audit_log (school_id, actor_id, department, text)
    values (p_school, p_actor, 'AI calls', 'Approved by administrator: ' || app_private.call_label(c.reason, c.student_id));
  return true;
end $$;

-- A call can't be approved here, where its rules are not checked.
create or replace function public.decide_approval(p_school uuid, p_actor uuid, p_id uuid, p_decision public.approval_status) returns jsonb
language plpgsql set search_path = '' as $$
declare a public.approvals; m jsonb;
begin
  if p_decision = 'pending' then raise exception 'Choose approved or rejected'; end if;
  select * into a from public.approvals where id = p_id and school_id = p_school for update;
  if not found then raise exception 'Approval not found'; end if;
  if a.call_id is not null and p_decision = 'approved' then raise exception 'A call is approved with approve_call, which checks the calling rules'; end if;
  if a.status <> 'pending' then return jsonb_build_object('changed', false, 'status', a.status); end if;
  update public.approvals set status = p_decision, decided_by = p_actor, decided_at = now() where id = p_id;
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
  allowed constant text[] := array['teachers', 'timetable_slots', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'calls', 'documents', 'doc_chunks', 'audit_log'];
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
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('submit_attendance', 'reopen_attendance') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
