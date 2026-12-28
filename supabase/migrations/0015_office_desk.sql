-- Which office windows are open. Realtime's own list of who is online sometimes arrives many seconds late, or not at all.
create table public.desk_windows (
  id uuid primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index on public.desk_windows (school_id, seen_at);
alter table public.desk_windows enable row level security;
revoke all on public.desk_windows from anon, authenticated;
grant all on public.desk_windows to service_role;

create function public.desk_online(p_school uuid) returns boolean language sql stable set search_path = '' as $$
  -- A browser slows a window in the background to one report a minute.
  select exists (select 1 from public.desk_windows where school_id = p_school and seen_at > now() - interval '90 seconds')
$$;
create function app_private.tell_desk(p_school uuid) returns void language sql security definer set search_path = '' as $$
  select realtime.send('{}', 'desk', 'desk:' || p_school, true)
$$;
create function public.desk_seen(p_school uuid, p_window uuid) returns void language plpgsql set search_path = '' as $$
declare was boolean := public.desk_online(p_school);
begin
  insert into public.desk_windows (id, school_id) values (p_window, p_school)
    on conflict (id) do update set seen_at = now() where public.desk_windows.school_id = p_school;
  delete from public.desk_windows where seen_at < now() - interval '1 hour';
  if not was then perform app_private.tell_desk(p_school); end if;
end $$;
create function public.desk_left(p_school uuid, p_window uuid) returns void language plpgsql set search_path = '' as $$
begin
  delete from public.desk_windows where id = p_window and school_id = p_school;
  if found and not public.desk_online(p_school) then perform app_private.tell_desk(p_school); end if;
end $$;

revoke execute on function public.desk_online(uuid), public.desk_seen(uuid, uuid), public.desk_left(uuid, uuid), app_private.tell_desk(uuid) from public, anon, authenticated;
grant execute on function public.desk_online(uuid), public.desk_seen(uuid, uuid), public.desk_left(uuid, uuid), app_private.tell_desk(uuid) to service_role;

-- Offices no longer show themselves on the desk channel. It only tells parents to ask again.
drop policy "show yourself online" on realtime.messages;
create policy "show yourself online" on realtime.messages for insert to authenticated
  with check (extension = 'presence' and (select realtime.topic()) = 'guardian:' || (select app_private.my_guardian()));
