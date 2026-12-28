-- New family codes, and parents joining with a code and their phone number.

-- Wrong tries to join. The key is a scrambled network address, never the address itself. Rows are removed after a day.
create table public.join_tries (key text not null, tried_at timestamptz not null default now());
create index on public.join_tries (key, tried_at);
create index on public.join_tries (tried_at);
alter table public.join_tries enable row level security;
revoke all on public.join_tries from anon, authenticated;

create function public.new_family_code(p_school uuid, p_actor uuid, p_family uuid) returns text language plpgsql set search_path = '' as $$
declare letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; code text; family text;
begin
  loop
    -- 32 letters, so each random byte picks one evenly.
    select 'WR-F-' || string_agg(substr(letters, 1 + get_byte(b, i) % 32, 1), '') into code from extensions.gen_random_bytes(6) b, generate_series(0, 5) i;
    exit when not exists (select 1 from public.families where family_code = code);
  end loop;
  update public.families set family_code = code where id = p_family and school_id = p_school returning name into family;
  if family is null then raise exception 'Family not found'; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Records', 'New family code issued: ' || family);
  return code;
end $$;

-- The guardian this code and phone belong to, if they have not joined yet.
create function app_private.joining_guardian(p_code text, p_phone text) returns uuid language sql stable set search_path = '' as $$
  select g.id from public.guardians g join public.families f on f.id = g.family_id
  where upper(f.family_code) = upper(btrim(p_code)) and g.phone_e164 = p_phone and g.profile_id is null
$$;

create function public.check_join(p_code text, p_phone text, p_key text) returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.join_tries where tried_at < now() - interval '1 day';
  if (select count(*) from public.join_tries where key = p_key and tried_at > now() - interval '1 hour') >= 10
    or (select count(*) from public.join_tries where tried_at > now() - interval '1 hour') >= 200 then
    raise exception 'Too many tries';
  end if;
  if app_private.joining_guardian(p_code, p_phone) is not null then return true; end if;
  insert into public.join_tries (key) values (p_key);
  return false;
end $$;

-- Links a login to its guardian. False when someone else was first, or this login is not free to join.
create function public.join_family(p_user uuid, p_code text, p_phone text) returns boolean language plpgsql set search_path = '' as $$
declare v_guardian uuid := app_private.joining_guardian(p_code, p_phone); school uuid; who text;
begin
  if v_guardian is null then return false; end if;
  select f.school_id, g.name into school, who from public.guardians g join public.families f on f.id = g.family_id
    where g.id = v_guardian and g.profile_id is null for update of g;
  if school is null or exists (select 1 from public.guardians where profile_id = p_user)
    or exists (select 1 from public.profiles where id = p_user and (role <> 'parent' or school_id <> school)) then
    return false;
  end if;
  insert into public.profiles (id, school_id, role, full_name) values (p_user, school, 'parent', who) on conflict (id) do update set full_name = excluded.full_name;
  update public.guardians set profile_id = p_user where id = v_guardian;
  insert into public.audit_log (school_id, actor_id, department, text) values (school, p_user, 'Records', who || ' joined the app with the family code');
  return true;
end $$;

-- Finds the profile of a demo login, for reloading the demo data.
create function public.demo_login(p_email text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_email and email like '%@wiserise.demo'
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('new_family_code', 'check_join', 'join_family', 'demo_login') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke execute on function app_private.joining_guardian(text, text) from public, anon, authenticated;
grant execute on function app_private.joining_guardian(text, text) to service_role;
grant select, insert, delete on public.join_tries to service_role;
