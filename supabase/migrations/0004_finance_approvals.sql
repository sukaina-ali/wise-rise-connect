alter table public.approvals add column payload jsonb not null default '{}';
create unique index one_waiting_draft_per_record on public.approvals (school_id, subject_type, subject_id) where status = 'pending';
create unique index one_claim_per_fee on public.payment_claims (fee_id, guardian_id);
drop index if exists public.payment_claims_fee_id_idx;
create unique index one_student_per_name on public.students (family_id, lower(name));
drop index if exists public.students_family_id_idx;

-- Reads a checked fee list. Every row is saved whole or skipped with a reason. Running it again changes nothing.
create function public.import_fee_rows(p_school uuid, p_actor uuid, p_rows jsonb, p_skipped int) returns jsonb
language plpgsql set search_path = '' as $$
declare
  r record; fam public.families; v_student uuid; v_fee uuid; v_other int; is_new boolean;
  saved int := 0; new_students int := 0; skipped jsonb := '[]';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_school::text, 1));
  for r in select * from jsonb_to_recordset(p_rows) as x(line int, family_code text, guardian_name text, phone text,
    language public.guardian_language, student_name text, class text, section text, month date, amount_due int, amount_paid int, due_date date)
  loop
    begin
      insert into public.families (school_id, name, family_code)
        values (p_school, regexp_replace(r.student_name, '^.*\s', '') || ' family', r.family_code) on conflict (family_code) do nothing;
      select * into fam from public.families where family_code = r.family_code;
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

create function public.record_payment(p_school uuid, p_actor uuid, p_fee uuid, p_amount int, p_paid_on date, p_reference text) returns void
language plpgsql set search_path = '' as $$
declare f record; paid int;
begin
  select x.amount_due + x.late_fee as most, s.name, s.class, s.section into f
    from public.fees x join public.students s on s.id = x.student_id where x.id = p_fee and s.school_id = p_school for update of x;
  if not found then raise exception 'Fee not found'; end if;
  select coalesce(sum(amount), 0) into paid from public.payments where fee_id = p_fee;
  if paid + p_amount > f.most then raise exception 'This is more than is owed'; end if;
  insert into public.payments (fee_id, amount, reference, paid_on, verified_by) values (p_fee, p_amount, p_reference, p_paid_on, p_actor);
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Finance',
    format('Payment verified by administrator: %s, Class %s-%s, PKR %s', f.name, f.class, f.section, to_char(p_amount, 'FM999,999,999')));
end $$;

-- A parent says they paid. This never changes a balance.
create function public.claim_payment(p_guardian uuid, p_fees uuid[]) returns int
language plpgsql set search_path = '' as $$
declare added int; who record;
begin
  select g.name, g.family_id, f.school_id, g.profile_id into who
    from public.guardians g join public.families f on f.id = g.family_id where g.id = p_guardian;
  with new_claims as (
    insert into public.payment_claims (fee_id, guardian_id)
      select x.id, p_guardian from public.fees x join public.students s on s.id = x.student_id
      where x.id = any (p_fees) and s.family_id = who.family_id
      on conflict do nothing returning 1
  ) select count(*) into added from new_claims;
  if added > 0 then
    insert into public.audit_log (school_id, actor_id, department, text) values (who.school_id, who.profile_id, 'Finance',
      format('%s says a fee has been paid. Waiting for a verified payment', who.name));
  end if;
  return added;
end $$;

-- Returns null when the same record already has a draft waiting.
create function public.create_approval(p_school uuid, p_actor uuid, p_department text, p_action text, p_record text,
  p_subject_type text, p_subject uuid, p_draft text, p_reason text, p_payload jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.approvals (school_id, department, action, record_label, subject_type, subject_id, draft, reason, created_by, payload)
    values (p_school, p_department, p_action, p_record, p_subject_type, p_subject, p_draft, p_reason, p_actor, p_payload)
    on conflict (school_id, subject_type, subject_id) where status = 'pending' do nothing returning id into v_id;
  if v_id is not null then
    insert into public.audit_log (school_id, actor_id, department, text)
      values (p_school, p_actor, p_department, format('Drafted for approval: %s · %s', p_action, p_record));
  end if;
  return v_id;
end $$;

-- Only the first decision counts, however many tabs are open.
create function public.decide_approval(p_school uuid, p_actor uuid, p_id uuid, p_decision public.approval_status) returns jsonb
language plpgsql set search_path = '' as $$
declare a public.approvals; m jsonb;
begin
  if p_decision = 'pending' then raise exception 'Choose approved or rejected'; end if;
  select * into a from public.approvals where id = p_id and school_id = p_school for update;
  if not found then raise exception 'Approval not found'; end if;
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

create function public.open_message(p_school uuid, p_actor uuid, p_approval uuid) returns void
language plpgsql set search_path = '' as $$
declare a public.approvals;
begin
  select * into a from public.approvals where id = p_approval and school_id = p_school;
  if not found then raise exception 'Approval not found'; end if;
  update public.messages set opened_at = now() where approval_id = p_approval and opened_at is null;
  if found then
    insert into public.audit_log (school_id, actor_id, department, text)
      values (p_school, p_actor, a.department, format('Opened in WhatsApp: %s · %s', a.action, a.record_label));
  end if;
end $$;

-- Automatic tests make their own small schools. This clears one, and refuses any school not named as a test.
create function public.delete_test_school(p_school uuid) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.schools where id = p_school and name ~ '^(Test|Rival) [0-9a-f]+$') then
    raise exception 'Not a test school';
  end if;
  perform set_config('app.loading_demo', 'on', true);
  delete from public.schools where id = p_school;
  perform set_config('app.loading_demo', 'off', true);
end $$;

create or replace function public.load_demo_data(p_data jsonb) returns void language plpgsql set search_path = '' as $$
declare
  demo constant uuid := '00000000-0000-4000-8000-000000000001';
  allowed constant text[] := array['families', 'guardians', 'students', 'fees', 'payments', 'payment_claims', 'messages', 'audit_log'];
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

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('import_fee_rows', 'record_payment',
    'claim_payment', 'create_approval', 'decide_approval', 'open_message', 'delete_test_school', 'load_demo_data') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
