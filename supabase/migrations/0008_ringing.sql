insert into storage.buckets (id, name, public) values ('call-audio', 'call-audio', false) on conflict (id) do nothing;

-- Who may join a private channel: a parent joins their own, and an admin joins their school's and its guardians'.
create function app_private.can_join(p_topic text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_topic !~ '^(guardian|school):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
  v_id := split_part(p_topic, ':', 2)::uuid;
  if p_topic like 'school:%' then return coalesce(v_id = app_private.admin_school(), false); end if;
  return coalesce(v_id = app_private.my_guardian(), false) or coalesce(app_private.runs_guardian(v_id), false);
end $$;
revoke execute on function app_private.can_join(text) from public;
grant execute on function app_private.can_join(text) to authenticated;

create policy "join your own channels" on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and app_private.can_join((select realtime.topic())));
-- Only the parent shows as online on their own channel. Nobody can send a ring from a browser: only the database does.
create policy "show yourself online" on realtime.messages for insert to authenticated
  with check (extension = 'presence' and (select realtime.topic()) = 'guardian:' || (select app_private.my_guardian()));

-- Tells the office and the parent that something changed. It carries no words, names or numbers.
create function app_private.tell_calls() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('id', new.id, 'status', new.status), 'call', 'school:' || new.school_id, true);
  if new.ringing_at is not null then
    perform realtime.send(jsonb_build_object('id', new.id, 'status', new.status), 'call', 'guardian:' || new.guardian_id, true);
  end if;
  return null;
end $$;
create trigger tell_calls after insert or update of status, keypress on public.calls for each row execute function app_private.tell_calls();
create function app_private.tell_office() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}', 'change', 'school:' || new.school_id, true);
  return null;
end $$;
create trigger tell_office after insert on public.audit_log for each row execute function app_private.tell_office();

-- Every rule that could change after the approval is checked again here, with the guardian locked.
create function public.start_call(p_call uuid, p_audio text) returns text language plpgsql set search_path = '' as $$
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
  if exists (select 1 from public.calls where guardian_id = g.id
    and ((status = 'ringing' and ringing_at > now() - interval '30 seconds') or (status = 'answered' and answered_at > now() - interval '10 minutes'))) then return 'busy'; end if;
  update public.calls set status = 'ringing', ringing_at = now(), audio_path = p_audio, error = null where id = p_call;
  insert into public.audit_log (school_id, actor_id, department, text)
    values (c.school_id, c.approved_by, 'AI calls', 'In-app call placed: ' || app_private.call_label(c.reason, c.student_id));
  return 'ringing';
end $$;

create function public.answer_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'answered', answered_at = now()
    where id = p_call and guardian_id = p_guardian and status = 'ringing' and ringing_at > now() - interval '30 seconds' returning 1)
  select exists (select 1 from done)
$$;
create function public.decline_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'declined'
    where id = p_call and guardian_id = p_guardian and status = 'ringing' and ringing_at > now() - interval '30 seconds' returning 1)
  select exists (select 1 from done)
$$;
create function public.end_call(p_guardian uuid, p_call uuid) returns boolean language sql set search_path = '' as $$
  with done as (update public.calls set status = 'completed'
    where id = p_call and guardian_id = p_guardian and status = 'answered' returning 1)
  select exists (select 1 from done)
$$;

-- The first key counts. 9 stops all automated calls to this guardian.
create function public.press_key(p_guardian uuid, p_call uuid, p_key text) returns boolean language plpgsql set search_path = '' as $$
declare c public.calls; v_name text;
begin
  if p_key is null or p_key not in ('1', '2', '9') then raise exception 'Unknown key'; end if;
  update public.calls set keypress = p_key
    where id = p_call and guardian_id = p_guardian and kind = 'ai' and status = 'answered' and keypress is null returning * into c;
  if not found then return false; end if;
  if p_key = '9' then update public.guardians set opted_out = true where id = p_guardian; end if;
  select name into v_name from public.guardians where id = p_guardian;
  insert into public.audit_log (school_id, actor_id, department, text) values (c.school_id, null, 'AI calls',
    format('%s pressed %s%s: %s', v_name, p_key, case p_key when '2' then ' and wants a callback' when '9' then ' and opted out of automated calls' else '' end,
      app_private.call_label(c.reason, c.student_id)));
  return true;
end $$;

create function public.fail_call(p_call uuid, p_error text) returns void language plpgsql set search_path = '' as $$
declare c public.calls;
begin
  update public.calls set status = 'failed', error = p_error where id = p_call and status in ('approved', 'ringing', 'answered') returning * into c;
  if not found then return; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (c.school_id, null, 'AI calls',
    format('Call failed: %s (%s)', app_private.call_label(c.reason, c.student_id), p_error));
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('start_call', 'answer_call', 'decline_call', 'end_call', 'press_key', 'fail_call') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- The demo now also loads some earlier calls.
create or replace function public.load_demo_data(p_data jsonb) returns void language plpgsql set search_path = '' as $$
declare
  demo constant uuid := '00000000-0000-4000-8000-000000000001';
  allowed constant text[] := array['families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'calls', 'audit_log'];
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
  foreach t in array allowed loop
    continue when coalesce(jsonb_array_length(p_data -> t), 0) = 0;
    select string_agg(quote_ident(k), ',') into cols from jsonb_object_keys(p_data -> t -> 0) k;
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t)
      using p_data -> t;
  end loop;
  perform set_config('app.loading_demo', 'off', true);
end $$;
