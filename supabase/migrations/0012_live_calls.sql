-- Live voice calls between one admin and one parent. Only who, when, how long and the result are saved. Never any sound or words.
alter table public.calls
  add column started_by text check (started_by in ('school', 'parent')),
  add column staff_id uuid references public.profiles (id) on delete set null,
  add column connected_at timestamptz,
  add column ended_at timestamptz,
  add column seen_at timestamptz,
  add constraint live_calls_have_no_words check (kind = 'ai' or (script is null and audio_path is null and started_by is not null));
create index on public.calls (staff_id) where kind = 'live';

create function app_private.running(c public.calls) returns boolean language sql stable set search_path = '' as $$
  select (c.status = 'ringing' and c.ringing_at > now() - interval '30 seconds')
    or (c.status = 'answered' and case c.kind when 'live' then c.seen_at > now() - interval '60 seconds' else c.answered_at > now() - interval '10 minutes' end)
$$;
create function app_private.guardian_busy(p_guardian uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.calls c where c.guardian_id = p_guardian and c.status in ('ringing', 'answered') and app_private.running(c))
$$;
create function app_private.staff_busy(p_staff uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.calls c where c.staff_id = p_staff and c.kind = 'live' and c.status in ('ringing', 'answered') and app_private.running(c))
$$;

create function public.start_live(p_school uuid, p_guardian uuid, p_by text, p_staff uuid) returns jsonb language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  if p_by = 'school' and p_staff is null then raise exception 'An admin is needed'; end if;
  if p_staff is not null then perform pg_advisory_xact_lock(hashtextextended(p_staff::text, 1)); end if;
  perform 1 from public.guardians g join public.families f on f.id = g.family_id where g.id = p_guardian and f.school_id = p_school for update of g;
  if not found then raise exception 'Guardian not found'; end if;
  if app_private.guardian_busy(p_guardian) or (p_staff is not null and app_private.staff_busy(p_staff)) then return jsonb_build_object('result', 'busy', 'id', null); end if;
  insert into public.calls (school_id, kind, guardian_id, started_by, staff_id, status, ringing_at)
    values (p_school, 'live', p_guardian, p_by, case when p_by = 'school' then p_staff end, 'ringing', now()) returning id into v_id;
  return jsonb_build_object('result', 'ringing', 'id', v_id);
end $$;

-- The other person picks up. For a parent's call, the first admin who answers is the one in it.
create function public.answer_live(p_call uuid, p_guardian uuid, p_school uuid, p_staff uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  if p_staff is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_staff::text, 1));
    if app_private.staff_busy(p_staff) then return false; end if;
  end if;
  update public.calls c set status = 'answered', answered_at = now(), seen_at = now(), staff_id = coalesce(c.staff_id, p_staff)
    where c.id = p_call and c.kind = 'live' and c.status = 'ringing' and c.ringing_at > now() - interval '30 seconds'
      and ((c.started_by = 'school' and c.guardian_id = p_guardian) or (c.started_by = 'parent' and c.school_id = p_school and p_staff is not null));
  return found;
end $$;

create function public.live_step(p_call uuid, p_step text, p_guardian uuid, p_school uuid, p_staff uuid, p_error text) returns boolean language plpgsql set search_path = '' as $$
declare c public.calls; who text; seconds int;
begin
  select * into c from public.calls where id = p_call and kind = 'live' for update;
  if not found or c.status not in ('ringing', 'answered') then return false; end if;
  -- Only the two people in the call. A parent's ringing call can also be declined by any admin of the school.
  if not (coalesce(c.guardian_id = p_guardian, false) or coalesce(c.school_id = p_school and c.staff_id = p_staff, false)
    or (p_step = 'decline' and c.staff_id is null and p_staff is not null and coalesce(c.school_id = p_school, false))) then return false; end if;
  if p_step = 'seen' and c.status = 'answered' then
    update public.calls set seen_at = now() where id = p_call; return true;
  elsif p_step = 'connected' and c.status = 'answered' then
    update public.calls set connected_at = coalesce(connected_at, now()), seen_at = now() where id = p_call; return true;
  elsif p_step = 'decline' and c.status = 'ringing' then
    update public.calls set status = 'declined', ended_at = now() where id = p_call;
  elsif p_step = 'end' and c.status = 'ringing' then
    update public.calls set status = 'no_answer', ended_at = now() where id = p_call;
  elsif p_step = 'end' and c.connected_at is not null then
    update public.calls set status = 'completed', ended_at = now() where id = p_call;
  elsif p_step in ('end', 'fail') then
    update public.calls set status = 'failed', ended_at = now(), error = coalesce(p_error, 'The call ended before it connected.') where id = p_call;
  else return false;
  end if;
  select * into c from public.calls where id = p_call;
  select name into who from public.guardians where id = c.guardian_id;
  seconds := extract(epoch from c.ended_at - c.connected_at);
  insert into public.audit_log (school_id, actor_id, department, text) values (c.school_id, c.staff_id, 'Live calls',
    case c.started_by when 'school' then 'Live call to ' else 'Live call from ' end || who || ': ' || case c.status when 'completed' then format('talked for %s:%s', seconds / 60, lpad((seconds % 60)::text, 2, '0'))
      when 'declined' then 'declined' when 'no_answer' then 'no answer' else 'failed. ' || c.error end);
  return true;
end $$;

-- A parent asks to be called back. It joins the callback list, once an hour at most.
create function public.ask_callback(p_guardian uuid) returns void language plpgsql set search_path = '' as $$
declare school uuid; who text;
begin
  select f.school_id, g.name into school, who from public.guardians g join public.families f on f.id = g.family_id where g.id = p_guardian for update of g;
  if school is null then raise exception 'Guardian not found'; end if;
  if exists (select 1 from public.calls where guardian_id = p_guardian and kind = 'live' and keypress = '2' and created_at > now() - interval '1 hour') then return; end if;
  insert into public.calls (school_id, kind, guardian_id, started_by, status, keypress, ended_at) values (school, 'live', p_guardian, 'parent', 'no_answer', '2', now());
  insert into public.audit_log (school_id, department, text) values (school, 'Live calls', who || ' asked for a callback');
end $$;

-- Automated calls: the same "busy" rule, and their steps can't touch a live call.
create or replace function public.start_call(p_call uuid, p_audio text) returns text language plpgsql set search_path = '' as $$
declare c public.calls; g public.guardians;
begin
  select * into c from public.calls where id = p_call and kind = 'ai';
  if not found then return 'not_approved'; end if;
  select * into g from public.guardians where id = c.guardian_id for update;
  select * into c from public.calls where id = p_call for update;
  if c.status <> 'approved' or c.approved_at is null then return 'not_approved'; end if;
  if g.opted_out then return 'opted_out'; end if;
  if (select count(*) from public.calls where guardian_id = g.id and kind = 'ai' and ringing_at > now() - interval '7 days') >= 2 then
    -- A call ringing at this moment is the clearer reason to give.
    if exists (select 1 from public.calls where guardian_id = g.id and status = 'ringing' and ringing_at > now() - interval '30 seconds') then return 'busy'; end if;
    return 'limit';
  end if;
  if app_private.guardian_busy(g.id) then return 'busy'; end if;
  update public.calls set status = 'ringing', ringing_at = now(), audio_path = p_audio, error = null where id = p_call;
  insert into public.audit_log (school_id, actor_id, department, text)
    values (c.school_id, c.approved_by, 'AI calls', 'In-app call placed: ' || app_private.call_label(c.reason, c.student_id));
  return 'ringing';
end $$;
create or replace function public.answer_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'answered', answered_at = now()
    where id = p_call and guardian_id = p_guardian and kind = 'ai' and status = 'ringing' and ringing_at > now() - interval '30 seconds' returning 1)
  select exists (select 1 from done)
$$;
create or replace function public.decline_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'declined'
    where id = p_call and guardian_id = p_guardian and kind = 'ai' and status = 'ringing' and ringing_at > now() - interval '30 seconds' returning 1)
  select exists (select 1 from done)
$$;
create or replace function public.end_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'completed'
    where id = p_call and guardian_id = p_guardian and kind = 'ai' and status = 'answered' returning 1)
  select exists (select 1 from done)
$$;

-- The office and the parent also learn which kind of call it is. Both people in a live call hear about it on its own channel.
create or replace function app_private.tell_calls() returns trigger language plpgsql security definer set search_path = '' as $$
declare message jsonb := jsonb_build_object('id', new.id, 'status', new.status, 'kind', new.kind, 'by', new.started_by);
begin
  perform realtime.send(message, 'call', 'school:' || new.school_id, true);
  if new.ringing_at is not null then perform realtime.send(message, 'call', 'guardian:' || new.guardian_id, true); end if;
  if new.kind = 'live' then perform realtime.send(message, 'call', 'live:' || new.id, true); end if;
  return null;
end $$;

-- Channels: live:<call> is for its two people only. desk:<school> shows parents whether an admin is online.
create or replace function app_private.can_join(p_topic text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_topic !~ '^(guardian|school|desk|live):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
  v_id := split_part(p_topic, ':', 2)::uuid;
  if p_topic like 'school:%' then return coalesce(v_id = app_private.admin_school(), false); end if;
  if p_topic like 'live:%' then
    return exists (select 1 from public.calls c where c.id = v_id and c.kind = 'live' and c.status in ('ringing', 'answered')
      and (c.guardian_id = app_private.my_guardian() or (c.staff_id = auth.uid() and c.school_id = app_private.admin_school())));
  end if;
  if p_topic like 'desk:%' then
    return coalesce(v_id = app_private.admin_school(), false) or exists (select 1 from public.guardians g join public.families f on f.id = g.family_id
      where g.id = app_private.my_guardian() and f.school_id = v_id);
  end if;
  return coalesce(v_id = app_private.my_guardian(), false) or coalesce(app_private.runs_guardian(v_id), false);
end $$;
drop policy "show yourself online" on realtime.messages;
create policy "show yourself online" on realtime.messages for insert to authenticated
  with check (extension = 'presence' and (select realtime.topic()) in ('guardian:' || (select app_private.my_guardian()), 'desk:' || (select app_private.admin_school())));
create policy "speak in your own live call" on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and (select realtime.topic()) like 'live:%' and app_private.can_join((select realtime.topic())));

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('start_live', 'answer_live', 'live_step', 'ask_callback') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  for f in select p.oid from pg_proc p where p.pronamespace = 'app_private'::regnamespace and p.proname in ('running', 'guardian_busy', 'staff_busy') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
