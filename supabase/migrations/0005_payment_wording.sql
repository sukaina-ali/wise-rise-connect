-- "by administrator" in the audit log is kept for approval decisions, so a payment is worded on its own.
create or replace function public.record_payment(p_school uuid, p_actor uuid, p_fee uuid, p_amount int, p_paid_on date, p_reference text) returns void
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
    format('Verified payment recorded: %s, Class %s-%s, PKR %s', f.name, f.class, f.section, to_char(p_amount, 'FM999,999,999')));
end $$;
