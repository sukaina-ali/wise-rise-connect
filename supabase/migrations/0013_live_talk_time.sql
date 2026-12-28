-- The audit log rounded the talking time up. It now counts whole seconds, like the screens.
do $$
declare v_code text := pg_get_functiondef('public.live_step(uuid,text,uuid,uuid,uuid,text)'::regprocedure);
begin
  if position('seconds := extract(epoch from c.ended_at - c.connected_at);' in v_code) = 0 then raise exception 'live_step has changed'; end if;
  execute replace(v_code, 'seconds := extract(epoch from c.ended_at - c.connected_at);', 'seconds := floor(extract(epoch from c.ended_at - c.connected_at));');
end $$;
