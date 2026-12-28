-- Set only when the saved words passed both checks.
alter table public.calls add column checked_at timestamptz;
alter table public.calls add constraint ai_calls_need_approval
  check (kind = 'live' or status in ('draft', 'blocked') or (approved_at is not null and script is not null));

create table public.ai_usage (
  user_id uuid not null,
  day date not null,
  requests int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
create index on public.ai_usage (day);

create function app_private.call_label(p_reason public.call_reason, p_student uuid) returns text language sql stable set search_path = '' as $$
  select case p_reason when 'result' then 'Result day invitation' when 'ptm' then 'Parent–teacher meeting' when 'sports' then 'Sports day'
    when 'fee' then 'Fee reminder' when 'meet' then 'Request to meet the teacher' when 'absent' then 'Absence check' end
    || ' call · ' || s.name || ', Class ' || s.class || '-' || s.section from public.students s where s.id = p_student
$$;

-- Saves new or edited words. Any earlier approval is cleared, because it was for other words.
create function public.save_script(p_school uuid, p_actor uuid, p_call uuid, p_guardian uuid, p_student uuid, p_reason public.call_reason,
  p_script text, p_json jsonb, p_ok boolean, p_reasons text[]) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_status public.call_status := case when p_ok then 'draft' else 'blocked' end;
begin
  if not exists (select 1 from public.students s join public.guardians g on g.family_id = s.family_id
    where s.id = p_student and g.id = p_guardian and s.school_id = p_school) then raise exception 'Student not found'; end if;
  if p_call is null then
    insert into public.calls (school_id, guardian_id, student_id, reason, script, script_json, status, block_reasons, checked_at)
      values (p_school, p_guardian, p_student, p_reason, p_script, p_json, v_status, p_reasons, case when p_ok then now() end) returning id into v_id;
  else
    update public.calls set script = p_script, script_json = coalesce(p_json, script_json), status = v_status, block_reasons = p_reasons,
      checked_at = case when p_ok then now() end, approved_at = null, approved_by = null, audio_path = null
      where id = p_call and school_id = p_school and student_id = p_student and guardian_id = p_guardian and reason = p_reason
        and kind = 'ai' and ringing_at is null returning id into v_id;
    if v_id is null then raise exception 'Call not found, or it already started'; end if;
  end if;
  if not p_ok then
    insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'AI calls',
      format('Call script blocked: %s (%s)', app_private.call_label(p_reason, p_student), array_to_string(p_reasons, ' ')));
  end if;
  return v_id;
end $$;

-- True only for the first press. The words must be the ones the admin was looking at.
create function public.approve_call(p_school uuid, p_actor uuid, p_call uuid, p_script text) returns boolean
language plpgsql set search_path = '' as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_call and school_id = p_school and kind = 'ai' for update;
  if not found then raise exception 'Call not found'; end if;
  if c.script is distinct from p_script then raise exception 'The script changed since you opened it'; end if;
  if c.checked_at is null then raise exception 'This script has not passed its checks'; end if;
  if c.status not in ('draft', 'blocked') then return false; end if;
  update public.calls set status = 'approved', approved_at = now(), approved_by = p_actor, block_reasons = '{}' where id = p_call;
  insert into public.audit_log (school_id, actor_id, department, text)
    values (p_school, p_actor, 'AI calls', 'Approved by administrator: ' || app_private.call_label(c.reason, c.student_id));
  return true;
end $$;

-- A calling rule stopped this call. The script keeps its passed checks, so it can be approved later.
create function public.block_call(p_school uuid, p_actor uuid, p_call uuid, p_reasons text[]) returns void
language plpgsql set search_path = '' as $$
declare c public.calls;
begin
  update public.calls set status = 'blocked', block_reasons = p_reasons, approved_at = null, approved_by = null
    where id = p_call and school_id = p_school and kind = 'ai' and ringing_at is null returning * into c;
  if not found then raise exception 'Call not found, or it already started'; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'AI calls',
    format('Call blocked: %s (%s)', app_private.call_label(c.reason, c.student_id), array_to_string(p_reasons, ' ')));
end $$;

-- Counts one Gemini request, or returns false when this person or the whole app has used up the day.
create function public.use_ai(p_user uuid, p_day date, p_user_limit int, p_app_limit int) returns boolean
language plpgsql set search_path = '' as $$
declare mine int; everyone int;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai_usage' || p_day, 0));
  select coalesce(sum(requests) filter (where user_id = p_user), 0), coalesce(sum(requests), 0) into mine, everyone from public.ai_usage where day = p_day;
  if mine >= p_user_limit or everyone >= p_app_limit then return false; end if;
  insert into public.ai_usage (user_id, day, requests) values (p_user, p_day, 1)
    on conflict (user_id, day) do update set requests = public.ai_usage.requests + 1;
  return true;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('save_script', 'approve_call', 'block_call', 'use_ai') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
