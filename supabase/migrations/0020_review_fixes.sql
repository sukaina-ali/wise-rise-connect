-- Fixes from the independent review.

-- Codes that were replaced. They never let anyone join. They only tell a fee list which family is meant.
create table public.replaced_family_codes (
  code text primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  replaced_at timestamptz not null default now()
);
create index on public.replaced_family_codes (family_id);
create index on public.replaced_family_codes (school_id);
alter table public.replaced_family_codes enable row level security;
revoke all on public.replaced_family_codes from anon, authenticated;
grant select, insert, delete on public.replaced_family_codes to service_role;

create or replace function public.new_family_code(p_school uuid, p_actor uuid, p_family uuid) returns text language plpgsql set search_path = '' as $$
declare letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_code text; family text; v_old text;
begin
  loop
    -- 32 letters, so each random byte picks one evenly.
    select 'WR-F-' || string_agg(substr(letters, 1 + get_byte(b, i) % 32, 1), '') into v_code from extensions.gen_random_bytes(6) b, generate_series(0, 5) i;
    exit when not exists (select 1 from public.families where family_code = v_code) and not exists (select 1 from public.replaced_family_codes o where o.code = v_code);
  end loop;
  select family_code into v_old from public.families where id = p_family and school_id = p_school for update;
  update public.families set family_code = v_code where id = p_family and school_id = p_school returning name into family;
  if family is null then raise exception 'Family not found'; end if;
  insert into public.replaced_family_codes (code, school_id, family_id) values (upper(v_old), p_school, p_family) on conflict (code) do nothing;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Records', 'New family code issued: ' || family);
  return v_code;
end $$;

create or replace function public.import_fee_rows(p_school uuid, p_actor uuid, p_rows jsonb, p_skipped int) returns jsonb
language plpgsql set search_path = '' as $$
declare
  r record; fam public.families; v_student uuid; v_fee uuid; v_other int; is_new boolean; v_code text;
  saved int := 0; new_students int := 0; skipped jsonb := '[]';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_school::text, 1));
  for r in select * from jsonb_to_recordset(p_rows) as x(line int, family_code text, guardian_name text, phone text,
    language public.guardian_language, student_name text, class text, section text, month date, amount_due int, amount_paid int, due_date date)
  loop
    begin
      -- A list may still have a code that was replaced. It means the same family, and the old code stays dead.
      v_code := coalesce((select f.family_code from public.replaced_family_codes o join public.families f on f.id = o.family_id where o.code = upper(r.family_code) and o.school_id = p_school), r.family_code);
      insert into public.families (school_id, name, family_code)
        values (p_school, regexp_replace(r.student_name, '^.*\s', '') || ' family', v_code) on conflict (family_code) do nothing;
      select * into fam from public.families where family_code = v_code;
      if fam.school_id <> p_school then raise exception 'family_code % belongs to another school', r.family_code; end if;

      update public.guardians set name = r.guardian_name, language = r.language where family_id = fam.id and phone_e164 = r.phone;
      if not found then
        if (select count(*) from public.guardians where family_id = fam.id) >= 2 then
          raise exception 'phone is new, but family % already has 2 guardians', r.family_code;
        end if;
        insert into public.guardians (family_id, name, phone_e164, language) values (fam.id, r.guardian_name, r.phone, r.language);
      end if;

      update public.students set class = r.class, section = r.section
        where family_id = fam.id and lower(name) = lower(r.student_name) returning id into v_student;
      is_new := v_student is null;
      if is_new then
        insert into public.students (school_id, family_id, name, class, section, roll_no)
          select p_school, fam.id, r.student_name, r.class, r.section, lpad((coalesce(max(roll_no::int), 0) + 1)::text, 2, '0')
          from public.students where school_id = p_school and class = r.class and section = r.section and roll_no ~ '^\d+$'
          returning id into v_student;
      end if;

      insert into public.fees (student_id, month, amount_due, due_date) values (v_student, r.month, r.amount_due, r.due_date)
        on conflict (student_id, month) do update set amount_due = excluded.amount_due, due_date = excluded.due_date
        returning id into v_fee;

      -- The list says how much was paid in total, so only add what the office has not already recorded.
      select coalesce(sum(amount), 0) into v_other from public.payments where fee_id = v_fee and reference <> 'Fee list import';
      if r.amount_paid > v_other then
        insert into public.payments (fee_id, amount, reference, paid_on, verified_by)
          values (v_fee, r.amount_paid - v_other, 'Fee list import', r.due_date, p_actor)
          on conflict (fee_id, reference) do update set amount = greatest(public.payments.amount, excluded.amount);
      end if;
      saved := saved + 1;
      new_students := new_students + is_new::int;
    exception when others then
      skipped := skipped || jsonb_build_object('line', r.line, 'reason', sqlerrm);
    end;
  end loop;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Finance',
    format('Fee list imported: %s rows saved, %s skipped', saved, p_skipped + jsonb_array_length(skipped)));
  return jsonb_build_object('saved', saved, 'new_students', new_students, 'skipped', skipped);
end $$;

-- The office looked and found no payment. The parent may say it again later.
alter table public.payment_claims add column closed_at timestamptz;

create or replace function public.claim_payment(p_guardian uuid, p_fees uuid[]) returns int
language plpgsql set search_path = '' as $$
declare added int; who record;
begin
  select g.name, g.family_id, f.school_id, g.profile_id into who
    from public.guardians g join public.families f on f.id = g.family_id where g.id = p_guardian;
  with new_claims as (
    insert into public.payment_claims (fee_id, guardian_id)
      select x.id, p_guardian from public.fees x join public.students s on s.id = x.student_id
      where x.id = any (p_fees) and s.family_id = who.family_id
      on conflict (fee_id, guardian_id) do update set closed_at = null, created_at = now() where payment_claims.closed_at is not null returning 1
  ) select count(*) into added from new_claims;
  if added > 0 then
    insert into public.audit_log (school_id, actor_id, department, text) values (who.school_id, who.profile_id, 'Finance',
      format('%s says a fee has been paid. Waiting for a verified payment', who.name));
  end if;
  return added;
end $$;

create function public.close_claims(p_school uuid, p_actor uuid, p_student uuid) returns boolean language plpgsql set search_path = '' as $$
declare s public.students;
begin
  select * into s from public.students where id = p_student and school_id = p_school;
  if not found then return false; end if;
  update public.payment_claims c set closed_at = now() from public.fees f where f.id = c.fee_id and f.student_id = s.id and c.closed_at is null;
  if not found then return false; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Finance', format('No payment found: %s, Class %s-%s. The parent said they had paid', s.name, s.class, s.section));
  return true;
end $$;
revoke execute on function public.close_claims(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_claims(uuid, uuid, uuid) to service_role;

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
  elsif c.reason = 'absent' and not exists (select 1 from public.attendance where student_id = c.student_id and absent and locked and day = (now() at time zone 'Asia/Karachi')::date) then
    raise exception 'The absence changed, or it was not today';
  end if;
  update public.calls set status = 'approved', approved_at = now(), approved_by = p_actor, block_reasons = '{}' where id = p_call;
  insert into public.audit_log (school_id, actor_id, department, text)
    values (p_school, p_actor, 'AI calls', 'Approved by administrator: ' || app_private.call_label(c.reason, c.student_id));
  return true;
end $$;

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
  -- The draft names an amount. A payment since then makes it wrong.
  if a.subject_type = 'fee_account' and p_decision = 'approved' and exists (select 1 from public.payments p join public.fees f on f.id = p.fee_id where f.student_id = a.subject_id and p.verified_at > a.created_at) then
    raise exception 'Not approved: a payment was recorded after this was drafted.'; end if;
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
