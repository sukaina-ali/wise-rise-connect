-- Core tables. Signed-in people can only read, and only what the policies below allow.
-- Every write goes through server code, which uses the service role.
create extension if not exists vector with schema extensions;
create schema if not exists app_private;

create type public.user_role as enum ('admin', 'teacher', 'parent');
create type public.guardian_language as enum ('ur', 'en');
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.call_kind as enum ('ai', 'live');
create type public.call_reason as enum ('fee', 'absent', 'ptm', 'result', 'sports', 'meet');
create type public.call_status as enum ('draft', 'blocked', 'approved', 'ringing', 'answered', 'completed', 'declined', 'no_answer', 'failed');
create type public.document_status as enum ('approved', 'archived');
create type public.question_outcome as enum ('answered', 'not_found', 'sensitive');

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  role public.user_role not null,
  full_name text not null
);
create table public.families (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null,
  family_code text not null unique
);
create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null,
  phone_e164 text not null check (phone_e164 ~ '^\+92[0-9]{10}$'),
  language public.guardian_language not null default 'ur',
  opted_out boolean not null default false,
  profile_id uuid unique references public.profiles (id) on delete set null,
  unique (family_id, phone_e164)
);
create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null,
  roll_no text not null,
  class text not null,
  section text not null
);
create table public.fees (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_due integer not null check (amount_due > 0),
  late_fee integer not null default 500 check (late_fee >= 0),
  due_date date not null,
  unique (student_id, month)
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  fee_id uuid not null references public.fees (id) on delete cascade,
  amount integer not null check (amount > 0),
  reference text not null,
  paid_on date not null,
  verified_at timestamptz not null default now(),
  verified_by uuid references public.profiles (id) on delete set null,
  unique (fee_id, reference)
);
create table public.payment_claims (
  id uuid primary key default gen_random_uuid(),
  fee_id uuid not null references public.fees (id) on delete cascade,
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now()
);
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  department text not null,
  action text not null,
  record_label text not null,
  subject_type text not null,
  subject_id uuid,
  draft text not null,
  reason text not null,
  status public.approval_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null))
);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  department text not null,
  text text not null,
  created_at timestamptz not null default now()
);
create table public.calls (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  kind public.call_kind not null default 'ai',
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  reason public.call_reason,
  script text,
  script_json jsonb,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  audio_path text,
  status public.call_status not null default 'draft',
  block_reasons text[] not null default '{}',
  keypress text check (keypress in ('1', '2', '9')),
  ringing_at timestamptz,
  answered_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  kind text not null,
  body text not null,
  approval_id uuid unique references public.approvals (id) on delete cascade,
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  title text not null,
  content text not null,
  status public.document_status not null default 'approved',
  created_at timestamptz not null default now()
);
create table public.doc_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  chunk text not null,
  embedding extensions.vector(768)
);
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  text text not null,
  answer text,
  source_titles text[] not null default '{}',
  outcome public.question_outcome not null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.profiles (school_id);
create index on public.families (school_id);
create index on public.students (family_id);
create index on public.students (school_id, class, section);
create index on public.payment_claims (fee_id);
create index on public.payment_claims (guardian_id);
create index on public.approvals (school_id, status, created_at desc);
create index on public.audit_log (school_id, created_at desc);
create index on public.calls (school_id, created_at desc);
create index on public.calls (guardian_id, ringing_at);
create index on public.messages (guardian_id);
create index on public.messages (student_id);
create index on public.documents (school_id);
create index on public.doc_chunks (document_id);
create index on public.questions (guardian_id, created_at desc);

-- At most two guardians per family. Locking the family row makes this hold for simultaneous requests too.
create function app_private.limit_guardians() returns trigger language plpgsql set search_path = '' as $$
begin
  perform 1 from public.families where id = new.family_id for update;
  if (select count(*) from public.guardians where family_id = new.family_id and id <> new.id) >= 2 then
    raise exception 'A family can have at most 2 guardians' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger limit_guardians before insert or update of family_id on public.guardians
  for each row execute function app_private.limit_guardians();

-- The audit log is append only. Only load_demo_data, below, may clear it.
create function app_private.protect_audit_log() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.loading_demo', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'The audit log is append only' using errcode = 'insufficient_privilege';
end $$;
create trigger protect_audit_log before update or delete on public.audit_log
  for each row execute function app_private.protect_audit_log();

-- The demo password is public, so stop a visitor from changing it and locking everyone else out.
create function app_private.protect_demo_logins() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.email like '%@wiserise.demo' and (
    new.email is distinct from old.email
    or new.encrypted_password is distinct from old.encrypted_password
    or coalesce(new.email_change, '') <> '') then
    raise exception 'Demo logins cannot be changed' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger protect_demo_logins before update on auth.users
  for each row execute function app_private.protect_demo_logins();
grant usage on schema app_private to supabase_auth_admin, authenticated, service_role;
revoke all on all tables in schema app_private from public, anon, authenticated, service_role;

-- Who is asking? These run as the owner, so a policy can use them without reading its own table again.
create function app_private.admin_school() returns uuid language sql stable security definer set search_path = '' as
$$ select school_id from public.profiles where id = (select auth.uid()) and role = 'admin' $$;
create function app_private.my_guardian() returns uuid language sql stable security definer set search_path = '' as
$$ select g.id from public.guardians g join public.profiles p on p.id = g.profile_id
   where p.id = (select auth.uid()) and p.role = 'parent' $$;
create function app_private.my_family() returns uuid language sql stable security definer set search_path = '' as
$$ select g.family_id from public.guardians g join public.profiles p on p.id = g.profile_id
   where p.id = (select auth.uid()) and p.role = 'parent' $$;
create function app_private.can_see_family(target uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select target = app_private.my_family()
   or exists (select 1 from public.families where id = target and school_id = app_private.admin_school()) $$;
create function app_private.can_see_student(target uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.students where id = target
   and (family_id = app_private.my_family() or school_id = app_private.admin_school())) $$;
create function app_private.can_see_fee(target uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select app_private.can_see_student((select student_id from public.fees where id = target)) $$;
create function app_private.runs_guardian(target uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.guardians g join public.families f on f.id = g.family_id
   where g.id = target and f.school_id = app_private.admin_school()) $$;
revoke execute on all functions in schema app_private from public, anon;
grant execute on function app_private.admin_school(), app_private.my_guardian(), app_private.my_family(),
  app_private.can_see_family(uuid), app_private.can_see_student(uuid), app_private.can_see_fee(uuid),
  app_private.runs_guardian(uuid) to authenticated, service_role;
grant execute on function app_private.protect_demo_logins() to supabase_auth_admin;

do $$
declare t text;
begin
  foreach t in array array['schools', 'profiles', 'families', 'guardians', 'students', 'fees', 'payments', 'payment_claims',
    'approvals', 'audit_log', 'calls', 'messages', 'documents', 'doc_chunks', 'questions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

create policy "own school" on public.schools for select to authenticated
  using (id = (select school_id from public.profiles where profiles.id = (select auth.uid())));
create policy "own profile, or own school for admins" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or school_id = (select app_private.admin_school()));
create policy "own school or own family" on public.families for select to authenticated
  using (school_id = (select app_private.admin_school()) or id = (select app_private.my_family()));
create policy "own school or own family" on public.guardians for select to authenticated
  using (app_private.can_see_family(family_id));
create policy "own school or own family" on public.students for select to authenticated
  using (school_id = (select app_private.admin_school()) or family_id = (select app_private.my_family()));
create policy "own school or own family" on public.fees for select to authenticated
  using (app_private.can_see_student(student_id));
create policy "own school or own family" on public.payments for select to authenticated
  using (app_private.can_see_fee(fee_id));
create policy "own school or own family" on public.payment_claims for select to authenticated
  using (app_private.can_see_fee(fee_id));
create policy "admins" on public.approvals for select to authenticated
  using (school_id = (select app_private.admin_school()));
create policy "admins" on public.audit_log for select to authenticated
  using (school_id = (select app_private.admin_school()));
-- A parent never sees a draft, blocked or merely approved call, because nobody has sent it to them yet.
create policy "admins, or the guardian once it rings" on public.calls for select to authenticated
  using (school_id = (select app_private.admin_school())
    or (guardian_id = (select app_private.my_guardian()) and status not in ('draft', 'blocked', 'approved')));
create policy "admins, or the guardian" on public.messages for select to authenticated
  using (guardian_id = (select app_private.my_guardian()) or app_private.runs_guardian(guardian_id));
create policy "admins" on public.documents for select to authenticated
  using (school_id = (select app_private.admin_school()));
create policy "admins" on public.doc_chunks for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.school_id = (select app_private.admin_school())));
create policy "admins, or the guardian" on public.questions for select to authenticated
  using (guardian_id = (select app_private.my_guardian()) or app_private.runs_guardian(guardian_id));

-- Replaces the demo school's records in one step. It can only touch the demo school. Logins are kept.
create function public.load_demo_data(p_data jsonb) returns void language plpgsql set search_path = '' as $$
declare
  demo constant uuid := '00000000-0000-4000-8000-000000000001';
  allowed constant text[] := array['families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'audit_log'];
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
revoke execute on function public.load_demo_data(jsonb) from public, anon, authenticated;
grant execute on function public.load_demo_data(jsonb) to service_role;
