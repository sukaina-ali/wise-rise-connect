grant select, insert, update, delete on public.ai_usage to service_role;
-- No automated call can be approved, ring or be answered without a recorded approval.
alter table public.calls drop constraint ai_calls_need_approval;
alter table public.calls add constraint ai_calls_need_approval
  check (kind = 'live' or status not in ('approved', 'ringing', 'answered') or (approved_at is not null and script is not null));
